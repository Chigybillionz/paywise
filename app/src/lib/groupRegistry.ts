const contractId = import.meta.env.VITE_CONTRACT_ID as string | undefined;
const MAX_INITIAL_BACKFILL = 50;

function storageKey(): string {
  return `paywise:groups:${contractId ?? 'unconfigured'}`;
}

function readStoredIds(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey()) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => Number.isSafeInteger(id) && id >= 0);
  } catch {
    return [];
  }
}

function saveIds(ids: Set<number>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(), JSON.stringify([...ids].sort((a, b) => b - a)));
  } catch {
    // The contract remains the source of truth if browser storage is unavailable.
  }
}

export function loadKnownGroupIds(currentGroupId: number | null): number[] {
  const ids = new Set(readStoredIds());
  if (currentGroupId !== null && Number.isSafeInteger(currentGroupId) && currentGroupId >= 0) {
    ids.add(currentGroupId);
  }

  if (ids.size === 0) return [];

  const highestKnown = Math.max(0, ...ids);
  if (highestKnown <= MAX_INITIAL_BACKFILL) {
    for (let id = 0; id <= highestKnown; id += 1) ids.add(id);
  }

  saveIds(ids);
  return [...ids].sort((a, b) => b - a);
}

export function rememberGroupIds(...groupIds: number[]): number[] {
  const ids = new Set(readStoredIds());
  for (const id of groupIds) {
    if (Number.isSafeInteger(id) && id >= 0) ids.add(id);
  }
  saveIds(ids);
  return [...ids].sort((a, b) => b - a);
}
