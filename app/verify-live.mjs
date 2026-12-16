import {
  BASE_FEE,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  rpc,
} from '@stellar/stellar-sdk';

const [contractId, sourceAccount] = process.argv.slice(2);
if (!contractId || !sourceAccount) throw new Error('Usage: node verify-live.mjs <contract-id> <funded-testnet-public-key>');
const server = new rpc.Server('https://soroban-testnet.stellar.org');
const account = await server.getAccount(sourceAccount);
const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
  .addOperation(new Contract(contractId).call('get_group', nativeToScVal(0, { type: 'u64' })))
  .setTimeout(30)
  .build();
const result = await server.simulateTransaction(tx);
if (rpc.Api.isSimulationError(result)) throw new Error(result.error);
console.log(JSON.stringify(scValToNative(result.result.retval), (_, value) => typeof value === 'bigint' ? value.toString() : value, 2));
