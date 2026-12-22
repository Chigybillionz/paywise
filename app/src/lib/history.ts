import { nativeToScVal, rpc, scValToNative } from '@stellar/stellar-sdk';
import { rpcUrl } from './stellar';

export type HistoryKind =
  | 'Payout'
  | 'Contribution'
  | 'Member joined'
  | 'Group created'
  | 'Late payment'
  | 'Default'
  | 'Group cancelled';

export type HistoryEntry = {
  kind: HistoryKind;
  member: string;
  amount?: string;
  note: string;
  hash: string;
};

const contractId = import.meta.env.VITE_CONTRACT_ID as string | undefined;
const server = new rpc.Server(rpcUrl);
const historyKinds: HistoryKind[] = [
  'Payout', 'Contribution', 'Member joined', 'Group created', 'Late payment', 'Default', 'Group cancelled',
];

const shortAddr = (value: string) => (value ? `${value.slice(0, 6)}…${value.slice(-4)}` : 'Member');
const formatXlm = (stroops: unknown) => `${(Number(stroops ?? 0) / 10_000_000).toFixed(2)} XLM`;

function labelForAddress(address: string, members: string[]): string {
  const idx = members.indexOf(address);
  return idx >= 0 ? `Member ${idx + 1} (${shortAddr(address)})` : shortAddr(address);
}

function historyCacheKey(groupId: number): string {
  return `paywise:history:${contractId}:${groupId}`;
}

function readSavedHistory(groupId: number): HistoryEntry[] {
  if (typeof window === 'undefined' || !contractId) return [];
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(historyCacheKey(groupId)) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is HistoryEntry => Boolean(
      item && typeof item === 'object' &&
      historyKinds.includes((item as HistoryEntry).kind) &&
      typeof (item as HistoryEntry).member === 'string' &&
      typeof (item as HistoryEntry).note === 'string' &&
      typeof (item as HistoryEntry).hash === 'string' &&
      ((item as HistoryEntry).amount === undefined || typeof (item as HistoryEntry).amount === 'string'),
    ));
  } catch {
    return [];
  }
}

function saveHistory(groupId: number, entries: HistoryEntry[]): void {
  if (typeof window === 'undefined' || !contractId) return;
  try {
    window.localStorage.setItem(historyCacheKey(groupId), JSON.stringify(entries));
  } catch {
    // The on-chain records remain available even when browser storage is disabled or full.
  }
}

