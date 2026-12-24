import { useCallback, useEffect, useState } from 'react';
import { CircleCheck, Clock3, ExternalLink, ShieldAlert, Wallet, X } from 'lucide-react';
import {
  cancelUnstartedOnChain,
  claimOwedOnChain,
  readTestnetOwed,
  settleOverdueOnChain,
  type ChainGroup,
  type TxPhase,
} from './lib/contract';
import { explorer } from './lib/stellar';
import { txPhaseLabel } from './lib/invites';

type Action = 'settle' | 'claim' | 'cancel';

type Props = {
  group: ChainGroup;
  wallet: string | null;
  isTestnet: boolean;
  nowSec: number;
  onRefresh: () => Promise<void>;
  onNotify: (message: string) => void;
};

function xlm(stroops: number): string {
  return `${(stroops / 10_000_000).toFixed(2)} XLM`;
}

export function GroupActionControls({ group, wallet, isTestnet, nowSec, onRefresh, onNotify }: Props) {
  const [owed, setOwed] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<Action | null>(null);
  const [phase, setPhase] = useState<TxPhase | null>(null);
  const [error, setError] = useState('');
  const [hash, setHash] = useState('');

  const refreshOwed = useCallback(async () => {
    if (!wallet) {
      setOwed(null);
      return;
    }
    try {
      setOwed(await readTestnetOwed(group.id, wallet));
    } catch {
      setOwed(null);
    }
  }, [group.id, wallet]);

  useEffect(() => {
    let active = true;
    setOwed(null);
    if (wallet) {
      readTestnetOwed(group.id, wallet)
        .then((amount) => { if (active) setOwed(amount); })
        .catch(() => { if (active) setOwed(null); });
    }
    return () => { active = false; };
  }, [group.id, wallet]);

  const isOverdue = group.active
    && group.cycleStartedAt > 0
    && nowSec > group.cycleStartedAt + group.cycleSeconds + (group.graceSeconds ?? 0);
  const canSettle = Boolean(wallet && isTestnet && isOverdue);
  const canClaim = Boolean(wallet && isTestnet && owed !== null && owed > 0);
  const canCancel = Boolean(
    wallet
    && isTestnet
    && group.active
    && group.cycleStartedAt === 0
    && (wallet === group.organiser || group.joined.includes(wallet)),
  );

  const runAction = async () => {
    if (!wallet || !confirming || !isTestnet) return;
    const action = confirming;
    setError('');
    setHash('');
    try {
      let result: { hash: string };
      if (action === 'settle') {
        result = await settleOverdueOnChain({ signer: wallet, groupId: group.id, onStatus: setPhase });
      } else if (action === 'claim') {
        result = await claimOwedOnChain({ member: wallet, groupId: group.id, onStatus: setPhase });
      } else {
        result = await cancelUnstartedOnChain({ caller: wallet, groupId: group.id, onStatus: setPhase });
      }
      setPhase(null);
      setConfirming(null);
      setHash(result.hash);
      await onRefresh();
      await refreshOwed();
      onNotify(action === 'settle'
        ? `Overdue cycle settled on Stellar Testnet.`
        : action === 'claim'
          ? `Held payout claimed on Stellar Testnet.`
          : `Unstarted group cancelled on Stellar Testnet.`);
    } catch (caught) {
      setPhase(null);
      setError(caught instanceof Error ? caught.message : 'Group action failed.');
    }
  };

  if (!canSettle && !canClaim && !canCancel && !phase && !error && !hash) return null;

  return (
    <section className="group-action-controls" aria-label="Group actions">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {canSettle && <button className="button button-light" disabled={Boolean(phase)} onClick={() => { setConfirming('settle'); setError(''); }}>
          <Clock3 size={16} />Settle overdue cycle
        </button>}
        {canClaim && <button className="button button-light" disabled={Boolean(phase)} onClick={() => { setConfirming('claim'); setError(''); }}>
          <Wallet size={16} />Claim {xlm(owed ?? 0)}
        </button>}
        {canCancel && <button className="button button-light" disabled={Boolean(phase)} onClick={() => { setConfirming('cancel'); setError(''); }}>
          <X size={16} />Cancel unstarted group
        </button>}
      </div>

      {confirming && !phase && (
        <div className="tx-banner tx-banner-pending" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{confirming === 'settle'
            ? `Settle Group #${group.id}'s overdue cycle?`
            : confirming === 'claim'
              ? `Claim ${xlm(owed ?? 0)} held for this wallet?`
              : `Cancel Group #${group.id} and return joined members' deposits?`}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="button button-light" onClick={() => setConfirming(null)}>Back</button>
            <button className="button button-primary" onClick={() => void runAction()}>Confirm &amp; sign</button>
          </div>
        </div>
      )}

      {phase && <div className="tx-banner tx-banner-pending"><span className="spinner" /><span>{txPhaseLabel(phase)}</span></div>}
      {error && <div className="tx-banner tx-banner-error"><ShieldAlert size={17} /><span>{error}</span></div>}
      {hash && <div className="tx-banner tx-banner-success"><CircleCheck size={17} /><span>
        Group action confirmed on Stellar Testnet.{' '}
        <a href={explorer(hash)} target="_blank" rel="noreferrer">View tx <ExternalLink size={12} /></a>
      </span></div>}
    </section>
  );
}
