# PayWise End-to-End Manual Test Guide (Stellar Testnet)

This guide walks through verifying the full PayWise browser flow on **Stellar Testnet** using **4 funded Freighter wallets**.

---

## 1. Prerequisites

1. **Contract deployment check**
   - Ensure the deposit-backed contract in [lib.rs](contracts/paywise/src/lib.rs) is deployed to Stellar Testnet and `VITE_CONTRACT_ID` in `app/.env` points to that contract ID.
   - Verify `app/.env` contains:
     ```dotenv
     VITE_STELLAR_NETWORK=testnet
     VITE_CONTRACT_ID=<YOUR_DEPLOYED_TESTNET_CONTRACT_ID>
     VITE_READ_ACCOUNT=<YOUR_FUNDED_TESTNET_PUBLIC_KEY>
     VITE_STELLAR_RPC=https://soroban-testnet.stellar.org
     VITE_HORIZON=https://horizon-testnet.stellar.org
     ```
2. **4 Funded Freighter Testnet Wallets**
   - Create or import 4 accounts in Freighter (`Wallet 1` through `Wallet 4`).
   - Switch Freighter to **Stellar Testnet**.
   - Fund all 4 accounts with Testnet XLM (e.g. via Stellar Friendbot) so each can cover the 1× deposit, cycle contributions, and transaction fees.
   - Confirm Freighter is enabled for the Chrome profile and site origin.
3. **Start the App**
   ```sh
   npm run dev --prefix app
   ```
   Open `http://localhost:3000/` (or the fallback port printed by Vite if `3000` is in use).

---

## 2. Test 1 — Wallet Connection & Network Detection

1. Click **Connect wallet** in the top bar.
2. Approve the connection in the Freighter popup.
3. **Expected:**
   - Top bar and sidebar display your shortened public key (`G...`).
   - Toast confirms `Freighter connected on Stellar Testnet.`
4. *(Optional negative check)* Switch Freighter to Mainnet or Futurenet and reconnect/attempt an action.
   - **Expected:** The app warns you to switch Freighter to **Stellar Testnet** before signing. Switch back to **Stellar Testnet** before continuing.

---

## 3. Test 2 — Create Group & Fixed Payout Order (`Wallet 1` / Organiser)

1. With `Wallet 1` connected, click **Create group**.
2. Fill in the form:
   - **Group name:** e.g. `PayWise Test Circle`
   - **Contribution (XLM):** e.g. `10`
   - **Cycle length:** `1 day (fast test)` or `7 days`
   - **Grace period:** e.g. `2 days`
   - **Member Stellar addresses:** Paste all 4 `G...` public keys (`Wallet 1`–`Wallet 4`).
3. Inspect the **Fixed Payout Order** preview:
   - Use the **Up / Down** buttons to adjust which member gets paid in Cycle 1, Cycle 2, Cycle 3, and Cycle 4.
   - Confirm the order is what you want before signing.
4. Click **Create group & sign** and approve the transaction in Freighter.
5. **Expected:**
   - Status progresses through `Simulating` → `Waiting for Freighter signature` → `Submitting` → `Confirming`.
   - Success banner shows the new **Group #ID**, invite code (`PW-<id>`), and a **View tx** link to Stellar Expert.
6. Click **Copy invite link** (`?group=<id>&invite=PW-<id>`).
7. Record the Group ID and `create_group` transaction hash in the table at the bottom.

---

## 4. Test 3 — Invite Link & On-Chain Join (`Wallet 1` through `Wallet 4`)

Repeat the following steps for **each** of the 4 wallets (`Wallet 1`, `Wallet 2`, `Wallet 3`, `Wallet 4`):

1. Switch to the target account in Freighter, then reconnect/refresh if needed so the header shows the active wallet.
2. Open the copied invite URL (`?group=<id>&invite=PW-<id>`), or click **Join with code** and paste `PW-<id>`.
3. Verify the **Join preview card** displays:
   - Correct group name, contribution (`10.00 XLM`), and **Deposit to lock** (`10.00 XLM`).
   - Current joined count (`0 / 4`, `1 / 4`, etc.).
4. Click **Join & lock 10.00 XLM** and approve in Freighter.
5. **Expected:**
   - Pending states appear, followed by `Joined Group #<id> on-chain!` with a Stellar Expert tx link.
   - After the **4th** wallet joins:
     - `Members joined` reads `4 / 4`.
     - The cycle deadline & grace-period banner appears (`Cycle 1 due in ... · 2d grace period`).
     - The **Contribute 10.00 XLM** button becomes active for members.
6. Record each `join_group` transaction hash below.

---

## 5. Test 4 — On-Chain Contributions & Automatic Payout (`Wallet 1`–`Wallet 4`)

1. For **Wallet 1**, **Wallet 2**, and **Wallet 3** in turn:
   - Connect the wallet on the **Overview** page for Group `#<id>`.
   - Click **Contribute 10.00 XLM**.
   - In the inline confirmation banner, click **Confirm & sign** and approve in Freighter.
   - **Expected:**
     - Pending states progress cleanly to `Contribution confirmed on Stellar Testnet!` with a Stellar Expert tx link.
     - Pool increases by `10.00 XLM` each time (`10.00` → `20.00` → `30.00 XLM`).
     - Member row updates to **Paid**.
2. For **Wallet 4** (final contribution of Cycle 1):
   - Click **Contribute 10.00 XLM** → **Confirm & sign** → approve in Freighter.
   - **Expected:**
     - The contract automatically transfers the `40.00 XLM` pool to the Cycle 1 recipient from the fixed payout order.
     - Dashboard updates to **Cycle 2**, pool resets to `0.00 XLM`, and `paidThisCycle` resets to `0 / 4`.
3. Record all 4 transaction hashes below.

---

## 6. Test 5 — Live History, Reputation & Grace Period Check

1. Open the **Activity** tab (and check **Recent activity** on Overview):
   - Confirm `Group created`, `Member joined`, `Contribution`, and `Payout` events load from Soroban RPC with valid Stellar Expert links.
2. Check the **Contribution status** member list:
   - Confirm each member displays their `Rep` pill (score updated for on-time contributions).
3. Open the **Reputation** tab with one of the member wallets connected:
   - Confirm `On-time contributions`, `Late contributions`, `Defaults`, and `Reputation score` match the contract state.

---

## 7. Recorded Testnet Transaction Hashes

| Step | Wallet / Actor | Transaction Hash | Stellar Expert Verified? |
| --- | --- | --- | --- |
| Create group | Wallet 1 (Organiser) | | [ ] |
| Join group | Wallet 1 | | [ ] |
| Join group | Wallet 2 | | [ ] |
| Join group | Wallet 3 | | [ ] |
| Join group | Wallet 4 | | [ ] |
| Contribute (Cycle 1) | Wallet 1 | | [ ] |
| Contribute (Cycle 1) | Wallet 2 | | [ ] |
| Contribute (Cycle 1) | Wallet 3 | | [ ] |
| Contribute + Auto Payout (Cycle 1) | Wallet 4 | | [ ] |

Once all steps pass, check off the remaining browser verification items in [task.md](task.md) and update [README.md](README.md) with the new transaction IDs.
