# PayWise Soroban contract

This crate contains the current PayWise source. It stores groups, reputation, and owed balances in persistent Soroban storage with rolling TTL extension. The group ID counter remains in instance storage and is extended with group updates. The current source has not been deployed; the existing testnet reference and its recorded WASM hash are described in the root README and refer to an older build.

## Build and verify

Requires Rust, the `wasm32v1-none` target, and Stellar CLI compatible with Soroban SDK 22.

```sh
cargo fmt --manifest-path contracts/paywise/Cargo.toml -- --check
cargo clippy --manifest-path contracts/paywise/Cargo.toml --all-targets -- -D warnings -A clippy::too_many_arguments
cargo test --manifest-path contracts/paywise/Cargo.toml
stellar contract build --manifest-path contracts/paywise/Cargo.toml
```

Deploy and invoke only on Stellar Testnet. The browser uses Freighter for transaction signing; never put a secret key or seed phrase in the app or repository.

## Rules

- A group has 2-12 unique members, a fixed payout order containing those members, a positive contribution, a cycle length of at most 31 days, and a grace period of at most 7 days. Names are limited to 64 bytes.
- `join_group` transfers and locks one contribution as a deposit. The first cycle starts when the last member joins. Before it starts, the organiser or any joined member may call `cancel_unstarted` to return deposits.
- Each joined member contributes once per cycle. When all have paid, the contract transfers the pool to the next fixed recipient and advances the cycle. Deposits are returned after the final payout.
- Paying after the cycle deadline reduces reputation by 5 points. After the grace deadline, anyone may call `settle_overdue`. A missed member's deposit covers one contribution and reduces reputation by 25 points. If any unpaid member has no deposit available, the group is cancelled and current contributions plus remaining deposits are returned.
- A failed token transfer is recorded as owed, so a missing trustline or temporarily blocked recipient does not stop the group. The member can call `claim` while the group and owed entries remain in storage.

## Storage and retention

Group entries receive a TTL based on the cycle plus grace window, rounded to five-second ledgers and bounded by the network maximum, with a 120,960-ledger (seven-day) minimum. Reputation and owed entries use the associated group's retention horizon. Group updates extend owed entries tracked for that group; the contract instance is extended alongside group updates.

These are rolling TTLs, not permanent records. If a group and its owed entry expire before the recipient claims, the contract has no admin withdrawal entry point and those tokens may remain stranded. Reputation can also expire after its TTL and start again at the default score of 100.

Reputation is not proof of identity or unique participation. The score can be farmed with multiple wallets; the contract has no Sybil resistance.

## Security and scope

This is an unaudited hackathon prototype for Stellar Testnet only. It has no mainnet deployment and no naira on/off-ramp or SEP-24 integration. Deposits reduce losses from one missed contribution but do not prevent a member from collecting early and leaving. Do not use it with real funds.
