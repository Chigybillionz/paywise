# PayWise

PayWise is a rotating savings (Ajo) app built on Stellar. A group agrees on a contribution, a membership list, and a fixed payout order. Members join by locking one contribution as a deposit, then contribute each cycle. Soroban enforces the group rules and sends a funded cycle's pool to its scheduled recipient.

## Project status

- Stellar Testnet only.
- No independent security audit and no mainnet deployment.
- No naira cash-in or cash-out, fiat integration, or SEP-24 anchor.
- Reputation is an address-based score, not proof of identity. It can be farmed with multiple wallets.
- The contract source in this repository includes persistent-storage changes. The repository does not record a verified deployment of that source. The contract ID in `.env.example` is a previously recorded deployment and may point to older code.
- Do not use PayWise with real funds.

## How a savings group works

1. An organiser creates a group with 2-12 unique members, a positive contribution, cycle and grace periods, and a fixed payout order containing those members.
2. Each listed member joins and locks one contribution as a deposit. The first cycle starts when all members have joined. Before it starts, the organiser or any joined member can cancel the group and return the deposits.
3. Each joined member contributes once for the cycle. When all members have paid, the contract pays the scheduled recipient and advances the cycle. Deposits are returned after the last payout.
4. A payment after the cycle due time reduces that member's reputation by 5. Once the grace period has ended, anyone can call `settle_overdue`. Each missed member loses 25 reputation points and their deposit covers one contribution. If any unpaid member has no deposit available, the contract cancels the group and returns the current pool and remaining deposits.
5. If a transfer cannot reach its recipient, the contract records an owed balance. That member can call `claim` while the group and owed record remain available.

## Architecture

The browser talks directly to Stellar Testnet. There is no PayWise API server or hosted database. Vercel serves the static frontend; the Soroban contract is the source of truth for group state and transfers. Browser storage keeps convenience data only.

```mermaid
flowchart LR
  source["GitHub repository"] -->|"connected production build"| vercel["Vercel static hosting<br/>VITE values are inserted at build time"]

  subgraph browser["Member's browser"]
    ui["React and TypeScript UI<br/>App, groups, actions, account pages"]
    client["Stellar SDK client<br/>read, simulate, build, submit"]
    wallet["Freighter wallet<br/>holds keys and signs transactions"]
    cache["localStorage<br/>known group IDs and cached activity entries"]
    ui --> client
    ui <--> cache
    client -->|"unsigned transaction XDR"| wallet
    wallet -->|"signed transaction XDR"| client
  end

  vercel -->|"HTML, CSS, JavaScript"| ui

  subgraph testnet["Stellar Testnet"]
    rpc["Soroban RPC"]
    contract["PayWise Soroban contract"]
    storage["Contract storage<br/>Persistent: groups, reputation, owed balances<br/>Instance: next group ID"]
    token["Stellar token contract<br/>native testnet XLM by default"]
    rpc -->|"execute invocation"| contract
    contract --> storage
    contract -->|"transfer or return tokens"| token
  end

  client -->|"view simulations and event queries"| rpc
  client -->|"submit signed transaction"| rpc
  rpc -->|"results and recent events"| client
```

### What each part does

- **Frontend:** React and TypeScript render the workspace, group, activity, and reputation views. Group actions are shown when the wallet, network, group state, and deadline allow them.
- **Freighter:** the member's wallet provides the public address and signs write transactions. The app does not need a seed phrase or secret key.
- **Stellar SDK client:** reads group and reputation data through Soroban RPC, simulates transactions, builds transaction XDR, requests a Freighter signature, and submits the signed transaction to RPC. Group creation is blocked if the simulated fee is over 0.1 XLM; the actual fee depends on the deployed contract and network simulation.
- **Soroban contract:** checks membership and deadlines, accepts contributions and deposits, pays the fixed recipient, records failed transfers as owed, and updates reputation.
- **Soroban storage:** `Group`, `Reputation`, and `Owed` records use persistent storage. `NextId` remains in instance storage. Group updates extend the relevant TTLs, including owed records tracked by the group.
- **Browser storage:** the UI saves group IDs and observed transaction hashes locally. This is not a global group directory or the source of truth. Activity comes from recent RPC events and saved entries that include observed transaction hashes; with no entries available, the app shows an empty state.
- **Vercel:** serves the built frontend. There is no server-side runtime needed for normal app reads or writes. `VITE_*` values are public and baked into the frontend at build time.

## Contract limits and retention

| Rule | Limit or behavior |
| --- | --- |
| Members | 2-12 unique addresses; organiser must be a member |
| Group name | Up to 64 bytes |
| Contribution | Must be greater than zero; no contract-level maximum is set |
| Cycle length | More than zero and up to 31 days |
| Grace period | Zero to 7 days |
| Payout order | Must contain every group member exactly once |
| Join deposit | One contribution per member, locked when joining |
| Reputation | Starts at 100; on-time payment adds 1; late payment subtracts 5; default subtracts 25; score is bounded from 0 to 100 |

Group records get a rolling TTL based on the cycle plus grace period, rounded to five-second ledgers, with a seven-day minimum and the network maximum as the upper bound. Reputation and owed records use the associated group's retention horizon. These records are not permanent: if an owed record expires before its member claims it, the contract has no admin withdrawal path and the tokens may remain stranded. Reputation records can also expire and later start again at 100.

## Testnet reference

A previous README recorded this Stellar Testnet contract address: [`CAXB43DKZ5IXE23LUZ3Y3AS54CMIA6ZTBLOBEACDQXGSSN32B7ZRT55H`](https://stellar.expert/explorer/testnet/contract/CAXB43DKZ5IXE23LUZ3Y3AS54CMIA6ZTBLOBEACDQXGSSN32B7ZRT55H). It predates the persistent-storage changes. It is retained as a historical reference, not as verification of the current source. This README does not claim a new contract ID or transaction hash.

## Run locally

Requires Node.js 20+ and npm. Copy the example environment file, then install and run the frontend:

```sh
cp .env.example app/.env
npm ci --prefix app
npm test --prefix app
npm run dev --prefix app
npm run build --prefix app
```

`VITE_CONTRACT_ID` must identify the contract you want the frontend to call. The value currently in `.env.example` is the historical address above; replace it after deploying the current contract source. `VITE_READ_ACCOUNT` is a public testnet address used as the source account for read simulations. Native testnet XLM is the default asset; `VITE_ASSET_ID` is optional.

For Vercel, add the `VITE_*` values in the project's Environment Variables settings for the deployment environment, then create a new deployment. Updating variables does not change an already-built site. All `VITE_*` values are visible to browser users, so never put secret keys, seed phrases, or private credentials there.

## Contract checks and CI

Requires Rust, the `wasm32v1-none` target, and a Stellar CLI compatible with Soroban SDK 22.

```sh
cargo fmt --manifest-path contracts/paywise/Cargo.toml -- --check
cargo clippy --manifest-path contracts/paywise/Cargo.toml --all-targets -- -D warnings -A clippy::too_many_arguments
cargo test --manifest-path contracts/paywise/Cargo.toml
stellar contract build --manifest-path contracts/paywise/Cargo.toml
```

The GitHub Actions workflow runs formatting, Clippy, contract tests, frontend tests, and the frontend build. The contract test suite has 11 tests; the frontend suite covers the validity conditions for settlement, claim, and cancellation.

## License

MIT. See [LICENSE](LICENSE).
