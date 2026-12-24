# PayWise

**Ajo without the runaway collector.** PayWise is a mobile-first rotating savings app for Stellar. Members join a fixed payout order, lock one contribution as a deposit, contribute each cycle, and the contract pays the scheduled recipient when the pool is funded.

## Testnet deployment status

The testnet deployment recorded by the previous version of this README is [`CAXB43DKZ5IXE23LUZ3Y3AS54CMIA6ZTBLOBEACDQXGSSN32B7ZRT55H`](https://stellar.expert/explorer/testnet/contract/CAXB43DKZ5IXE23LUZ3Y3AS54CMIA6ZTBLOBEACDQXGSSN32B7ZRT55H), with recorded WASM hash `cf867e19e22d897e64f341b90a4f4ed15f7160bf819d5a495f56b8d3b0b03098`.

That deployment predates the persistent-storage changes in this repository. The current source has **not** been deployed to a new contract ID, so this reference does not verify the current source behavior. Do not use it to evaluate the persistent-storage implementation. No new contract ID or transaction hashes are claimed here.

The example env values below point to the recorded deployment for reading its existing testnet data. Replace `VITE_CONTRACT_ID` after deploying the current source if you want the browser to exercise this version.

## What is implemented

- Soroban contract entry points for group creation, joining, contributions, automatic payouts, overdue settlement, unstarted cancellation, failed-transfer claims, and read-only group and reputation views.
- Freighter-signed browser flows for create, join, contribute, settle, claim, and cancel. Group actions appear when the connected wallet, group state, network, and deadline make them valid.
- Live group data from Soroban RPC. Activity uses recent RPC events and a browser cache of observed transaction hashes; if neither has entries, the UI shows an empty state.
- Invite links/codes and a locally saved list of group IDs. The browser list is not a global index of every contract group.

There is no seeded savings circle or simulated contribution history in the app.

## Contract rules and limits

- Stellar Testnet only. The browser signs transactions with Freighter and uses native testnet XLM by default.
- Groups have 2-12 members, contribution amounts above zero, cycle lengths up to 31 days, and grace periods up to 7 days.
- Joining locks a deposit equal to one contribution. The first cycle starts when the last member joins. The organiser or a joined member can cancel before the first cycle starts.
- Contributions after the cycle deadline lose 5 reputation points. After the grace deadline, anyone can settle the cycle. A missed member's deposit covers one missed contribution and costs 25 reputation points. If an unpaid member has no deposit left, the contract cancels the group and returns current contributions and remaining deposits.
- A failed token transfer becomes an owed balance that the recipient can claim while the group and owed storage remain available. Persistent entries have rolling TTLs; activity refreshes them. If storage expires before a claim, the contract has no admin withdrawal path to recover the stranded tokens.
- Reputation starts at 100, increases by one for an on-time contribution, and is reduced for late payments and defaults. It is not identity-bound or Sybil-resistant; members can farm it with multiple wallets. Reputation records can also expire after their storage TTL.

This is a hackathon prototype. It has no independent security audit, no mainnet deployment, and no naira cash-in/cash-out or SEP-24 anchor integration. Do not use it with real funds.

## Run locally

Requires Node.js 20+ and npm.

```sh
npm ci --prefix app
npm test --prefix app
npm run dev --prefix app
npm run build --prefix app
```

Copy `.env.example` to `app/.env`. The included contract ID is the prior deployment described above, not the current source build. `VITE_READ_ACCOUNT` is a public testnet account used only as the source for read simulations; the app never needs its secret key or seed phrase. Freighter must be connected to Stellar Testnet to sign transactions.

```dotenv
VITE_STELLAR_NETWORK=testnet
VITE_CONTRACT_ID=CAXB43DKZ5IXE23LUZ3Y3AS54CMIA6ZTBLOBEACDQXGSSN32B7ZRT55H
VITE_READ_ACCOUNT=GBWX6N3SIKETUSUPPH3SNU5C6LJX6ZCOIRSVTMJFP74KCVG2KWBEDAQO
VITE_STELLAR_RPC=https://soroban-testnet.stellar.org
VITE_HORIZON=https://horizon-testnet.stellar.org
VITE_ASSET_ID=
```

`VITE_ASSET_ID` is optional; an empty value selects native testnet XLM. `app/.env` is gitignored.

## Contract build and checks

Requires Rust, the `wasm32v1-none` target, and Stellar CLI.

```sh
cargo fmt --manifest-path contracts/paywise/Cargo.toml -- --check
cargo clippy --manifest-path contracts/paywise/Cargo.toml --all-targets -- -D warnings -A clippy::too_many_arguments
cargo test --manifest-path contracts/paywise/Cargo.toml
stellar contract build --manifest-path contracts/paywise/Cargo.toml
```

The contract suite has 11 tests. Frontend tests cover valid settlement, claim, and cancellation conditions. GitHub Actions runs formatting, Clippy, contract tests, frontend tests, and the frontend build.
