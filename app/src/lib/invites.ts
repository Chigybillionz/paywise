import type { TxPhase } from './contract';

export function parseInviteCode(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const url = new URL(trimmed);
      const fromParam = url.searchParams.get('group') ?? url.searchParams.get('invite');
      if (fromParam) return parseInviteCode(fromParam);
    } catch {
      return null;
    }
  }

  const normalized = trimmed.toUpperCase().replace(/^PW-/, '');
  if (/^\d+$/.test(normalized)) {
    const id = Number(normalized);
    return Number.isSafeInteger(id) && id >= 0 ? id : null;
  }
  return null;
}

export function buildInviteUrl(groupId: number): string {
  if (typeof window === 'undefined') return `?group=${groupId}&invite=PW-${groupId}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('group', String(groupId));
  url.searchParams.set('invite', `PW-${groupId}`);
  return url.toString();
}

export function getInitialGroupFromUrl(): { groupId: number | null; inviteCode: string | null } {
  if (typeof window === 'undefined') return { groupId: null, inviteCode: null };
  const params = new URLSearchParams(window.location.search);
  const invite = params.get('invite');
  const groupParam = params.get('group');
  const parsed = parseInviteCode(groupParam ?? invite ?? '');
  return {
    groupId: parsed,
    inviteCode: invite,
  };
}

export function txPhaseLabel(phase: TxPhase): string {
  switch (phase) {
    case 'simulating':
      return 'Simulating transaction on Stellar Testnet…';
    case 'signing':
      return 'Waiting for Freighter signature…';
    case 'submitting':
      return 'Submitting signed transaction…';
    case 'confirming':
      return 'Confirming on Stellar Testnet…';
  }
}
