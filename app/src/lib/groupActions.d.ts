import type { ChainGroup } from './contract';

export function canSettleOverdue(group: ChainGroup, wallet: string | null, isTestnet: boolean, nowSec: number): boolean;
export function canClaimOwed(wallet: string | null, isTestnet: boolean, owed: number | null): boolean;
export function canCancelUnstarted(group: ChainGroup, wallet: string | null, isTestnet: boolean): boolean;
