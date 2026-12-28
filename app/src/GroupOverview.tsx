import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleCheck,
  Clock3,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Link2,
  Plus,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users,
  UserRoundX,
  Wallet,
  X,
} from 'lucide-react';
import {
  contributeOnChain,
  type ChainGroup,
  type ChainReputation,
  type TxPhase,
} from './lib/contract';
import { explorer } from './lib/stellar';
import { txPhaseLabel } from './lib/invites';
import { GroupActionControls } from './GroupActionControls';
import type { HistoryEntry } from './lib/history';

type Props = {
  group: ChainGroup | null;
  activeGroupId: number;
  hasActiveGroup: boolean;
  groupError: string;
  wallet: string;
  isTestnet: boolean;
  nowSec: number;
  memberReps: Record<string, ChainReputation>;
  historyEntries: HistoryEntry[];
  historySource: 'live-rpc' | 'saved-cache' | 'empty';
  onConnect: () => void;
  onCreateGroup: () => void;
  onJoinGroup: (groupId?: number) => void;
  onRefreshGroup: (groupId: number) => Promise<void>;
  onNotify: (message: string) => void;
  onCopyInvite: (groupId: number) => Promise<void>;
  onShowLedger: () => void;
};

const xlm = (stroops: number) => `${(stroops / 10_000_000).toFixed(2)} XLM`;
const short = (value: string, start = 6) => value ? `${value.slice(0, start)}…${value.slice(-4)}` : '—';

