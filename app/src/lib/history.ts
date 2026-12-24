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

export async function loadGroupHistory(groupId: number, members: string[]): Promise<{
  entries: HistoryEntry[];
  source: 'live-rpc' | 'saved-cache' | 'empty';
}> {
  if (!contractId) {
    return { entries: [], source: 'empty' };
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
    // Use saved event hashes if the RPC is temporarily unavailable.
  }

  if (saved.length > 0) return { entries: saved, source: 'saved-cache' };

  return { entries: [], source: 'empty' };
}
