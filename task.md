# Remaining PayWise Tasks

## Browser wallet and transactions

- [ ] Verify Freighter is enabled for the PayWise Chrome profile and set it to Stellar Testnet.
- [ ] Verify Freighter connection, public address display, and testnet network detection.
- [x] Wire group creation to the Soroban contract and show the fixed payout order before signing.
- [x] Implement invite links/codes and the authenticated on-chain join flow.
- [x] Wire contributions to the contract with confirmation, pending, success, and error states.
- [x] Keep demo actions visibly separate from real testnet transactions.

## Live group experience

- [x] Replace sample dashboard balances, cycle details, member names, and statuses with contract data.
- [x] Load contribution and payout history with real transaction hashes and Stellar Expert links.
- [x] Show late-member and reputation state from contract data, including the grace period.
- [ ] Verify the browser flow end to end with four funded testnet wallets and record the resulting hashes.

## Project completion

- [ ] Add the canonical `PayWise-PRD.md` to the project if it should live in this repository.
- [ ] Review the npm dependency vulnerabilities reported during install and reduce the production bundle size.
- [x] Initialize Git and publish the repository when ready; keep `.env` files and all secret material out of Git.
- [ ] Update the README with any new browser transaction IDs and current demo/roadmap status.

## Roadmap (not MVP blockers)

- [ ] Research a licensed anchor and SEP-24 on/off-ramp integration for naira deposits and withdrawals.
- [ ] Plan an independent contract audit before any mainnet deployment or real-money use.
