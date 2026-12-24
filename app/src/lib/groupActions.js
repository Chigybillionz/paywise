export function canSettleOverdue(group, wallet, isTestnet, nowSec) {
  return Boolean(
    wallet
    && isTestnet
    && group.active
    && group.cycleStartedAt > 0
    && nowSec > group.cycleStartedAt + group.cycleSeconds + (group.graceSeconds ?? 0),
  );
}

export function canClaimOwed(wallet, isTestnet, owed) {
  return Boolean(wallet && isTestnet && owed !== null && owed > 0);
}

export function canCancelUnstarted(group, wallet, isTestnet) {
  return Boolean(
    wallet
    && isTestnet
    && group.active
    && group.cycleStartedAt === 0
    && (wallet === group.organiser || group.joined.includes(wallet)),
  );
}
