import {
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { rpcUrl } from './stellar';
import { signWithFreighter } from './wallet';

const contractId = import.meta.env.VITE_CONTRACT_ID as string | undefined;
const sourceAccount = import.meta.env.VITE_READ_ACCOUNT as string | undefined;
const configuredAssetId = import.meta.env.VITE_ASSET_ID as string | undefined;
const server = new rpc.Server(rpcUrl);
const MAX_GROUP_CREATION_FEE_STROOPS = 1_000_000n; // 0.1 XLM

export type TxPhase = 'simulating' | 'signing' | 'submitting' | 'confirming';

export type ChainGroup = {
  id: number;
  name: string;
  organiser: string;
  asset?: string;
  contribution: number;
  cycleSeconds: number;
  graceSeconds?: number;
  members: string[];
  joined: string[];
  paidThisCycle: string[];
  payoutOrder: string[];
  deposits?: string[];
  currentCycle: number;
  cycleStartedAt: number;
  pool: number;
  active: boolean;
  cancelled?: boolean;
};

export type ChainReputation = { score: number; onTime: number; late: number; defaults: number };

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

function getNativeAssetContractId(): string {
  if (configuredAssetId) return configuredAssetId;
  return Asset.native().contractId(Networks.TESTNET);
}

function friendlyError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('already joined')) return 'This wallet has already joined the group.';
  if (lower.includes('not eligible')) return 'This wallet address is not in the group member list.';
  if (lower.includes('already contributed')) return 'This wallet has already contributed for the current cycle.';
  if (lower.includes('waiting for all members')) return 'Contributions open once all members have joined.';
  if (lower.includes('group inactive')) return 'This group is no longer active.';
  if (lower.includes('unknown group')) return 'Group not found on this contract.';
  if (lower.includes('balance is not sufficient') || lower.includes('resulting balance is not sufficient')) {
    return 'Insufficient testnet XLM balance for this transaction.';
  }
  return message;
}

async function submitContractCall(
  signerAddress: string,
  method: string,
  args: xdr.ScVal[],
  onStatus?: (phase: TxPhase) => void,
): Promise<{ hash: string; returnValue: unknown }> {
  if (!contractId) throw new Error('Set VITE_CONTRACT_ID in app/.env before submitting transactions.');
  if (!signerAddress) throw new Error('Connect your Freighter wallet first.');

  onStatus?.('simulating');
  const account = await server.getAccount(signerAddress);
  const invocation = new Contract(contractId).call(method, ...args);
  const transaction = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(invocation)
    .setTimeout(60)
    .build();

  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) {
    throw new Error(friendlyError(simulation.error));
  }

  const estimatedFee = BigInt(simulation.minResourceFee) + BigInt(BASE_FEE);
  if (method === 'create_group' && estimatedFee > MAX_GROUP_CREATION_FEE_STROOPS) {
    const feeXlm = (Number(estimatedFee) / 10_000_000).toFixed(4);
    throw new Error(`Estimated group creation fee is ${feeXlm} XLM, above PayWise's 0.1 XLM safety limit. No transaction was sent.`);
  }

  const assembled = rpc.assembleTransaction(transaction, simulation).build();
  onStatus?.('signing');
  const signedXdr = await signWithFreighter(assembled.toXDR(), signerAddress);

  onStatus?.('submitting');
  const signedTx = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);
  const sendResponse = await server.sendTransaction(signedTx);
  if (sendResponse.status === 'ERROR') {
    throw new Error('The Stellar RPC rejected the transaction.');
  }

  onStatus?.('confirming');
  const hash = sendResponse.hash;
  for (let attempt = 0; attempt < 24; attempt++) {
    const txResponse = await server.getTransaction(hash);
    if (txResponse.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        hash,
        returnValue: txResponse.returnValue ? scValToNative(txResponse.returnValue) : undefined,
      };
    }
    if (txResponse.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction ${hash.slice(0, 8)}… failed on Stellar Testnet.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error(`Timed out waiting for confirmation of ${hash.slice(0, 8)}….`);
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
    id: number('id'),
    name: text('name'),
    organiser: text('organiser'),
    asset: raw.asset ? String(raw.asset) : undefined,
    contribution: number('contribution'),
    cycleSeconds: number('cycle_seconds'),
    graceSeconds: raw.grace_seconds !== undefined ? number('grace_seconds') : undefined,
    members: strings('members'),
    joined: strings('joined'),
    paidThisCycle: strings('paid_this_cycle'),
    payoutOrder: strings('payout_order'),
    deposits: raw.deposits ? strings('deposits') : undefined,
    currentCycle: number('current_cycle'),
    cycleStartedAt: number('cycle_started_at'),
    pool: number('pool'),
    active: Boolean(raw.active),
    cancelled: raw.cancelled !== undefined ? Boolean(raw.cancelled) : undefined,
  };
}

