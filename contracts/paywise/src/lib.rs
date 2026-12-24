#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, Env, String, Vec,
};

const MAX_MEMBERS: u32 = 12;
const MAX_NAME_BYTES: u32 = 64;
const MAX_CYCLE_SECONDS: u64 = 31 * 86_400;
const MAX_GRACE_SECONDS: u64 = 7 * 86_400;
// Stellar Testnet's minimum persistent TTL is currently 120,960 ledgers (7 days).
const MIN_GROUP_TTL_LEDGERS: u32 = 120_960;
const SECONDS_PER_LEDGER: u64 = 5;
const LATE_PENALTY: i32 = 5;
const DEFAULT_PENALTY: i32 = 25;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Group {
    pub id: u64,
    pub name: String,
    pub organiser: Address,
    pub asset: Address,
    pub contribution: i128,
    pub cycle_seconds: u64,
    pub grace_seconds: u64,
    pub members: Vec<Address>,
    pub joined: Vec<Address>,
    pub payout_order: Vec<Address>,
    pub current_cycle: u32,
    /// 0 until every member has joined.
    pub cycle_started_at: u64,
    pub paid_this_cycle: Vec<Address>,
    /// Contributions held for the current cycle. Deposits are counted separately.
    pub pool: i128,
    /// Members whose deposit (one contribution) is still held.
    pub deposits: Vec<Address>,
    /// Members with a failed transfer that can still claim while this group is retained.
    pub owed_members: Vec<Address>,
    pub active: bool,
    pub cancelled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Reputation {
    pub score: i32,
    pub on_time: u32,
    pub late: u32,
    pub defaults: u32,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    NextId,
    Group(u64),
    Reputation(Address),
    Owed(u64, Address),
}

#[contract]
pub struct PayWise;

#[allow(clippy::too_many_arguments)]
#[contractimpl]
impl PayWise {
    pub fn create_group(
        env: Env,
        organiser: Address,
        name: String,
        asset: Address,
        contribution: i128,
        cycle_seconds: u64,
        grace_seconds: u64,
        members: Vec<Address>,
        payout_order: Vec<Address>,
    ) -> u64 {
        organiser.require_auth();
        assert!(contribution > 0, "invalid contribution");
        assert!(
            cycle_seconds > 0 && cycle_seconds <= MAX_CYCLE_SECONDS,
            "invalid cycle length"
        );
        assert!(grace_seconds <= MAX_GRACE_SECONDS, "invalid grace period");
        assert!(name.len() <= MAX_NAME_BYTES, "name too long");
        assert!(
            members.len() >= 2 && members.len() <= MAX_MEMBERS,
            "need 2 to 12 members"
        );
        assert!(
            members.len() == payout_order.len(),
            "payout order must match members"
        );
        assert!(members.contains(&organiser), "organiser must be a member");
        for i in 0..members.len() {
            let member = members.get(i).unwrap();
            assert!(!members.slice(0..i).contains(&member), "duplicate member");
            assert!(
                payout_order.contains(&member),
                "payout order must match members"
            );
        }
        let id = env
            .storage()
            .instance()
            .get::<_, u64>(&Key::NextId)
            .unwrap_or(0);
        let next_id = id.checked_add(1).expect("group id overflow");
        env.storage().instance().set(&Key::NextId, &next_id);
        let group = Group {
            id,
            name,
            organiser: organiser.clone(),
            asset,
            contribution,
            cycle_seconds,
            grace_seconds,
            members,
            joined: Vec::new(&env),
            payout_order,
            current_cycle: 0,
            cycle_started_at: 0,
            paid_this_cycle: Vec::new(&env),
            pool: 0,
            deposits: Vec::new(&env),
            owed_members: Vec::new(&env),
            active: true,
            cancelled: false,
        };
        Self::save(&env, &group);
        env.events()
            .publish((symbol_short!("group_new"), id), organiser);
        id
    }

    /// Opt in and lock a deposit of one contribution. The first cycle starts when the last member joins.
    pub fn join_group(env: Env, member: Address, group_id: u64) {
        member.require_auth();
        let mut group = Self::load(&env, group_id);
        assert!(group.active, "group inactive");
        assert!(group.members.contains(&member), "not eligible to join");
        assert!(!group.joined.contains(&member), "already joined");
        token::Client::new(&env, &group.asset).transfer(
            &member,
            &env.current_contract_address(),
            &group.contribution,
        );
        group.joined.push_back(member.clone());
        group.deposits.push_back(member.clone());
        if group.joined.len() == group.members.len() {
            group.cycle_started_at = env.ledger().timestamp();
        }
        Self::save(&env, &group);
        env.events()
            .publish((symbol_short!("joined"), group_id), member);
    }

    /// Call off a group that has not started, returning every deposit.
    pub fn cancel_unstarted(env: Env, caller: Address, group_id: u64) {
        caller.require_auth();
        let mut group = Self::load(&env, group_id);
        assert!(
            group.active && group.cycle_started_at == 0,
            "group already started or closed"
        );
        assert!(
            caller == group.organiser || group.joined.contains(&caller),
            "not allowed"
        );
        Self::cancel(&env, &mut group);
        Self::save(&env, &group);
    }

    pub fn contribute(env: Env, member: Address, group_id: u64) {
        member.require_auth();
        let mut group = Self::load(&env, group_id);
        assert!(group.active, "group inactive");
        assert!(group.members.contains(&member), "not a member");
        assert!(
            group.cycle_started_at > 0,
            "waiting for all members to join"
        );
        assert!(
            !group.paid_this_cycle.contains(&member),
            "already contributed"
        );
        token::Client::new(&env, &group.asset).transfer(
            &member,
            &env.current_contract_address(),
            &group.contribution,
        );
        group.paid_this_cycle.push_back(member.clone());
        group.pool += group.contribution;

        let mut rep = Self::reputation_for(&env, &member);
        if env.ledger().timestamp() > group.cycle_started_at + group.cycle_seconds {
            rep.late += 1;
            rep.score = (rep.score - LATE_PENALTY).max(0);
            env.events()
                .publish((symbol_short!("late"), group_id), member.clone());
        } else {
            rep.on_time += 1;
            rep.score = (rep.score + 1).min(100);
        }
        Self::save_reputation(&env, &group, &member, &rep);

        env.events().publish(
            (symbol_short!("contrib"), group_id),
            (member, group.contribution),
        );
        if group.paid_this_cycle.len() == group.members.len() {
            Self::pay(&env, &mut group);
        }
        Self::save(&env, &group);
    }

    /// Anyone may call this once the grace period ends. Deposits cover unpaid members and the
    /// pool is paid out. If any unpaid member has no deposit left, the group is cancelled and the
    /// current contributions and remaining deposits are returned.
    pub fn settle_overdue(env: Env, group_id: u64) {
        let mut group = Self::load(&env, group_id);
        assert!(
            group.active && group.cycle_started_at > 0,
            "group not running"
        );
        assert!(
            env.ledger().timestamp()
                > group.cycle_started_at + group.cycle_seconds + group.grace_seconds,
            "grace period has not ended"
        );
        let mut unpaid = Vec::new(&env);
        let mut covered = true;
        for member in group.members.iter() {
            if !group.paid_this_cycle.contains(&member) {
                covered = covered && group.deposits.contains(&member);
                unpaid.push_back(member);
            }
        }
        for member in unpaid.iter() {
            let mut rep = Self::reputation_for(&env, &member);
            rep.defaults += 1;
            rep.score = (rep.score - DEFAULT_PENALTY).max(0);
            Self::save_reputation(&env, &group, &member, &rep);
            env.events()
                .publish((symbol_short!("default"), group_id), member);
        }
        if covered {
            for member in unpaid.iter() {
                let index = group.deposits.first_index_of(&member).unwrap();
                group.deposits.remove(index);
                group.pool += group.contribution;
            }
            Self::pay(&env, &mut group);
        } else {
            Self::cancel(&env, &mut group);
        }
        Self::save(&env, &group);
    }

    /// Collect money that could not be delivered, for example after a missing trustline is restored.
    pub fn claim(env: Env, member: Address, group_id: u64) {
        member.require_auth();
        let mut group = Self::load(&env, group_id);
        let key = Key::Owed(group_id, member.clone());
        let amount: i128 = env
            .storage()
            .persistent()
            .get(&key)
            .expect("nothing to claim");
        env.storage().persistent().remove(&key);
        if let Some(index) = group.owed_members.first_index_of(&member) {
            group.owed_members.remove(index);
        }
        Self::save(&env, &group);
        token::Client::new(&env, &group.asset).transfer(
            &env.current_contract_address(),
            &member,
            &amount,
        );
    }

    pub fn get_group(env: Env, group_id: u64) -> Group {
        Self::load(&env, group_id)
    }
    pub fn get_members(env: Env, group_id: u64) -> Vec<Address> {
        Self::load(&env, group_id).members
    }
    pub fn get_joined(env: Env, group_id: u64) -> Vec<Address> {
        Self::load(&env, group_id).joined
    }
    pub fn get_reputation(env: Env, member: Address) -> Reputation {
        Self::reputation_for(&env, &member)
    }
    pub fn get_owed(env: Env, group_id: u64, member: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Owed(group_id, member))
            .unwrap_or(0)
    }
}

