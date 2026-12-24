# PayWise Soroban contract

This crate contains PayWise's on-chain group and payout rules. The root [README](../../README.md) documents the full browser-to-Stellar architecture, environment setup, deployment status, and product limits.

## Entry points

- `create_group` creates a group with a fixed member list and payout order.
- `join_group` records a member's authorization and locks one contribution as a deposit.
- `contribute` accepts the current cycle contribution, updates reputation, and pays the scheduled recipient when the group is fully funded.
- `settle_overdue` lets anyone settle after the grace period. Deposits cover one missed contribution each; an uncovered default cancels the group and returns the current pool and remaining deposits.
- `cancel_unstarted` returns deposits before the first cycle starts. The organiser or a joined member may call it.
- `claim` lets a recipient collect a failed transfer recorded as owed.
- `get_group`, `get_members`, `get_joined`, `get_reputation`, and `get_owed` expose contract state for reads.

## Rules and storage

A group has 2-12 unique members, a positive contribution, a name up to 64 bytes, a cycle longer than zero and no longer than 31 days, and a grace period from zero to 7 days. The organiser must be a member, and the payout order must contain each member.

Group, reputation, and owed records use persistent Soroban storage. `NextId` remains in instance storage. The group TTL is based on cycle plus grace time, rounded to five-second ledgers, with a seven-day minimum and the network maximum as the upper bound. Group updates extend the group, instance, and tracked owed entries; reputation records use the associated group's TTL horizon. These are rolling TTLs, not permanent storage. An owed balance may become stranded if its group and owed record expire before the member claims it.

## Build and verify

Requires Rust, the `wasm32v1-none` target, and Stellar CLI compatible with Soroban SDK 22.

```sh
cargo fmt --manifest-path contracts/paywise/Cargo.toml -- --check
cargo clippy --manifest-path contracts/paywise/Cargo.toml --all-targets -- -D warnings -A clippy::too_many_arguments
cargo test --manifest-path contracts/paywise/Cargo.toml
stellar contract build --manifest-path contracts/paywise/Cargo.toml
```

PayWise is a Testnet-only, unaudited prototype. It has no mainnet or naira integration. Reputation is not Sybil-resistant and can be farmed with multiple wallets. Do not use it with real funds.