export async function readTestnetReputation(member:string):Promise<ChainReputation> {
  if (!contractId || !sourceAccount) throw new Error('Set VITE_CONTRACT_ID and VITE_READ_ACCOUNT in app/.env.');
  const account = await server.getAccount(sourceAccount);
  const invocation = new Contract(contractId).call('get_reputation', nativeToScVal(member, { type: 'address' }));
  const transaction = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(invocation).setTimeout(30).build();
  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) throw new Error(simulation.error);
  if (!simulation.result) throw new Error('The testnet RPC returned no reputation data.');
  const raw = asRecord(clean(scValToNative(simulation.result.retval)));
  return {
    score: Number(raw.score ?? 0),
    onTime: Number(raw.on_time ?? 0),
    late: Number(raw.late ?? 0),
    defaults: Number(raw.defaults ?? 0),
  };
}

export async function readTestnetOwed(groupId: number, member: string): Promise<number> {
  if (!contractId || !sourceAccount) throw new Error('Set VITE_CONTRACT_ID and VITE_READ_ACCOUNT in app/.env.');
  const account = await server.getAccount(sourceAccount);
  const invocation = new Contract(contractId).call(
    'get_owed',
    nativeToScVal(groupId, { type: 'u64' }),
    nativeToScVal(member, { type: 'address' }),
  );
  const transaction = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(invocation).setTimeout(30).build();
  const simulation = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulation)) throw new Error(simulation.error);
  if (!simulation.result) throw new Error('The testnet RPC returned no owed balance.');
  return Number(scValToNative(simulation.result.retval) ?? 0);
}

export async function createGroupOnChain(params: {
  organiser: string;
  name: string;
  contributionXlm: number;
  cycleDays: number;
  graceDays: number;
  members: string[];
  payoutOrder: string[];
  onStatus?: (phase: TxPhase) => void;
}): Promise<{ hash: string; groupId: number }> {
  const stroops = BigInt(Math.round(params.contributionXlm * 10_000_000));
  const cycleSeconds = BigInt(params.cycleDays * 86_400);
  const graceSeconds = BigInt(params.graceDays * 86_400);
  const assetId = getNativeAssetContractId();
  const memberVec = xdr.ScVal.scvVec(params.members.map((m) => new Address(m).toScVal()));
  const payoutVec = xdr.ScVal.scvVec(params.payoutOrder.map((m) => new Address(m).toScVal()));

  const { hash, returnValue } = await submitContractCall(
    params.organiser,
    'create_group',
    [
      new Address(params.organiser).toScVal(),
      nativeToScVal(params.name.trim(), { type: 'string' }),
      new Address(assetId).toScVal(),
      nativeToScVal(stroops, { type: 'i128' }),
      nativeToScVal(cycleSeconds, { type: 'u64' }),
      nativeToScVal(graceSeconds, { type: 'u64' }),
      memberVec,
      payoutVec,
    ],
    params.onStatus,
  );

  return { hash, groupId: Number(returnValue ?? 0) };
}

export async function joinGroupOnChain(params: {
  member: string;
  groupId: number;
  onStatus?: (phase: TxPhase) => void;
}): Promise<{ hash: string }> {
  const { hash } = await submitContractCall(
    params.member,
    'join_group',
    [
      new Address(params.member).toScVal(),
      nativeToScVal(BigInt(params.groupId), { type: 'u64' }),
    ],
    params.onStatus,
  );
  return { hash };
}

export async function contributeOnChain(params: {
  member: string;
  groupId: number;
  onStatus?: (phase: TxPhase) => void;
}): Promise<{ hash: string }> {
  const { hash } = await submitContractCall(
    params.member,
    'contribute',
    [
      new Address(params.member).toScVal(),
      nativeToScVal(BigInt(params.groupId), { type: 'u64' }),
    ],
    params.onStatus,
  );
  return { hash };
}

export async function settleOverdueOnChain(params: {
  signer: string;
  groupId: number;
  onStatus?: (phase: TxPhase) => void;
}): Promise<{ hash: string }> {
  const { hash } = await submitContractCall(
    params.signer,
    'settle_overdue',
    [nativeToScVal(BigInt(params.groupId), { type: 'u64' })],
    params.onStatus,
  );
  return { hash };
}

export async function claimOwedOnChain(params: {
  member: string;
  groupId: number;
  onStatus?: (phase: TxPhase) => void;
}): Promise<{ hash: string }> {
  const { hash } = await submitContractCall(
    params.member,
    'claim',
    [
      new Address(params.member).toScVal(),
      nativeToScVal(BigInt(params.groupId), { type: 'u64' }),
    ],
    params.onStatus,
  );
  return { hash };
}

export async function cancelUnstartedOnChain(params: {
  caller: string;
  groupId: number;
  onStatus?: (phase: TxPhase) => void;
}): Promise<{ hash: string }> {
  const { hash } = await submitContractCall(
    params.caller,
    'cancel_unstarted',
    [
      new Address(params.caller).toScVal(),
      nativeToScVal(BigInt(params.groupId), { type: 'u64' }),
    ],
    params.onStatus,
  );
  return { hash };
}