impl PayWise {
    fn load(env: &Env, id: u64) -> Group {
        env.storage()
            .persistent()
            .get(&Key::Group(id))
            .expect("unknown group")
    }

    fn save(env: &Env, group: &Group) {
        let key = Key::Group(group.id);
        let ttl = Self::ttl_for_group(env, group);
        env.storage().persistent().set(&key, group);
        env.storage().persistent().extend_ttl(&key, ttl / 2, ttl);
        // Keep the contract instance alive alongside the active group's expiry horizon.
        env.storage().instance().extend_ttl(ttl / 2, ttl);
        for member in group.owed_members.iter() {
            let owed_key = Key::Owed(group.id, member);
            env.storage()
                .persistent()
                .extend_ttl(&owed_key, ttl / 2, ttl);
        }
    }

    fn ttl_for_group(env: &Env, group: &Group) -> u32 {
        let cycle_window = group.cycle_seconds.saturating_add(group.grace_seconds);
        let requested_ttl =
            cycle_window.saturating_add(SECONDS_PER_LEDGER - 1) / SECONDS_PER_LEDGER;
        (requested_ttl.min(u64::from(u32::MAX)) as u32)
            .max(MIN_GROUP_TTL_LEDGERS)
            .min(env.storage().max_ttl())
    }

