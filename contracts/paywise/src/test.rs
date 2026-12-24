use super::*;
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, IssuerFlags, Ledger as _},
    token::StellarAssetClient,
};

const CYCLE: u64 = 60;
const GRACE: u64 = 30;

struct Setup {
    env: Env,
    contract: Address,
    asset: Address,
    members: Vec<Address>,
}

impl Setup {
    fn new(count: u32) -> Setup {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_000);
        let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        sac.issuer().set_flag(IssuerFlags::RevocableFlag);
        let asset = sac.address();
        let mut members = Vec::new(&env);
        for _ in 0..count {
            let m = Address::generate(&env);
            StellarAssetClient::new(&env, &asset).mint(&m, &100);
            members.push_back(m);
        }
        let contract = env.register(PayWise, ());
        Setup {
            env,
            contract,
            asset,
            members,
        }
    }
    fn client(&self) -> PayWiseClient<'_> {
        PayWiseClient::new(&self.env, &self.contract)
    }
    fn m(&self, i: u32) -> Address {
        self.members.get(i).unwrap()
    }
    fn create(&self) -> u64 {
        self.client().create_group(
            &self.m(0),
            &String::from_str(&self.env, "Test Ajo"),
            &self.asset,
            &10,
            &CYCLE,
            &GRACE,
            &self.members,
            &self.members,
        )
    }
    fn started(&self) -> u64 {
        let id = self.create();
        for m in self.members.iter() {
            self.client().join_group(&m, &id);
        }
        id
    }
    fn pay(&self, id: u64, who: &[u32]) {
        for &i in who {
            self.client().contribute(&self.m(i), &id);
        }
    }
    fn balance(&self, i: u32) -> i128 {
        token::Client::new(&self.env, &self.asset).balance(&self.m(i))
    }
    fn held(&self) -> i128 {
        token::Client::new(&self.env, &self.asset).balance(&self.contract)
    }
    fn overdue(&self) {
        self.env
            .ledger()
            .with_mut(|l| l.timestamp += CYCLE + GRACE + 1);
    }
}

#[test]
fn full_group_completes_and_returns_deposits() {
    let s = Setup::new(3);
    let id = s.started();
    for _ in 0..3 {
        s.pay(id, &[0, 1, 2]);
    }
    assert!(!s.client().get_group(&id).active);
    for i in 0..3 {
        assert_eq!(s.balance(i), 100);
    }
    assert_eq!(s.held(), 0);
}

#[test]
fn no_payments_until_everyone_joins() {
    let s = Setup::new(2);
    let id = s.create();
    s.client().join_group(&s.m(0), &id);
    assert!(s.client().try_contribute(&s.m(0), &id).is_err());
    s.client().join_group(&s.m(1), &id);
    s.pay(id, &[0, 1]);
}

#[test]
fn unstarted_group_can_be_cancelled() {
    let s = Setup::new(3);
    let id = s.create();
    s.client().join_group(&s.m(1), &id);
    assert!(s.client().try_cancel_unstarted(&s.m(2), &id).is_err());
    s.client().cancel_unstarted(&s.m(1), &id);
    assert_eq!(s.balance(1), 100);
    assert!(s.client().get_group(&id).cancelled);
}

#[test]
fn deposit_covers_one_missed_payment() {
    let s = Setup::new(3);
    let id = s.started();
    s.pay(id, &[0, 1]);
    assert!(s.client().try_settle_overdue(&id).is_err());
    s.overdue();
    s.client().settle_overdue(&id);
    assert_eq!(s.balance(0), 110);
    assert_eq!(s.client().get_group(&id).current_cycle, 1);
    assert_eq!(s.client().get_reputation(&s.m(2)).defaults, 1);
    assert_eq!(s.client().get_reputation(&s.m(2)).score, 75);
}

#[test]
fn second_miss_cancels_and_refunds() {
    let s = Setup::new(3);
    let id = s.started();
    s.pay(id, &[0, 1]);
    s.overdue();
    s.client().settle_overdue(&id);
    s.pay(id, &[0, 1]);
    s.overdue();
    s.client().settle_overdue(&id);
    assert!(s.client().get_group(&id).cancelled);
    assert_eq!(s.held(), 0);
    assert_eq!(s.balance(0), 120);
    assert_eq!(s.balance(1), 90);
    assert_eq!(s.balance(2), 90);
    assert!(s.client().try_settle_overdue(&id).is_err());
}

