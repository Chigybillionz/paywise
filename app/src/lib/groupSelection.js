export function selectInitialGroup(invitedGroupId, knownGroupIds) {
  const activeGroupId = invitedGroupId ?? knownGroupIds[0] ?? null;
  return {
    activeGroupId,
    hasActiveGroup: activeGroupId !== null,
  };
}
