export function selectInitialGroup(
  invitedGroupId: number | null,
  knownGroupIds: number[],
): { activeGroupId: number | null; hasActiveGroup: boolean };
