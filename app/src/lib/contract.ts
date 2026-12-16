import {
  BASE_FEE,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  rpc,
} from '@stellar/stellar-sdk';
import { rpcUrl } from './stellar';

const contractId = import.meta.env.VITE_CONTRACT_ID as string | undefined;
const sourceAccount = import.meta.env.VITE_READ_ACCOUNT as string | undefined;
const server = new rpc.Server(rpcUrl);

export type ChainGroup = {
  id: number;
  name: string;
  contribution: number;
  cycleDays: number;
  members: string[];
  joined: string[];
  payoutOrder: string[];
  currentCycle: number;
  pool: number;
  active: boolean;
};

function clean(value: unknown): unknown {
  if (value instanceof Map) {
    return Object.fromEntries([...value.entries()].map(([key, item]) => [String(key), clean(item)]));
  }
  if (Array.isArray(value)) return value.map(clean);
  if (typeof value === 'bigint') return Number(value);
  return value;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value instanceof Map) return Object.fromEntries([...value.entries()].map(([k,v])=>[String(k),v]));
  if (value && typeof value === 'object') return value as Record<string, unknown>;
  throw new Error('The contract returned an unexpected group value.');
}

export async function readTestnetGroup(groupId = 0): Promise<ChainGroup> {
  if (!contractId || !sourceAccount) throw new Error('Set VITE_CONTRACT_ID and VITE_READ_ACCOUNT in app/.env.');
  const account = await server.getAccount(sourceAccount);
  const invocation = new Contract(contractId).call('get_group', nativeToScVal(groupId, { type: 'u64' }));
  const transaction = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(invocation).setTimeout(30).build();
  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) throw new Error(simulation.error);
  if (!simulation.result) throw new Error('The testnet RPC returned no group data.');
  const raw = asRecord(clean(scValToNative(simulation.result.retval)));
  const text = (key:string) => String(raw[key] ?? '');
  const number = (key:string) => Number(raw[key] ?? 0);
  const strings = (key:string) => Array.isArray(raw[key]) ? (raw[key] as unknown[]).map(String) : [];
  return {
    id: number('id'), name: text('name'), contribution: number('contribution'), cycleDays: number('cycle_days'),
    members: strings('members'), joined: strings('joined'), payoutOrder: strings('payout_order'),
    currentCycle: number('current_cycle'), pool: number('pool'), active: Boolean(raw.active),
  };
}