    fn reputation_for(env: &Env, member: &Address) -> Reputation {
        env.storage()
            .persistent()
            .get(&Key::Reputation(member.clone()))
            .unwrap_or(Reputation {
                score: 100,
                on_time: 0,
                late: 0,
                defaults: 0,
            })
    }

    fn save_reputation(env: &Env, group: &Group, member: &Address, rep: &Reputation) {
        let key = Key::Reputation(member.clone());
        let ttl = Self::ttl_for_group(env, group);
        env.storage().persistent().set(&key, rep);
        env.storage().persistent().extend_ttl(&key, ttl / 2, ttl);
    }

    /// A recipient who cannot receive must not block everyone else.
    fn send(env: &Env, group: &mut Group, to: &Address, amount: i128) {
        let client = token::Client::new(env, &group.asset);
        if client
            .try_transfer(&env.current_contract_address(), to, &amount)
            .is_err()
        {
            let key = Key::Owed(group.id, to.clone());
            let owed: i128 = env.storage().persistent().get(&key).unwrap_or(0);
            let total_owed = owed.checked_add(amount).expect("owed amount overflow");
            let ttl = Self::ttl_for_group(env, group);
            env.storage().persistent().set(&key, &total_owed);
            env.storage().persistent().extend_ttl(&key, ttl / 2, ttl);
            if !group.owed_members.contains(to) {
                group.owed_members.push_back(to.clone());
            }
            env.events()
                .publish((symbol_short!("owed"), group.id), (to.clone(), amount));
        }
    }

    fn return_deposits(env: &Env, group: &mut Group) {
        let deposits = group.deposits.clone();
        for member in deposits.iter() {
            Self::send(env, group, &member, group.contribution);
        }
        group.deposits = Vec::new(env);
    }

    fn cancel(env: &Env, group: &mut Group) {
        let paid_this_cycle = group.paid_this_cycle.clone();
        for member in paid_this_cycle.iter() {
            Self::send(env, group, &member, group.contribution);
        }
        Self::return_deposits(env, group);
        group.paid_this_cycle = Vec::new(env);
        group.pool = 0;
        group.active = false;
        group.cancelled = true;
        env.events()
            .publish((symbol_short!("cancelled"), group.id), ());
    }

    fn pay(env: &Env, group: &mut Group) {
        let recipient = group.payout_order.get(group.current_cycle).unwrap();
        let amount = group.pool;
        Self::send(env, group, &recipient, amount);
        env.events()
            .publish((symbol_short!("payout"), group.id), (recipient, amount));
        group.pool = 0;
        group.paid_this_cycle = Vec::new(env);
        group.current_cycle += 1;
        group.cycle_started_at = env.ledger().timestamp();
        if group.current_cycle >= group.payout_order.len() {
            group.active = false;
            Self::return_deposits(env, group);
        }
    }
}

#[cfg(test)]
mod test;
