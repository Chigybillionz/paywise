# PayWise

**Ajo without the runaway collector.** PayWise is a mobile-first rotating-savings app on Stellar. The Soroban contract holds contributions, tracks members and cycles, and pays the scheduled member when the full cycle is funded.

## Current testnet deployment

> This deployment runs the previous contract (no deposits). Redeploy and update the ID, hashes and demo details below.

- Network: Stellar Testnet
- Contract ID: [`CAAOO35RRZAATVLPFQE74TN24CSBQKD6Z4KCQCLTNQ5SCMJKDRWH4QPG`](https://stellar.expert/explorer/testnet/contract/CAAOO35RRZAATVLPFQE74TN24CSBQKD6Z4KCQCLTNQ5SCMJKDRWH4QPG)
- Contract WASM hash: `0948bd31d3f5ee0acc23f9730c7460e005e093d49d3b6b98fec546afd8cb28ba`
- Demo group: ID `0`, 4 testnet accounts, 10 XLM contribution, 7-day cycle
- Result: all four joined and contributed; the final contribution automatically transferred the 40 XLM pool to payout-order member 1. The group is active in cycle 2 with a zero pool.

All 11 transaction results below were fetched from Stellar testnet RPC and returned success. Open the linked Stellar Expert page to inspect each transaction.

| Step | Transaction hash | Stellar Expert |
| --- | --- | --- |
| Upload contract WASM | `874ce89250ec3c220f02c5b69fb0def6ef4848fdea89be43a2c058755537821c` | [View](https://stellar.expert/explorer/testnet/tx/874ce89250ec3c220f02c5b69fb0def6ef4848fdea89be43a2c058755537821c) |
| Deploy contract | `79b2b710e3c9d0e60e3bec1e97e36af52fe65529452aec7c6aa28629c6122463` | [View](https://stellar.expert/explorer/testnet/tx/79b2b710e3c9d0e60e3bec1e97e36af52fe65529452aec7c6aa28629c6122463) |
| Create group 0 | `1d234c4281930760e16acc4a16a5815cabcc29b52a9dfcb5df7ff745d71bbc8f` | [View](https://stellar.expert/explorer/testnet/tx/1d234c4281930760e16acc4a16a5815cabcc29b52a9dfcb5df7ff745d71bbc8f) |
| Member 1 joins | `e7e588641e6cd339b231c183a36f4f6840caf38fd0609a821898d844b0994192` | [View](https://stellar.expert/explorer/testnet/tx/e7e588641e6cd339b231c183a36f4f6840caf38fd0609a821898d844b0994192) |
| Member 2 joins | `dcc35859dabb4a0fc0ebe1ece3b97db8d160afd640496619f3248382c4a3b3fc` | [View](https://stellar.expert/explorer/testnet/tx/dcc35859dabb4a0fc0ebe1ece3b97db8d160afd640496619f3248382c4a3b3fc) |
| Member 3 joins | `83499fd46b50d84b02737d9173c630d9d7956f1576c35366fadcc8e3ef961cf4` | [View](https://stellar.expert/explorer/testnet/tx/83499fd46b50d84b02737d9173c630d9d7956f1576c35366fadcc8e3ef961cf4) |
| Member 4 joins | `9f4d11939cd35cbc866e0005a4046600f80b9d55fd1b332b4f5794cbbf929e2d` | [View](https://stellar.expert/explorer/testnet/tx/9f4d11939cd35cbc866e0005a4046600f80b9d55fd1b332b4f5794cbbf929e2d) |
| Member 1 contributes 10 XLM | `c4339d15931721b5efbdfe01509afe37fe5e12454fe771063c8c740a3439bcdb` | [View](https://stellar.expert/explorer/testnet/tx/c4339d15931721b5efbdfe01509afe37fe5e12454fe771063c8c740a3439bcdb) |
| Member 2 contributes 10 XLM | `ebe09477e98f36d5d2fd763b65060d4569785d3778d5205923389ac24e08bacd` | [View](https://stellar.expert/explorer/testnet/tx/ebe09477e98f36d5d2fd763b65060d4569785d3778d5205923389ac24e08bacd) |
| Member 3 contributes 10 XLM | `e5f4c2dde7f1f0bdaa4ace273ceea7287bb8b1b625fc322d41b97910f3f999bf` | [View](https://stellar.expert/explorer/testnet/tx/e5f4c2dde7f1f0bdaa4ace273ceea7287bb8b1b625fc322d41b97910f3f999bf) |
| Member 4 contributes; contract pays member 1 40 XLM | `b2ac4fa7705f48bde5e27401184e1a67212deb503caf9351c54bf6e9e967c4d7` | [View](https://stellar.expert/explorer/testnet/tx/b2ac4fa7705f48bde5e27401184e1a67212deb503caf9351c54bf6e9e967c4d7) |

## Real / demo / roadmap

### Real on testnet

- Soroban contract functions for group creation, member join tracking, contributions, automatic payout, late flags, and reputation.
- The contract exposes `get_group`, `get_members`, `get_joined`, and `get_reputation` views.
- A four-member, one-cycle testnet run completed using native testnet XLM.
- The overview reads group 0 from Soroban RPC when `VITE_CONTRACT_ID` and `VITE_READ_ACCOUNT` are configured.

### Demo only

- The original sample savings circle, its seeded member names, dashboard statistics, and local contribution interaction are simulated in the browser.
- The live testnet group appears in a separate card marked **ON-CHAIN**. Do not interpret the demo card or sample ledger as blockchain history.
- Freighter signing is present as a wallet connection scaffold; frontend create/join/contribute submission is not fully wired yet.

### Roadmap / not built

- Naira cash-in/cash-out and SEP-24 anchor integration (requires an appropriate partner and compliance work).
- Mainnet deployment, an independent contract audit, loans, and yield.
- Fully wallet-driven create, join, contribute, and transaction-ledger flows in the browser.

## Run locally

Requires Node.js 20+ and npm.

```sh
npm install --prefix app
npm run dev --prefix app
npm run build --prefix app
```

Copy `.env.example` to `app/.env`, then set the deployed contract ID and a funded public testnet account used as the simulation source:

```dotenv
VITE_STELLAR_NETWORK=testnet
VITE_CONTRACT_ID=CAAOO35RRZAATVLPFQE74TN24CSBQKD6Z4KCQCLTNQ5SCMJKDRWH4QPG
VITE_READ_ACCOUNT=YOUR_FUNDED_TESTNET_PUBLIC_KEY
VITE_STELLAR_RPC=https://soroban-testnet.stellar.org
VITE_HORIZON=https://horizon-testnet.stellar.org
```

The app never needs a secret key or seed phrase. `app/.env` is gitignored. Connect Freighter on Testnet for wallet features.

To query the configured public testnet group directly with the same Stellar SDK read flow used by the dashboard:

```sh
node app/verify-live.mjs CAAOO35RRZAATVLPFQE74TN24CSBQKD6Z4KCQCLTNQ5SCMJKDRWH4QPG YOUR_FUNDED_TESTNET_PUBLIC_KEY
```

## Contract build and tests

Requires Rust, a WASM target, and Stellar CLI.

```sh
cargo test --manifest-path contracts/paywise/Cargo.toml
stellar contract build --manifest-path contracts/paywise/Cargo.toml
```

The ten contract tests cover joining, cancellation, full completion, deposit cover, refunds, penalties, blocked recipients, duplicate payments and invalid terms.