function formatDuration(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  const days = Math.floor(value / 86_400);
  const hours = Math.floor((value % 86_400) / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function GroupOverview(props: Props) {
  const {
    group,
    activeGroupId,
    hasActiveGroup,
    groupError,
    wallet,
    isTestnet,
    nowSec,
    memberReps,
    historyEntries,
    historySource,
    onConnect,
    onCreateGroup,
    onJoinGroup,
    onRefreshGroup,
    onNotify,
    onCopyInvite,
    onShowLedger,
  } = props;
  const [contribConfirm, setContribConfirm] = useState(false);
  const [contribPhase, setContribPhase] = useState<TxPhase | null>(null);
  const [contribError, setContribError] = useState('');
  const [contribHash, setContribHash] = useState('');
  const [mobileTab, setMobileTab] = useState<'members' | 'rotation'>('members');
  const [showChainDetails, setShowChainDetails] = useState(false);
  const [hideMobileBalance, setHideMobileBalance] = useState(false);
  const [showMobileGuide, setShowMobileGuide] = useState(true);

  const isCurrentGroupMember = Boolean(wallet && group?.members.includes(wallet));
  const canViewCurrentGroup = Boolean(isCurrentGroupMember && group?.joined.includes(wallet));
  const joined = group?.joined ?? [];
  const paid = group?.paidThisCycle ?? [];
  const nextRecipient = group?.payoutOrder[group.currentCycle];
  const cycleDueAt = group && group.cycleStartedAt > 0 ? group.cycleStartedAt + group.cycleSeconds : 0;
  const graceEndAt = cycleDueAt > 0 ? cycleDueAt + (group?.graceSeconds ?? 0) : 0;
  const isPastDue = Boolean(group?.active && cycleDueAt > 0 && nowSec > cycleDueAt);
  const isPastGrace = Boolean(group?.active && graceEndAt > 0 && nowSec > graceEndAt);
  const groupExplorer = import.meta.env.VITE_CONTRACT_ID
    ? `https://stellar.expert/explorer/testnet/contract/${import.meta.env.VITE_CONTRACT_ID}`
    : undefined;

  const submitContribution = async () => {
    if (!group || !wallet) return;
    if (!isTestnet) {
      setContribError('Switch Freighter to Stellar Testnet before contributing.');
      return;
    }
    setContribError('');
    setContribHash('');
    try {
      const result = await contributeOnChain({
        member: wallet,
        groupId: group.id,
        onStatus: setContribPhase,
      });
      setContribPhase(null);
      setContribConfirm(false);
      setContribHash(result.hash);
      await onRefreshGroup(group.id);
      onNotify('Contribution confirmed on Stellar Testnet!');
    } catch (error) {
      setContribPhase(null);
      setContribError(error instanceof Error ? error.message : 'Contribution transaction failed.');
    }
  };

  if (!hasActiveGroup) {
    return (
      <section className="group-access-card first-group-card">
        <div className="empty-icon"><Users size={20} /></div>
        <p className="eyebrow">START HERE</p>
        <h2>No group selected yet</h2>
        <p>Create a savings circle on this contract or open an invite code from another member. PayWise does not keep a global directory of every group.</p>
        <div className="first-group-actions">
          <button className="button button-primary" onClick={onCreateGroup}><Plus size={16} />Create group</button>
          <button className="button button-light" onClick={() => onJoinGroup()}><Link2 size={16} />Join with code</button>
        </div>
      </section>
    );
  }
  if (groupError) {
    return <section className="notice-card error-card"><b>Could not load testnet group #{activeGroupId}</b><p>{groupError}</p><button className="button button-light" onClick={() => void onRefreshGroup(activeGroupId)}>Try again</button></section>;
  }
  if (!group) {
    return <section className="loading-card"><span className="spinner" />Reading group #{activeGroupId} from Stellar Testnet…</section>;
  }

  return (
    <>
      {!canViewCurrentGroup && (
        <>
          <section className="group-access-card">
            <span className="modal-mark"><ShieldAlert size={19} /></span>
            {!wallet ? (
              <>
                <h2>Connect a group member wallet</h2>
                <p>Contribution amounts, member payment status, and group activity are shown only after connecting an address that has joined this group.</p>
                <button className="button button-primary" onClick={onConnect}><Wallet size={16} />Connect Freighter</button>
              </>
            ) : isCurrentGroupMember ? (
              <>
                <h2>Join this group to view its activity</h2>
                <p>This wallet is on the group member list. Join with this wallet to open the contribution and activity details.</p>
                <button className="button button-primary" onClick={() => onJoinGroup(group.id)}><Link2 size={16} />Join Group #{group.id}</button>
              </>
            ) : (
              <>
                <h2>This wallet isn’t a member of Group #{group.id}</h2>
                <p>Use an address listed in the group’s member list to view contribution and activity details.</p>
              </>
            )}
          </section>
          <GroupActionControls group={group} wallet={wallet || null} isTestnet={isTestnet} nowSec={nowSec} onRefresh={() => onRefreshGroup(group.id)} onNotify={onNotify} />
        </>
      )}

      {canViewCurrentGroup && (
        <>
          <div className="mobile-hero">
            <div className="mobile-balance-label">
              <span>Pool balance · Cycle {group.currentCycle + 1}</span>
              <button type="button" className="mobile-eye-btn" onClick={() => setHideMobileBalance((value) => !value)} aria-label="Toggle balance visibility">
                {hideMobileBalance ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <div className="mobile-balance-row">
              <strong>{hideMobileBalance ? '••••••' : xlm(group.pool)}</strong>
              <button type="button" className="mobile-group-pill" onClick={() => void onCopyInvite(group.id)}>PW-{group.id} <Copy size={11} /></button>
            </div>
            <div className="mobile-pill-actions">
              <button type="button" className="mobile-pill-white" onClick={onCreateGroup}><Plus size={16} /> Create group</button>
              <button type="button" className="mobile-pill-dark" onClick={() => onJoinGroup()}><Link2 size={16} /> Join code</button>
            </div>

            <div className="mobile-summary-card">
              <div className="mobile-summary-row">
                <span className="mobile-icon-ring mobile-icon-ring-pine"><Radio size={15} /></span>
                <div className="mobile-summary-main"><b>{group.name || `Group #${group.id}`}</b><small>Group #{group.id} · {joined.length} / {group.members.length} members</small></div>
                <div className="mobile-summary-right"><b>{xlm(group.contribution)}</b><small>Per cycle</small></div>
              </div>
              <div className="mobile-summary-row">
                <span className="mobile-icon-ring"><ArrowUpRight size={15} /></span>
                <div className="mobile-summary-main"><b>Next payout</b><small>{nextRecipient ? short(nextRecipient, 6) : 'Cycle complete'}</small></div>
                <span className={`mobile-status-chip ${isPastGrace || isPastDue ? 'chip-warn' : 'chip-ok'}`}>
                  {isPastGrace ? 'Grace ended' : isPastDue ? 'Grace period' : group.active ? 'Active' : 'Completed'}
                </span>
              </div>
              {group.active && (
                !wallet ? (
                  <button type="button" className="mobile-mint-cta" onClick={onConnect}><Wallet size={16} /> Connect Freighter to pay</button>
                ) : group.members.includes(wallet) && !joined.includes(wallet) ? (
                  <button type="button" className="mobile-mint-cta" onClick={() => onJoinGroup(group.id)}><Link2 size={16} /> Join &amp; lock {xlm(group.contribution)}</button>
                ) : group.members.includes(wallet) && group.cycleStartedAt > 0 && !paid.includes(wallet) ? (
                  <button type="button" className="mobile-mint-cta" onClick={() => { setContribConfirm(true); setContribError(''); setContribHash(''); }}><Plus size={16} /> Contribute {xlm(group.contribution)}</button>
                ) : (
                  <div className="mobile-mint-status">{paid.includes(wallet) ? `Paid for Cycle ${group.currentCycle + 1}` : 'Waiting for all members to join'}</div>
                )
              )}
            </div>

            {showMobileGuide && (
              <div className="mobile-promo-card">
                <button type="button" className="mobile-promo-close" onClick={() => setShowMobileGuide(false)} aria-label="Dismiss"><X size={15} /></button>
                <b>New to Ajo circles?</b>
                <p>Members contribute together each cycle, then take turns receiving the full XLM pool on-chain.</p>
                <button type="button" className="mobile-promo-cta" onClick={() => onNotify('Ajo and Esusu are rotating savings circles. PayWise records group activity on Stellar.')}>How it works</button>
              </div>
            )}
          </div>

          <section className="live-card">
            <div className="live-card-top">
              <div>
                <div className="live-card-badges"><p className="eyebrow live-eyebrow">LIVE CONTRACT DATA</p><span className="chain-badge"><ShieldCheck size={12} aria-hidden="true" /> ON-CHAIN</span></div>
                <h2>{group.name || `Group #${group.id}`}</h2>
                <p className="live-subtitle">Group #{group.id} · {group.active ? 'Active' : 'Completed'} · Soroban RPC</p>
              </div>
              <div className="live-top-actions">
                <button type="button" className="invite-chip" onClick={() => void onCopyInvite(group.id)}><Copy size={13} /> Invite: PW-{group.id}</button>
                {groupExplorer && <a className="contract-link-btn" href={groupExplorer} target="_blank" rel="noreferrer">View contract <ExternalLink size={13} /></a>}
              </div>
            </div>
            <div className="metrics-grid">
              <div className="metric metric-pool"><span>Current pool</span><b>{xlm(group.pool)}</b><small>Cycle {group.currentCycle + 1}</small></div>
              <div className="metric"><span>Contribution</span><b>{xlm(group.contribution)}</b><small>Per member / cycle</small></div>
              <div className="metric"><span>Members joined</span><b>{joined.length}<span className="metric-total"> / {group.members.length}</span></b><small>Group capacity</small></div>
              <div className="metric metric-next"><span>Next payout</span><b>{nextRecipient ? short(nextRecipient, 6) : 'Cycle complete'}</b><small>{group.active ? `Cycle ${group.currentCycle + 1}` : 'Group inactive'}</small></div>
            </div>
            {group.active && group.cycleStartedAt > 0 && (
              <div className={`grace-banner ${isPastGrace ? 'grace-banner-overdue' : isPastDue ? 'grace-banner-warn' : ''}`}>
                <Clock3 size={15} />
                {isPastGrace ? <span>Grace period ended — unpaid members are overdue and eligible for deposit settlement.</span> : isPastDue ? <span>In grace period ({formatDuration(graceEndAt - nowSec)} left) — late payments cost −5 reputation.</span> : <span>Cycle {group.currentCycle + 1} due in {formatDuration(cycleDueAt - nowSec)}{group.graceSeconds ? ` · ${Math.round(group.graceSeconds / 86_400)}d grace period` : ''}</span>}
              </div>
            )}
            {group.active && (
              <div className="contrib-bar">
                <div className="contrib-bar-info">
                  {!wallet ? <span>Connect Freighter to join or contribute to Group #{group.id}.</span> : !group.members.includes(wallet) ? <span>Connected wallet <code>{short(wallet, 5)}</code> is viewing Group #{group.id} (not a member).</span> : !joined.includes(wallet) ? <span>You are invited to Group #{group.id}. Join and lock a <strong>{xlm(group.contribution)}</strong> deposit.</span> : group.cycleStartedAt === 0 ? <span>Waiting for all <strong>{group.members.length}</strong> members to join before Cycle 1 opens.</span> : paid.includes(wallet) ? <span><strong>Paid</strong> for Cycle {group.currentCycle + 1}. Waiting on remaining members.</span> : <span>Cycle {group.currentCycle + 1} is open · Contribution due: <strong>{xlm(group.contribution)}</strong></span>}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {!wallet ? <button className="button button-primary" onClick={onConnect}><Wallet size={16} />Connect wallet</button> : group.members.includes(wallet) && !joined.includes(wallet) ? <button className="button button-primary" onClick={() => onJoinGroup(group.id)}><Link2 size={16} />Join group</button> : group.members.includes(wallet) && group.cycleStartedAt > 0 && !paid.includes(wallet) && !contribConfirm && !contribPhase ? <button className="button button-primary" onClick={() => { setContribConfirm(true); setContribError(''); setContribHash(''); }}>Contribute {xlm(group.contribution)} <ArrowRight size={16} /></button> : null}
                </div>
              </div>
            )}
            {contribConfirm && !contribPhase && (
              <div className="tx-banner tx-banner-pending" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                <span>Confirm <strong>{xlm(group.contribution)}</strong> contribution to Group #{group.id} (Cycle {group.currentCycle + 1})?</span>
                <div style={{ display: 'flex', gap: 8 }}><button className="button button-light" onClick={() => setContribConfirm(false)}>Cancel</button><button className="button button-primary" onClick={() => void submitContribution()}>Confirm &amp; sign</button></div>
              </div>
            )}
            {contribPhase && <div className="tx-banner tx-banner-pending"><span className="spinner" /><span>{txPhaseLabel(contribPhase)}</span></div>}
            {contribError && <div className="tx-banner tx-banner-error"><ShieldAlert size={17} /><span>{contribError}</span></div>}
            {contribHash && <div className="tx-banner tx-banner-success"><CircleCheck size={17} /><span>Contribution confirmed on Stellar Testnet!{' '}<a href={explorer(contribHash)} target="_blank" rel="noreferrer">View tx <ExternalLink size={12} /></a></span></div>}
            <GroupActionControls group={group} wallet={wallet || null} isTestnet={isTestnet} nowSec={nowSec} onRefresh={() => onRefreshGroup(group.id)} onNotify={onNotify} />
            <div className="mobile-details-wrap">
              <button type="button" className="mobile-details-toggle" onClick={() => setShowChainDetails((value) => !value)} aria-expanded={showChainDetails}><span>Contract &amp; network details</span><span className={`chevron-turn ${showChainDetails ? 'open' : ''}`}>▾</span></button>
              {showChainDetails && <div className="mobile-details-body"><span>Network: <strong>Stellar Testnet</strong> (Soroban RPC)</span>{groupExplorer && <a href={groupExplorer} target="_blank" rel="noreferrer">View contract on Stellar Expert <ExternalLink size={12} /></a>}</div>}
            </div>
          </section>

          <div className="mobile-section-bar">
            <h2>Circle status</h2>
            <div className="mobile-segment" role="tablist" aria-label="Group view">
              <button type="button" role="tab" aria-selected={mobileTab === 'members'} className={mobileTab === 'members' ? 'active' : ''} onClick={() => setMobileTab('members')}>Members</button>
              <button type="button" role="tab" aria-selected={mobileTab === 'rotation'} className={mobileTab === 'rotation' ? 'active' : ''} onClick={() => setMobileTab('rotation')}>Order</button>
            </div>
          </div>

          <div className="overview-grid">
            <section className={`surface members-card ${mobileTab === 'members' ? 'mobile-tab-active' : 'mobile-tab-hidden'}`}>
              <div className="section-heading"><div><p className="eyebrow">GROUP MEMBERS</p><h2>Contribution status</h2></div><span className="count-chip">{paid.length} / {joined.length} paid this cycle</span></div>
              {group.members.length ? <div className="member-list">{group.members.map((address, index) => {
                const isJoined = joined.includes(address);
                const isPaid = paid.includes(address);
                const isLate = isPastDue && isJoined && !isPaid;
                const rep = memberReps[address];
                return <div className="member-row" key={address}><span className={`member-number ${isPaid ? 'member-paid' : ''}`}>{isPaid ? <Check size={15} /> : String(index + 1).padStart(2, '0')}</span><span className="member-details"><b>{wallet === address ? 'You' : `Member ${index + 1}`}{wallet === address && <em>YOU</em>}{rep && <span className="member-rep-pill">Rep {rep.score}{rep.late > 0 ? ` · ${rep.late} late` : ''}{rep.defaults > 0 ? ` · ${rep.defaults} default` : ''}</span>}</b><small>{short(address, 8)}</small></span><span className={`member-status ${isPaid ? 'status-paid' : isLate ? 'status-late' : isJoined ? 'status-waiting' : 'status-unjoined'}`}>{isPaid ? <CircleCheck size={14} /> : isLate ? <Clock3 size={14} /> : isJoined ? <Clock3 size={14} /> : <UserRoundX size={14} />}{isPaid ? 'Paid' : isPastGrace && isJoined ? 'Overdue' : isLate ? 'Late (grace)' : isJoined ? 'Awaiting payment' : 'Not joined'}</span></div>;
              })}</div> : <div className="empty-state">No members have been added to this group yet.</div>}
              <div className="member-card-foot"><span>Next in payout order</span><b>{nextRecipient ? `Member ${(group.payoutOrder.indexOf(nextRecipient) + 1) || group.currentCycle + 1} · ${short(nextRecipient, 6)}` : 'No recipient scheduled'}</b></div>
            </section>
            <section className={`surface cycle-card ${mobileTab === 'rotation' ? 'mobile-tab-active' : 'mobile-tab-hidden'}`}>
              <div className="section-heading"><div><p className="eyebrow">ROTATION</p><h2>How the cycle works</h2></div><span className="cycle-index">{String(group.currentCycle + 1).padStart(2, '0')}<small> / {String(group.payoutOrder.length).padStart(2, '0')}</small></span></div>
              <div className="rotation-list">{group.payoutOrder.map((address, index) => <div className={`rotation-item ${index < group.currentCycle ? 'rotation-done' : index === group.currentCycle ? 'rotation-current' : ''}`} key={`${address}-${index}`}><span>{index < group.currentCycle ? <CircleCheck size={15} /> : String(index + 1).padStart(2, '0')}</span><div><b>{wallet === address ? 'You' : `Member ${group.members.indexOf(address) + 1}`}</b><small>{short(address, 6)}</small></div>{index < group.currentCycle ? <span className="rotation-state">Paid out</span> : index === group.currentCycle ? <em>NEXT</em> : <span className="rotation-state">Queued</span>}</div>)}</div>
              <p className="cycle-explainer">The payout order is immutable on-chain. Member aliases are not stored in the contract.</p>
            </section>
          </div>

          <section className="surface recent-card">
            <div className="section-heading"><div><p className="eyebrow">{historySource === 'live-rpc' ? 'LIVE TESTNET EVENTS' : historySource === 'saved-cache' ? 'SAVED TESTNET EVENTS' : 'NO TESTNET EVENTS'}</p><h2>Group #{group.id} activity</h2></div><button className="inline-link" onClick={onShowLedger}>Full activity <ArrowRight size={15} /></button></div>
            <div className="recent-events">{historyEntries.length ? historyEntries.slice(0, 3).map((event, index) => <div className="recent-event" key={`${event.kind}-${event.hash}-${index}`}><span className="event-hash-pill">{short(event.hash, 6)}</span><span className="event-copy"><b>{event.kind} · {event.member}</b><small>{event.note}</small></span><b className="event-amount">{event.amount ?? ''}</b><a className="event-open" href={explorer(event.hash)} target="_blank" rel="noreferrer" aria-label="Open transaction in Stellar Expert"><ExternalLink size={15} /></a></div>) : <div className="empty-state">No recent contract events found for Group #{group.id}.</div>}</div>
          </section>
        </>
      )}
    </>
  );
}
