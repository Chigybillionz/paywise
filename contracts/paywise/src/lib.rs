#![no_std]

use soroban_sdk::{contract, contractimpl, contracttype, token, Address, Env, String, Vec};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Group {
    pub id: u64,
    pub name: String,
    pub organiser: Address,
    pub asset: Address,
    pub contribution: i128,
    pub cycle_days: u32,
    pub members: Vec<Address>,
    pub joined: Vec<Address>,
    pub payout_order: Vec<Address>,
    pub current_cycle: u32,
    pub cycle_started_at: u64,
    pub paid_this_cycle: Vec<Address>,
    pub pool: i128,
    pub active: bool,
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::{Address as _, Ledger as _}, token::StellarAssetClient};

    struct Setup {
        env: Env,
        contract: Address,
        asset: Address,
        members: Vec<Address>,
    }

    fn setup(member_count: u32) -> Setup {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let asset = env.register_stellar_asset_contract_v2(admin.clone()).address();
        let mut members = Vec::new(&env);
        for _ in 0..member_count { members.push_back(Address::generate(&env)); }
        let contract = env.register(PayWise, ());
        Setup { env, contract, asset, members }
    }

    impl Setup { fn client(&self) -> PayWiseClient<'_> { PayWiseClient::new(&self.env, &self.contract) } }

    fn create(s: &Setup, payout_order: Vec<Address>) -> u64 {
        s.client().create_group(
            &s.members.get(0).unwrap(), &String::from_str(&s.env, "Test Ajo"), &s.asset,
            &10, &7, &s.members, &payout_order,
        )
    }

    fn order(s: &Setup) -> Vec<Address> { s.members.clone() }

    fn fund_members(s: &Setup) {
        let token = StellarAssetClient::new(&s.env, &s.asset);
        for i in 0..s.members.len() {
            token.mint(&s.members.get(i).unwrap(), &100);
        }
    }

    #[test]
    #[should_panic]
    fn rejects_invalid_payout_order() {
        let s = setup(2);
        let mut bad = order(&s);
        bad.set(1, Address::generate(&s.env));
        create(&s, bad);
    }

    #[test]
    fn full_cycle_pays_scheduled_member_and_advances() {
        let s = setup(4);
        fund_members(&s);
        let id = create(&s, order(&s));
        for i in 0..s.members.len() { s.client().join_group(&s.members.get(i).unwrap(), &id); }
        for i in 0..s.members.len() { s.client().contribute(&s.members.get(i).unwrap(), &id); }
        let token = token::Client::new(&s.env, &s.asset);
        assert_eq!(token.balance(&s.members.get(0).unwrap()), 130);
        let group = s.client().get_group(&id);
        assert_eq!(group.current_cycle, 1);
        assert_eq!(group.pool, 0);
        assert_eq!(group.paid_this_cycle.len(), 0);
    }

    #[test]
    #[should_panic]
    fn rejects_double_contribution() {
        let s = setup(2);
        fund_members(&s);
        let id = create(&s, order(&s));
        let member = s.members.get(0).unwrap();
        s.client().contribute(&member, &id);
        s.client().contribute(&member, &id);
    }

    #[test]
    #[should_panic]
    fn rejects_payout_before_full_funding() {
        let s = setup(2);
        let id = create(&s, order(&s));
        s.client().payout_next(&id);
    }

    #[test]
    fn late_member_is_flagged_once_after_deadline() {
        let s = setup(2);
        let id = create(&s, order(&s));
        s.env.ledger().set_timestamp(9 * 86_400);
        s.client().mark_late(&id);
        s.client().mark_late(&id);
        let rep = s.client().get_reputation(&s.members.get(1).unwrap());
        assert_eq!(rep.score, 95);
        assert_eq!(rep.late, 1);
    }

    #[test]
    fn final_cycle_completes_group() {
        let s = setup(2);
        fund_members(&s);
        let id = create(&s, order(&s));
        for i in 0..s.members.len() { s.client().join_group(&s.members.get(i).unwrap(), &id); }
        for _ in 0..2 {
            for i in 0..s.members.len() { s.client().contribute(&s.members.get(i).unwrap(), &id); }
        }
        assert!(!s.client().get_group(&id).active);
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Reputation { pub score: i32, pub on_time: u32, pub late: u32, pub defaults: u32 }

#[contracttype]
#[derive(Clone)]
enum Key { NextId, Group(u64), Reputation(Address), Late(u64, u32, Address) }

#[contract]
pub struct PayWise;

#[contractimpl]
impl PayWise {
    pub fn create_group(
        env: Env, organiser: Address, name: String, asset: Address, contribution: i128,
        cycle_days: u32, members: Vec<Address>, payout_order: Vec<Address>,
    ) -> u64 {
        organiser.require_auth();
        assert!(contribution > 0 && cycle_days > 0, "invalid terms");
        assert!(members.len() >= 2 && members.len() == payout_order.len(), "invalid members");
        assert!(members.contains(&organiser), "organiser must be a member");
        for i in 0..members.len() {
            let member = members.get(i).unwrap();
            assert!(!members.slice(0..i).contains(&member), "duplicate member");
            assert!(payout_order.contains(&member), "payout order must match members");
        }
        for i in 0..payout_order.len() {
            assert!(members.contains(&payout_order.get(i).unwrap()), "invalid payout order");
            assert!(!payout_order.slice(0..i).contains(&payout_order.get(i).unwrap()), "duplicate payout member");
        }
        let id = env.storage().instance().get::<_, u64>(&Key::NextId).unwrap_or(0);
        env.storage().instance().set(&Key::NextId, &(id + 1));
        let group = Group { id, name, organiser: organiser.clone(), asset, contribution, cycle_days,
        members, joined: Vec::new(&env), payout_order, current_cycle: 0, cycle_started_at: env.ledger().timestamp(),
            paid_this_cycle: Vec::new(&env), pool: 0, active: true };
        env.storage().persistent().set(&Key::Group(id), &group);
        env.events().publish((soroban_sdk::symbol_short!("group_new"), id), organiser);
        id
    }

    // Groups are instantiated with their full member roster; this validates a listed member's
    // explicit opt-in before their first contribution, without changing the immutable payout order.
    pub fn join_group(env: Env, member: Address, group_id: u64) {
        member.require_auth();
        let mut group = Self::load(&env, group_id);
        assert!(group.active && group.current_cycle == 0 && group.paid_this_cycle.is_empty(), "group already started");
        assert!(group.members.contains(&member), "not eligible to join");
        assert!(!group.joined.contains(&member), "already joined");
        group.joined.push_back(member.clone());
        env.storage().persistent().set(&Key::Group(group_id), &group);
        env.events().publish((soroban_sdk::symbol_short!("joined"), group_id), member);
    }

    pub fn contribute(env: Env, member: Address, group_id: u64) {
        member.require_auth();
        let mut group = Self::load(&env, group_id);
        assert!(group.active, "group inactive");
        assert!(group.members.contains(&member), "not a member");
        assert!(group.joined.contains(&member), "member has not joined");
        assert!(!group.paid_this_cycle.contains(&member), "already contributed");
        let client = token::Client::new(&env, &group.asset);
        client.transfer(&member, &env.current_contract_address(), &group.contribution);
        group.paid_this_cycle.push_back(member.clone());
        group.pool += group.contribution;
        env.events().publish((soroban_sdk::symbol_short!("contrib"), group_id), (member, group.contribution));
        if group.paid_this_cycle.len() == group.members.len() { Self::pay(&env, &mut group); }
        env.storage().persistent().set(&Key::Group(group_id), &group);
    }

    pub fn payout_next(env: Env, group_id: u64) {
        let mut group = Self::load(&env, group_id);
        assert!(group.active && group.paid_this_cycle.len() == group.members.len(), "cycle not fully funded");
        Self::pay(&env, &mut group);
        env.storage().persistent().set(&Key::Group(group_id), &group);
    }

    pub fn mark_late(env: Env, group_id: u64) {
        let group = Self::load(&env, group_id);
        let deadline = group.cycle_started_at + u64::from(group.cycle_days) * 86_400 + 86_400;
        assert!(env.ledger().timestamp() > deadline, "grace period has not ended");
        for i in 0..group.members.len() {
            let member = group.members.get(i).unwrap();
            if !group.paid_this_cycle.contains(&member) {
                let late_key = Key::Late(group_id, group.current_cycle, member.clone());
                if env.storage().persistent().has(&late_key) { continue; }
                env.storage().persistent().set(&late_key, &true);
                let mut rep = Self::reputation_for(&env, &member);
                rep.late += 1;
                rep.score = (rep.score - 5).max(0);
                env.storage().persistent().set(&Key::Reputation(member.clone()), &rep);
                env.events().publish((soroban_sdk::symbol_short!("late"), group_id), member);
            }
        }
        env.storage().persistent().set(&Key::Group(group_id), &group);
    }

    pub fn get_group(env: Env, group_id: u64) -> Group { Self::load(&env, group_id) }
    pub fn get_members(env: Env, group_id: u64) -> Vec<Address> { Self::load(&env, group_id).members }
    pub fn get_joined(env: Env, group_id: u64) -> Vec<Address> { Self::load(&env, group_id).joined }
    pub fn get_reputation(env: Env, member: Address) -> Reputation { Self::reputation_for(&env, &member) }

    fn load(env: &Env, id: u64) -> Group { env.storage().persistent().get(&Key::Group(id)).expect("unknown group") }
    fn reputation_for(env: &Env, member: &Address) -> Reputation {
        env.storage().persistent().get(&Key::Reputation(member.clone())).unwrap_or(Reputation { score: 100, on_time: 0, late: 0, defaults: 0 })
    }
    fn pay(env: &Env, group: &mut Group) {
        assert!(group.pool > 0, "empty pool");
        let recipient = group.payout_order.get(group.current_cycle).unwrap();
        let amount = group.pool;
        token::Client::new(env, &group.asset).transfer(&env.current_contract_address(), &recipient, &amount);
        for i in 0..group.members.len() {
            let member = group.members.get(i).unwrap();
            let mut rep = Self::reputation_for(env, &member);
            rep.on_time += 1;
            rep.score = (rep.score + 1).min(100);
            env.storage().persistent().set(&Key::Reputation(member), &rep);
        }
        env.events().publish((soroban_sdk::symbol_short!("payout"), group.id), (recipient, amount));
        group.pool = 0;
        group.paid_this_cycle = Vec::new(env);
        group.current_cycle += 1;
        group.cycle_started_at = env.ledger().timestamp();
        if group.current_cycle >= group.payout_order.len() { group.active = false; }
    }
}
