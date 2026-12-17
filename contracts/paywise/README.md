# Soroban contract

The contract keeps each group and reputation record in persistent Soroban storage. Contributions transfer the configured Stellar token into the contract; once every member has paid, the contract transfers the pool to the fixed payout-order recipient and advances the cycle. There is no admin withdrawal entry point.

Build and test with a Rust toolchain and Stellar CLI compatible with Soroban SDK 22:

```sh
cargo test --manifest-path contracts/paywise/Cargo.toml
stellar contract build --manifest-path contracts/paywise/Cargo.toml
```

Deploy and invoke from Stellar CLI after installing/configuring the CLI. Never use a mainnet wallet or real funds with this hackathon prototype.

## Rules

- A group has 2 to 12 members, a fixed payout order, and cycle and grace lengths in seconds.
- `join_group` locks a deposit of one contribution. The first cycle starts when the last member joins. Before that, `cancel_unstarted` returns all deposits.
- Paying after the cycle deadline costs 5 reputation points.
- After the grace period anyone can call `settle_overdue`. Deposits cover unpaid members (25 points each). If an unpaid member has no deposit left, the group is cancelled and current contributions and remaining deposits are returned.
- If a transfer to a member fails, the amount is held for them to `claim`.

Deposits limit losses but do not stop a member who collects early and then quits.

The UI demo is local sample state and is not a contract deployment.
