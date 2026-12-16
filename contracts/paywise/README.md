# Soroban contract

The contract keeps each group and reputation record in persistent Soroban storage. Contributions transfer the configured Stellar token into the contract; once every member has paid, the contract transfers the pool to the fixed payout-order recipient and advances the cycle. There is no admin withdrawal entry point.

Build and test with a Rust toolchain and Stellar CLI compatible with Soroban SDK 22:

```sh
cargo test --manifest-path contracts/paywise/Cargo.toml
stellar contract build --manifest-path contracts/paywise/Cargo.toml
```

Deploy and invoke from Stellar CLI after installing/configuring the CLI. Never use a mainnet wallet or real funds with this hackathon prototype.

`join_group` records a member's authenticated opt-in event; the roster and payout order are fixed when the organiser creates the group. The UI demo is local sample state and is not a contract deployment.