#[test]
fn late_payment_costs_points_and_earns_none() {
    let s = Setup::new(2);
    let id = s.started();
    s.pay(id, &[0]);
    s.env.ledger().with_mut(|l| l.timestamp += CYCLE + 1);
    s.pay(id, &[1]);
    let rep = s.client().get_reputation(&s.m(1));
    assert_eq!((rep.score, rep.late, rep.on_time), (95, 1, 0));
}

#[test]
fn people_who_never_joined_are_not_penalised() {
    let s = Setup::new(2);
    let id = s.create();
    s.overdue();
    assert!(s.client().try_settle_overdue(&id).is_err());
    assert_eq!(s.client().get_reputation(&s.m(1)).score, 100);
}

#[test]
fn blocked_recipient_does_not_freeze_the_group() {
    let s = Setup::new(2);
    let id = s.started();
    let admin = StellarAssetClient::new(&s.env, &s.asset);
    s.pay(id, &[0, 1]);
    s.pay(id, &[0]);
    admin.set_authorized(&s.m(1), &false);
    s.overdue();
    s.client().settle_overdue(&id);
    let owed = s.client().get_owed(&id, &s.m(1));
    assert!(owed > 0);
    admin.set_authorized(&s.m(1), &true);
    s.client().claim(&s.m(1), &id);
    assert_eq!(s.held(), 0);
}

#[test]
fn contract_records_use_persistent_storage_and_extend_ttl() {
    let s = Setup::new(2);
    let id = s.started();
    let group_key = Key::Group(id);
    let next_id_key = Key::NextId;

    let group_ttl = s.env.as_contract(&s.contract, || {
        assert!(s.env.storage().persistent().has(&group_key));
        assert!(s.env.storage().instance().has(&next_id_key));
        assert!(!s.env.storage().instance().has(&group_key));
        s.env.storage().persistent().get_ttl(&group_key)
    });
    assert!(group_ttl >= MIN_GROUP_TTL_LEDGERS);

    // Move past the threshold so the next group update must extend its TTL.
    s.env.ledger().set_sequence_number(group_ttl / 2 + 10);
    s.client().contribute(&s.m(0), &id);
    let group_ttl_after_update = s.env.as_contract(&s.contract, || {
        s.env.storage().persistent().get_ttl(&group_key)
    });
    assert!(group_ttl_after_update > group_ttl / 2);

    let reputation_key = Key::Reputation(s.m(0));
    let reputation_ttl = s.env.as_contract(&s.contract, || {
        assert!(s.env.storage().persistent().has(&reputation_key));
        assert!(!s.env.storage().instance().has(&reputation_key));
        s.env.storage().persistent().get_ttl(&reputation_key)
    });
    assert_eq!(reputation_ttl, MIN_GROUP_TTL_LEDGERS);

    let blocked = StellarAssetClient::new(&s.env, &s.asset);
    blocked.set_authorized(&s.m(0), &false);
    s.client().contribute(&s.m(1), &id);
    let owed_key = Key::Owed(id, s.m(0));
    let owed_ttl = s.env.as_contract(&s.contract, || {
        assert!(s.env.storage().persistent().has(&owed_key));
        assert!(!s.env.storage().instance().has(&owed_key));
        s.env.storage().persistent().get_ttl(&owed_key)
    });
    assert_eq!(owed_ttl, MIN_GROUP_TTL_LEDGERS);
    assert!(s.client().get_owed(&id, &s.m(0)) > 0);

    // Group activity also refreshes the persistent owed entry's TTL.
    blocked.set_authorized(&s.m(0), &true);
    s.env.ledger().set_sequence_number(group_ttl + 20);
    s.client().contribute(&s.m(0), &id);
    let owed_ttl_after_update = s.env.as_contract(&s.contract, || {
        s.env.storage().persistent().get_ttl(&owed_key)
    });
    assert!(owed_ttl_after_update > owed_ttl / 2);
}

#[test]
fn rejects_double_payment() {
    let s = Setup::new(2);
    let id = s.started();
    s.pay(id, &[0]);
    assert!(s.client().try_contribute(&s.m(0), &id).is_err());
}

#[test]
fn rejects_bad_terms() {
    let s = Setup::new(13);
    let name = String::from_str(&s.env, "Too big");
    assert!(s
        .client()
        .try_create_group(
            &s.m(0),
            &name,
            &s.asset,
            &10,
            &CYCLE,
            &GRACE,
            &s.members,
            &s.members
        )
        .is_err());
    let two = s.members.slice(0..2);
    let bad = s.members.slice(1..3);
    assert!(s
        .client()
        .try_create_group(&s.m(0), &name, &s.asset, &10, &CYCLE, &GRACE, &two, &bad)
        .is_err());
}