function mergeHistory(...groups: HistoryEntry[][]): HistoryEntry[] {
  const seen = new Set<string>();
  const merged: HistoryEntry[] = [];
  for (const entries of groups) {
    for (const entry of entries) {
      const key = `${entry.kind}:${entry.hash}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(entry);
    }
  }
  return merged;
}

// Confirmed testnet transactions for group 0, collected from the completed first cycle.
export const testnetHistory: HistoryEntry[] = [
  { kind:'Payout', member:'Member 1', amount:'40 XLM', note:'Automatic payout · Cycle 1', hash:'b2ac4fa7705f48bde5e27401184e1a67212deb503caf9351c54bf6e9e967c4d7' },
  { kind:'Contribution', member:'Member 4', amount:'10 XLM', note:'Cycle 1 · triggered payout', hash:'b2ac4fa7705f48bde5e27401184e1a67212deb503caf9351c54bf6e9e967c4d7' },
  { kind:'Contribution', member:'Member 3', amount:'10 XLM', note:'Cycle 1', hash:'e5f4c2dde7f1f0bdaa4ace273ceea7287bb8b1b625fc322d41b97910f3f999bf' },
  { kind:'Contribution', member:'Member 2', amount:'10 XLM', note:'Cycle 1', hash:'ebe09477e98f36d5d2fd763b65060d4569785d3778d5205923389ac24e08bacd' },
  { kind:'Contribution', member:'Member 1', amount:'10 XLM', note:'Cycle 1', hash:'c4339d15931721b5efbdfe01509afe37fe5e12454fe771063c8c740a3439bcdb' },
  { kind:'Member joined', member:'Member 4', note:'Group setup', hash:'9f4d11939cd35cbc866e0005a4046600f80b9d55fd1b332b4f5794cbbf929e2d' },
  { kind:'Member joined', member:'Member 3', note:'Group setup', hash:'83499fd46b50d84b02737d9173c630d9d7956f1576c35366fadcc8e3ef961cf4' },
  { kind:'Member joined', member:'Member 2', note:'Group setup', hash:'dcc35859dabb4a0fc0ebe1ece3b97db8d160afd640496619f3248382c4a3b3fc' },
  { kind:'Member joined', member:'Member 1', note:'Group setup', hash:'e7e588641e6cd339b231c183a36f4f6840caf38fd0609a821898d844b0994192' },
  { kind:'Group created', member:'Organiser', note:'PayWise test cycle 1 · 4 members', hash:'1d234c4281930760e16acc4a16a5815cabcc29b52a9dfcb5df7ff745d71bbc8f' },
];

export async function loadGroupHistory(groupId: number, members: string[]): Promise<{
  entries: HistoryEntry[];
  source: 'live-rpc' | 'saved-cache' | 'archived-cycle-1';
}> {
  if (!contractId) {
    return { entries: groupId === 0 ? testnetHistory : [], source: 'archived-cycle-1' };
  }

  const saved = readSavedHistory(groupId);
  try {
    const latest = await server.getLatestLedger();
    // Soroban public RPC retains recent ledgers (~17,280 ledgers ≈ 24h); query from ~16,000 ledgers back.
    const startLedger = Math.max(1, latest.sequence - 16_000);
    const groupTopic = nativeToScVal(BigInt(groupId), { type: 'u64' }).toXDR('base64');

    const response = await server.getEvents({
      startLedger,
      filters: [
        {
          type: 'contract',
          contractIds: [contractId],
          topics: [['*', groupTopic]],
        },
      ],
      limit: 100,
    });

    const parsed: HistoryEntry[] = [];
    for (const ev of [...response.events].reverse()) {
      if (!ev.inSuccessfulContractCall || ev.topic.length === 0) continue;
      const name = String(scValToNative(ev.topic[0]) ?? '');
      const val = scValToNative(ev.value);
      const time = ev.ledgerClosedAt
        ? new Date(ev.ledgerClosedAt).toLocaleString(undefined, {
          year: 'numeric', month: 'short', day: 'numeric',
          hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
        })
        : 'On-chain time unavailable';

      if (name === 'payout' && Array.isArray(val)) {
        parsed.push({
          kind: 'Payout',
          member: labelForAddress(String(val[0]), members),
          amount: formatXlm(val[1]),
          note: `Automatic payout · ${time}`,
          hash: ev.txHash,
        });
      } else if (name === 'contrib' && Array.isArray(val)) {
        parsed.push({
          kind: 'Contribution',
          member: labelForAddress(String(val[0]), members),
          amount: formatXlm(val[1]),
          note: `On-chain contribution · ${time}`,
          hash: ev.txHash,
        });
      } else if (name === 'joined') {
        parsed.push({
          kind: 'Member joined',
          member: labelForAddress(String(val), members),
          note: `Joined group · ${time}`,
          hash: ev.txHash,
        });
      } else if (name === 'group_new') {
        parsed.push({
          kind: 'Group created',
          member: labelForAddress(String(val), members),
          note: `Group #${groupId} created · ${time}`,
          hash: ev.txHash,
        });
      } else if (name === 'late') {
        parsed.push({
          kind: 'Late payment',
          member: labelForAddress(String(val), members),
          note: `Paid during grace period · ${time}`,
          hash: ev.txHash,
        });
      } else if (name === 'default') {
        parsed.push({
          kind: 'Default',
          member: labelForAddress(String(val), members),
          note: `Missed cycle deadline · ${time}`,
          hash: ev.txHash,
        });
      } else if (name === 'cancelled') {
        parsed.push({
          kind: 'Group cancelled',
          member: 'Group',
          note: `Deposits & cycle funds returned · ${time}`,
          hash: ev.txHash,
        });
      }
    }

    if (parsed.length > 0) {
      const entries = mergeHistory(parsed, saved);
      saveHistory(groupId, entries);
      return { entries, source: 'live-rpc' };
    }
  } catch {
    // Use the saved browser history or archived Cycle 1 records if RPC events are unavailable.
  }

  if (saved.length > 0) return { entries: saved, source: 'saved-cache' };

  return {
    entries: groupId === 0 ? testnetHistory : [],
    source: 'archived-cycle-1',
  };
}
