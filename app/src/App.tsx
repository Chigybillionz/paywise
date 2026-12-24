import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, Check, CircleCheck, CircleHelp, Clock3, Copy, ExternalLink, Eye, EyeOff, LayoutDashboard, Link2, Plus, Radio, ShieldAlert, ShieldCheck, UserRoundX, Users, Wallet, X } from 'lucide-react';
import { Networks } from '@stellar/stellar-sdk';
import { WatchWalletChanges } from '@stellar/freighter-api';
import { connectFreighter } from './lib/wallet';
import { contributeOnChain, readTestnetGroup, readTestnetReputation, type ChainGroup, type ChainReputation, type TxPhase } from './lib/contract';
import { explorer } from './lib/stellar';
import { loadGroupHistory, type HistoryEntry } from './lib/history';
import { buildInviteUrl, getInitialGroupFromUrl, txPhaseLabel } from './lib/invites';
import { loadKnownGroupIds, rememberGroupIds } from './lib/groupRegistry';
import { CreateGroupModal, JoinGroupModal } from './GroupModals';
import { GroupActionControls } from './GroupActionControls';
import './BrandLogo.css';
import './Transactions.css';

type Page = 'overview' | 'groups' | 'ledger' | 'reputation';
const nav = [
  ['overview', 'Overview', LayoutDashboard],
  ['groups', 'My groups', Users],
  ['ledger', 'Activity', Activity],
  ['reputation', 'Reputation', ShieldCheck],
] as const;
const xlm = (stroops: number) => `${(stroops / 10_000_000).toFixed(2)} XLM`;
const short = (value: string, start = 6) => value ? `${value.slice(0, start)}…${value.slice(-4)}` : '—';
const pageTitle: Record<Page, string> = { overview: 'Overview', groups: 'My groups', ledger: 'Activity', reputation: 'Reputation' };

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

async function readKnownGroups(groupIds: number[]): Promise<ChainGroup[]> {
  const groups: ChainGroup[] = [];
  for (let offset = 0; offset < groupIds.length; offset += 4) {
    const batch = await Promise.all(groupIds.slice(offset, offset + 4).map(async (id) => {
      try {
        return await readTestnetGroup(id);
      } catch {
        return null;
      }
    }));
    groups.push(...batch.filter((value): value is ChainGroup => value !== null));
  }
  return groups.sort((a, b) => b.id - a.id);
}

function App() {
  const initialUrl = getInitialGroupFromUrl();
  const [page, setPage] = useState<Page>('overview');
  const [wallet, setWallet] = useState('');
  const [isTestnet, setIsTestnet] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [walletConnectedAt, setWalletConnectedAt] = useState<number | null>(null);
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState<'create' | 'join' | null>(initialUrl.inviteCode ? 'join' : null);
  const [invitePrefill, setInvitePrefill] = useState<string | null>(initialUrl.inviteCode);
  const [activeGroupId, setActiveGroupId] = useState<number>(initialUrl.groupId);
  const [group, setGroup] = useState<ChainGroup | null>(null);
  const [knownGroupIds, setKnownGroupIds] = useState<number[]>(() => loadKnownGroupIds(initialUrl.groupId));
  const [knownGroups, setKnownGroups] = useState<ChainGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupError, setGroupError] = useState('');
  const [reputation, setReputation] = useState<ChainReputation | null>(null);
  const [repError, setRepError] = useState('');
  const [repLoading, setRepLoading] = useState(false);
  const [memberReps, setMemberReps] = useState<Record<string, ChainReputation>>({});
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [historySource, setHistorySource] = useState<'live-rpc' | 'saved-cache' | 'empty'>('empty');

  const [contribConfirm, setContribConfirm] = useState(false);
  const [contribPhase, setContribPhase] = useState<TxPhase | null>(null);
  const [contribError, setContribError] = useState('');
  const [contribHash, setContribHash] = useState('');
  const [mobileTab, setMobileTab] = useState<'members' | 'rotation'>('members');
  const [showChainDetails, setShowChainDetails] = useState(false);
  const [hideMobileBalance, setHideMobileBalance] = useState(false);
  const [showMobileGuide, setShowMobileGuide] = useState(true);

  useEffect(() => {
    const timer = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadGroup = useCallback((groupId: number) => {
    setGroupError('');
    return readTestnetGroup(groupId)
      .then((value) => { setGroup(value); })
      .catch((error: unknown) => {
        setGroup(null);
        setGroupError(error instanceof Error ? error.message : 'Could not read the group from Stellar Testnet.');
      });
  }, []);

  useEffect(() => {
    let active = true;
    readTestnetGroup(activeGroupId)
      .then((value) => { if (active) { setGroup(value); setGroupError(''); } })
      .catch((error: unknown) => { if (active) { setGroup(null); setGroupError(error instanceof Error ? error.message : 'Could not read the group from Stellar Testnet.'); } });
    return () => { active = false; };
  }, [activeGroupId]);

  useEffect(() => {
    let active = true;
    setGroupsLoading(true);
    readKnownGroups(knownGroupIds).then((groups) => {
      if (active) {
        setKnownGroups(groups);
        setGroupsLoading(false);
      }
    });
    return () => { active = false; };
  }, [knownGroupIds]);

  useEffect(() => {
    if (!group) return;
    let active = true;
    loadGroupHistory(group.id, group.members).then((res) => {
      if (active) {
        setHistoryEntries(res.entries);
        setHistorySource(res.source);
      }
    });
    Promise.all(
      group.members.map(async (addr) => {
        try {
          const rep = await readTestnetReputation(addr);
          return [addr, rep] as const;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (!active) return;
      const map: Record<string, ChainReputation> = {};
      for (const item of results) {
        if (item) map[item[0]] = item[1];
      }
      setMemberReps(map);
    });
    return () => { active = false; };
  }, [group]);

  useEffect(() => {
    if (!wallet || !group?.members.includes(wallet)) { setReputation(null); setRepError(''); return; }
    let active = true;
    setRepLoading(true);
    readTestnetReputation(wallet).then((value) => { if (active) setReputation(value); })
      .catch((error: unknown) => { if (active) setRepError(error instanceof Error ? error.message : 'Could not read your reputation.'); })
      .finally(() => { if (active) setRepLoading(false); });
    return () => { active = false; };
  }, [wallet, group]);

  const notify = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 4500);
  }, []);

  const applyWallet = useCallback((address: string, onTestnet: boolean) => {
    const changed = Boolean(wallet && wallet !== address);
    if (!wallet || changed) setWalletConnectedAt(Date.now());
    setWallet(address);
    setIsTestnet(onTestnet);
    setWalletMenuOpen(false);
    if (changed) {
      setContribConfirm(false);
      setContribPhase(null);
      setContribError('');
      setContribHash('');
      setReputation(null);
      setRepError('');
      void loadGroup(activeGroupId);
      notify(`Switched to wallet ${short(address, 5)}.`);
      return;
    }
    notify(onTestnet ? 'Freighter connected on Stellar Testnet.' : 'Switch Freighter to Stellar Testnet before signing.');
  }, [activeGroupId, loadGroup, notify, wallet]);

  const connect = useCallback(async () => {
    try {
      const result = await connectFreighter();
      applyWallet(result.address, result.isTestnet);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not connect Freighter.'); }
  }, [applyWallet, notify]);

  useEffect(() => {
    if (!wallet) return;
    let active = true;
    let lastAddress = wallet;
    const watcher = new WatchWalletChanges(2500);
    const result = watcher.watch(({ address, networkPassphrase, error }) => {
      if (!active || error || !address) return;
      const onTestnet = networkPassphrase === Networks.TESTNET;
      setIsTestnet(onTestnet);
      if (address !== lastAddress) {
        lastAddress = address;
        applyWallet(address, onTestnet);
      }
    });
    if (result.error) notify(result.error.message);
    return () => {
      active = false;
      watcher.stop();
    };
  }, [applyWallet, notify, wallet]);

  const switchGroup = (groupId: number) => {
    setKnownGroupIds(rememberGroupIds(activeGroupId, groupId));
    setActiveGroupId(groupId);
    setContribConfirm(false);
    setContribError('');
    setContribHash('');
    const url = new URL(window.location.href);
    url.searchParams.set('group', String(groupId));
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.toString());
    void loadGroup(groupId);
  };

  const submitContribution = async () => {
    if (!group || !wallet) return;
    if (!isTestnet) {
      setContribError('Switch Freighter to Stellar Testnet before contributing.');
      return;
    }
    setContribError('');
    setContribHash('');
    try {
      const res = await contributeOnChain({
        member: wallet,
        groupId: group.id,
        onStatus: setContribPhase,
      });
      setContribPhase(null);
      setContribConfirm(false);
      setContribHash(res.hash);
      await loadGroup(group.id);
      notify(`Contribution confirmed on Stellar Testnet!`);
    } catch (error) {
      setContribPhase(null);
      setContribError(error instanceof Error ? error.message : 'Contribution transaction failed.');
    }
  };

  const copyGroupInvite = async (groupId: number) => {
    try {
      await navigator.clipboard.writeText(buildInviteUrl(groupId));
      notify(`Invite link for Group #${groupId} copied.`);
    } catch {
      notify(`Share invite code: PW-${groupId}`);
    }
  };

  const joined = group?.joined ?? [];
  const paid = group?.paidThisCycle ?? [];
  const nextRecipient = group?.payoutOrder[group.currentCycle];
  const cycleDueAt = group && group.cycleStartedAt > 0 ? group.cycleStartedAt + group.cycleSeconds : 0;
  const graceEndAt = cycleDueAt > 0 ? cycleDueAt + (group?.graceSeconds ?? 0) : 0;
  const isPastDue = Boolean(group?.active && cycleDueAt > 0 && nowSec > cycleDueAt);
  const isPastGrace = Boolean(group?.active && graceEndAt > 0 && nowSec > graceEndAt);
  const groupExplorer = import.meta.env.VITE_CONTRACT_ID
    ? `https://stellar.expert/explorer/testnet/contract/${import.meta.env.VITE_CONTRACT_ID}` : undefined;
  const isCurrentGroupMember = Boolean(wallet && group?.members.includes(wallet));
  const hasJoinedCurrentGroup = Boolean(wallet && group?.joined.includes(wallet));
  const canViewCurrentGroup = isCurrentGroupMember && hasJoinedCurrentGroup;
  const myGroups = wallet ? knownGroups.filter((item) => item.members.includes(wallet)) : [];

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand-row">
        <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); setPage('overview'); }}><img className="brand-logo" src="/paywise-logo.svg" alt="PayWise" /></a>
        <span className="rpc-badge">RPC</span>
      </div>
      <div className="workspace-card"><span className="workspace-avatar">P</span><span><b>PayWise workspace</b><small>Stellar Testnet</small></span><span className="workspace-status" /></div>
      <p className="nav-label">WORKSPACE</p>
      <nav className="side-nav" aria-label="Main navigation">{nav.map(([id, label, Icon]) => <button key={id} className={`nav-item ${page === id ? 'selected' : ''}`} onClick={() => setPage(id)}><Icon size={18} /><span>{label}</span>{id === 'groups' && <small className="nav-count">{myGroups.length}</small>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="guide-card"><div className="guide-card-head"><b>New to Ajo?</b><CircleHelp size={15} /></div><p>Members contribute together, then take turns receiving the pool.</p><button onClick={() => notify('Ajo and Esusu are rotating savings circles. PayWise records group activity on Stellar.')}>How it works <ArrowRight size={13} /></button></div>
        <div className="profile-row"><span className={`profile-dot ${wallet ? 'online' : ''}`} /><span><b>{wallet ? 'Connected wallet' : 'Wallet not connected'}</b><small>{wallet ? short(wallet, 5) : 'Freighter · Testnet'}</small></span></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <div className="mobile-brand">
          <img className="brand-logo" src="/paywise-logo.svg" alt="PayWise" />
          <span className="network-dot" aria-label="Stellar Testnet" />
        </div>
        <div className="breadcrumb"><span>Workspace</span><span>/</span><b>{pageTitle[page]}</b></div>
        <div className="topbar-actions">
          <span className="network-pill" aria-label="Stellar Testnet"><span className="network-dot" /><span>Stellar Testnet</span></span>
          {wallet ? (
            <div className="wallet-switcher">
              <button
                className="wallet-button wallet-connected"
                aria-expanded={walletMenuOpen}
                aria-haspopup="dialog"
                onClick={() => setWalletMenuOpen((open) => !open)}
              ><i />{short(wallet, 5)}</button>
              {walletMenuOpen && (
                <section className="wallet-menu" role="dialog" aria-label="Connected wallet options">
                  <span className="wallet-menu-label">ACTIVE STELLAR ADDRESS</span>
                  <code className="wallet-menu-address">{wallet}</code>
                  {walletConnectedAt && <small>Connected to PayWise at {new Date(walletConnectedAt).toLocaleString()} (your local time).</small>}
                  <p>Choose another account in Freighter. PayWise will update to that account automatically.</p>
                  <button className="button button-primary" onClick={() => void connect()}><Wallet size={15} />Refresh from Freighter</button>
                  <small>Group members, joins, contributions, and reputation remain recorded on Stellar when you switch accounts.</small>
                </section>
              )}
            </div>
          ) : (
            <button className="wallet-button" onClick={() => void connect()}><Wallet size={16} /><span>Connect</span><span className="desktop-only-label"> wallet</span></button>
          )}
        </div>
      </header>
      <div className="content-wrap">
        <div className="page-heading"><div><p className="eyebrow">AJO, WITH EVERY MOVE ACCOUNTED FOR</p><h1>{page === 'overview' ? 'Your savings circle' : page === 'groups' ? 'Your groups' : page === 'ledger' ? 'Activity record' : 'Your reputation'}</h1><p className="page-intro">{page === 'overview' ? 'See the live status of your group on Stellar Testnet.' : page === 'groups' ? 'Groups read directly from the PayWise contract.' : page === 'ledger' ? 'Confirmed transactions from the completed testnet cycle.' : 'Reputation data comes from the contract for your connected member wallet.'}</p></div><div className="heading-actions"><button className="button button-light" onClick={() => setModal('create')}><Plus size={17} />Create group</button><button className="button button-primary" onClick={() => { setInvitePrefill(null); setModal('join'); }}><Link2 size={17} />Join with code</button></div></div>

        {page === 'overview' && <>
          {groupError && <section className="notice-card error-card"><b>Could not load testnet group #{activeGroupId}</b><p>{groupError}</p><button className="button button-light" onClick={() => void loadGroup(activeGroupId)}>Try again</button></section>}
          {!group && !groupError && <section className="loading-card"><span className="spinner" />Reading group #{activeGroupId} from Stellar Testnet…</section>}
          {group && !canViewCurrentGroup && (
            <>
            <section className="group-access-card">
              <span className="modal-mark"><ShieldAlert size={19} /></span>
              {!wallet ? (
                <>
                  <h2>Connect a group member wallet</h2>
                  <p>Contribution amounts, member payment status, and group activity are shown only after connecting an address that has joined this group.</p>
                  <button className="button button-primary" onClick={() => void connect()}><Wallet size={16} />Connect Freighter</button>
                </>
              ) : isCurrentGroupMember ? (
                <>
                  <h2>Join this group to view its activity</h2>
                  <p>This wallet is on the group member list. Join with this wallet to open the contribution and activity details.</p>
                  <button className="button button-primary" onClick={() => { setInvitePrefill(`PW-${group.id}`); setModal('join'); }}><Link2 size={16} />Join Group #{group.id}</button>
                </>
              ) : (
                <>
                  <h2>This wallet isn’t a member of Group #{group.id}</h2>
                  <p>Use an address listed in the group’s member list to view contribution and activity details.</p>
                </>
              )}
            </section>
            <GroupActionControls group={group} wallet={wallet} isTestnet={isTestnet} nowSec={nowSec} onRefresh={() => loadGroup(group.id)} onNotify={notify} />
            </>
          )}
          {group && canViewCurrentGroup && <>
            <div className="mobile-hero">
              <div className="mobile-balance-label">
                <span>Pool balance · Cycle {group.currentCycle + 1}</span>
                <button type="button" className="mobile-eye-btn" onClick={() => setHideMobileBalance((v) => !v)} aria-label="Toggle balance visibility">
                  {hideMobileBalance ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <div className="mobile-balance-row">
                <strong>{hideMobileBalance ? '••••••' : xlm(group.pool)}</strong>
                <button type="button" className="mobile-group-pill" onClick={() => void copyGroupInvite(group.id)}>
                  PW-{group.id} <Copy size={11} />
                </button>
              </div>
              <div className="mobile-pill-actions">
                <button type="button" className="mobile-pill-white" onClick={() => setModal('create')}><Plus size={16} /> Create group</button>
                <button type="button" className="mobile-pill-dark" onClick={() => { setInvitePrefill(null); setModal('join'); }}><Link2 size={16} /> Join code</button>
              </div>

              <div className="mobile-summary-card">
                <div className="mobile-summary-row">
                  <span className="mobile-icon-ring mobile-icon-ring-pine"><Radio size={15} /></span>
                  <div className="mobile-summary-main">
                    <b>{group.name || `Group #${group.id}`}</b>
                    <small>Group #{group.id} · {joined.length} / {group.members.length} members</small>
                  </div>
                  <div className="mobile-summary-right">
                    <b>{xlm(group.contribution)}</b>
                    <small>Per cycle</small>
                  </div>
                </div>
                <div className="mobile-summary-row">
                  <span className="mobile-icon-ring"><ArrowUpRight size={15} /></span>
                  <div className="mobile-summary-main">
                    <b>Next payout</b>
                    <small>{nextRecipient ? short(nextRecipient, 6) : 'Cycle complete'}</small>
                  </div>
                  <span className={`mobile-status-chip ${isPastGrace ? 'chip-warn' : isPastDue ? 'chip-warn' : 'chip-ok'}`}>
                    {isPastGrace ? 'Grace ended' : isPastDue ? 'Grace period' : group.active ? 'Active' : 'Completed'}
                  </span>
                </div>
                {group.active && (
                  !wallet ? (
                    <button type="button" className="mobile-mint-cta" onClick={connect}><Wallet size={16} /> Connect Freighter to pay</button>
                  ) : group.members.includes(wallet) && !joined.includes(wallet) ? (
                    <button type="button" className="mobile-mint-cta" onClick={() => { setInvitePrefill(`PW-${group.id}`); setModal('join'); }}><Link2 size={16} /> Join &amp; lock {xlm(group.contribution)}</button>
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
                  <button type="button" className="mobile-promo-cta" onClick={() => notify('Ajo and Esusu are rotating savings circles. PayWise records group activity on Stellar.')}>
                    How it works
                  </button>
                </div>
              )}
            </div>
            <section className="live-card">
              <div className="live-card-top">
                <div>
                  <div className="live-card-badges">
                    <p className="eyebrow live-eyebrow">LIVE CONTRACT DATA</p>
                    <span className="chain-badge"><ShieldCheck size={12} aria-hidden="true" /> ON-CHAIN</span>
                  </div>
                  <h2>{group.name || `Group #${group.id}`}</h2>
                  <p className="live-subtitle">Group #{group.id} · {group.active ? 'Active' : 'Completed'} · Soroban RPC</p>
                </div>
                <div className="live-top-actions">
                  <button type="button" className="invite-chip" onClick={() => void copyGroupInvite(group.id)}><Copy size={13} /> Invite: PW-{group.id}</button>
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
                  {isPastGrace ? (
                    <span>Grace period ended — unpaid members are overdue and eligible for deposit settlement.</span>
                  ) : isPastDue ? (
                    <span>In grace period ({formatDuration(graceEndAt - nowSec)} left) — late payments cost −5 reputation.</span>
                  ) : (
                    <span>
                      Cycle {group.currentCycle + 1} due in {formatDuration(cycleDueAt - nowSec)}
                      {group.graceSeconds ? ` · ${Math.round(group.graceSeconds / 86_400)}d grace period` : ''}
                    </span>
                  )}
                </div>
              )}
              {group.active && (
                <div className="contrib-bar">
                  <div className="contrib-bar-info">
                    {!wallet ? (
                      <span>Connect Freighter to join or contribute to Group #{group.id}.</span>
                    ) : !group.members.includes(wallet) ? (
                      <span>Connected wallet <code>{short(wallet, 5)}</code> is viewing Group #{group.id} (not a member).</span>
                    ) : !joined.includes(wallet) ? (
                      <span>You are invited to Group #{group.id}. Join and lock a <strong>{xlm(group.contribution)}</strong> deposit.</span>
                    ) : group.cycleStartedAt === 0 ? (
                      <span>Waiting for all <strong>{group.members.length}</strong> members to join before Cycle 1 opens.</span>
                    ) : paid.includes(wallet) ? (
                      <span><strong>Paid</strong> for Cycle {group.currentCycle + 1}. Waiting on remaining members.</span>
                    ) : (
                      <span>Cycle {group.currentCycle + 1} is open · Contribution due: <strong>{xlm(group.contribution)}</strong></span>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {!wallet ? (
                      <button className="button button-primary" onClick={connect}><Wallet size={16} />Connect wallet</button>
                    ) : group.members.includes(wallet) && !joined.includes(wallet) ? (
                      <button className="button button-primary" onClick={() => { setInvitePrefill(`PW-${group.id}`); setModal('join'); }}>
                        <Link2 size={16} />Join group
                      </button>
                    ) : group.members.includes(wallet) && group.cycleStartedAt > 0 && !paid.includes(wallet) && !contribConfirm && !contribPhase ? (
                      <button className="button button-primary" onClick={() => { setContribConfirm(true); setContribError(''); setContribHash(''); }}>
                        Contribute {xlm(group.contribution)} <ArrowRight size={16} />
                      </button>
                    ) : null}
                  </div>
                </div>
              )}
              {contribConfirm && !contribPhase && (
                <div className="tx-banner tx-banner-pending" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>Confirm <strong>{xlm(group.contribution)}</strong> contribution to Group #{group.id} (Cycle {group.currentCycle + 1})?</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="button button-light" onClick={() => setContribConfirm(false)}>Cancel</button>
                    <button className="button button-primary" onClick={() => void submitContribution()}>Confirm &amp; sign</button>
                  </div>
                </div>
              )}
              {contribPhase && (
                <div className="tx-banner tx-banner-pending">
                  <span className="spinner" />
                  <span>{txPhaseLabel(contribPhase)}</span>
                </div>
              )}
              {contribError && (
                <div className="tx-banner tx-banner-error">
                  <ShieldAlert size={17} />
                  <span>{contribError}</span>
                </div>
              )}
              {contribHash && (
                <div className="tx-banner tx-banner-success">
                  <CircleCheck size={17} />
                  <span>
                    Contribution confirmed on Stellar Testnet!{' '}
                    <a href={explorer(contribHash)} target="_blank" rel="noreferrer">View tx <ExternalLink size={12} /></a>
                  </span>
                </div>
              )}
              <GroupActionControls group={group} wallet={wallet} isTestnet={isTestnet} nowSec={nowSec} onRefresh={() => loadGroup(group.id)} onNotify={notify} />
              <div className="mobile-details-wrap">
                <button type="button" className="mobile-details-toggle" onClick={() => setShowChainDetails((prev) => !prev)} aria-expanded={showChainDetails}>
                  <span>Contract &amp; network details</span>
                  <span className={`chevron-turn ${showChainDetails ? 'open' : ''}`}>▾</span>
                </button>
                {showChainDetails && (
                  <div className="mobile-details-body">
                    <span>Network: <strong>Stellar Testnet</strong> (Soroban RPC)</span>
                    {groupExplorer && <a href={groupExplorer} target="_blank" rel="noreferrer">View contract on Stellar Expert <ExternalLink size={12} /></a>}
                  </div>
                )}
              </div>
            </section>

            <div className="mobile-section-bar">
              <h2>Circle status</h2>
              <div className="mobile-segment" role="tablist" aria-label="Group view">
                <button type="button" role="tab" aria-selected={mobileTab === 'members'} className={mobileTab === 'members' ? 'active' : ''} onClick={() => setMobileTab('members')}>
                  Members
                </button>
                <button type="button" role="tab" aria-selected={mobileTab === 'rotation'} className={mobileTab === 'rotation' ? 'active' : ''} onClick={() => setMobileTab('rotation')}>
                  Order
                </button>
              </div>
            </div>

            <div className="overview-grid">
              <section className={`surface members-card ${mobileTab === 'members' ? 'mobile-tab-active' : 'mobile-tab-hidden'}`}><div className="section-heading"><div><p className="eyebrow">GROUP MEMBERS</p><h2>Contribution status</h2></div><span className="count-chip">{paid.length} / {joined.length} paid this cycle</span></div>
                {group.members.length ? <div className="member-list">{group.members.map((address, index) => {
                  const isJoined = joined.includes(address);
                  const isPaid = paid.includes(address);
                  const isLate = isPastDue && isJoined && !isPaid;
                  const rep = memberReps[address];
                  return <div className="member-row" key={address}><span className={`member-number ${isPaid ? 'member-paid' : ''}`}>{isPaid ? <Check size={15} /> : String(index + 1).padStart(2, '0')}</span><span className="member-details"><b>{wallet === address ? 'You' : `Member ${index + 1}`}{wallet === address && <em>YOU</em>}{rep && <span className="member-rep-pill">Rep {rep.score}{rep.late > 0 ? ` · ${rep.late} late` : ''}{rep.defaults > 0 ? ` · ${rep.defaults} default` : ''}</span>}</b><small>{short(address, 8)}</small></span><span className={`member-status ${isPaid ? 'status-paid' : isLate ? 'status-late' : isJoined ? 'status-waiting' : 'status-unjoined'}`}>{isPaid ? <CircleCheck size={14} /> : isLate ? <Clock3 size={14} /> : isJoined ? <Clock3 size={14} /> : <UserRoundX size={14} />}{isPaid ? 'Paid' : isPastGrace && isJoined ? 'Overdue' : isLate ? 'Late (grace)' : isJoined ? 'Awaiting payment' : 'Not joined'}</span></div>;
                })}</div> : <div className="empty-state">No members have been added to this group yet.</div>}
                <div className="member-card-foot"><span>Next in payout order</span><b>{nextRecipient ? `Member ${(group.payoutOrder.indexOf(nextRecipient) + 1) || group.currentCycle + 1} · ${short(nextRecipient, 6)}` : 'No recipient scheduled'}</b></div>
              </section>
              <section className={`surface cycle-card ${mobileTab === 'rotation' ? 'mobile-tab-active' : 'mobile-tab-hidden'}`}><div className="section-heading"><div><p className="eyebrow">ROTATION</p><h2>How the cycle works</h2></div><span className="cycle-index">{String(group.currentCycle + 1).padStart(2, '0')}<small> / {String(group.payoutOrder.length).padStart(2, '0')}</small></span></div>
                <div className="rotation-list">{group.payoutOrder.map((address, index) => <div className={`rotation-item ${index < group.currentCycle ? 'rotation-done' : index === group.currentCycle ? 'rotation-current' : ''}`} key={`${address}-${index}`}><span>{index < group.currentCycle ? <CircleCheck size={15} /> : String(index + 1).padStart(2, '0')}</span><div><b>{wallet === address ? 'You' : `Member ${group.members.indexOf(address) + 1}`}</b><small>{short(address, 6)}</small></div>{index < group.currentCycle ? <span className="rotation-state">Paid out</span> : index === group.currentCycle ? <em>NEXT</em> : <span className="rotation-state">Queued</span>}</div>)}</div>
                <p className="cycle-explainer">The payout order is immutable on-chain. Member aliases are not stored in the contract.</p>
              </section>
            </div>
            <section className="surface recent-card"><div className="section-heading"><div><p className="eyebrow">{historySource === 'live-rpc' ? 'LIVE TESTNET EVENTS' : historySource === 'saved-cache' ? 'SAVED TESTNET EVENTS' : 'NO TESTNET EVENTS'}</p><h2>{`Group #${group.id} activity`}</h2></div><button className="inline-link" onClick={() => setPage('ledger')}>Full activity <ArrowRight size={15} /></button></div><div className="recent-events">{historyEntries.length ? historyEntries.slice(0, 3).map((event, index) => <div className="recent-event" key={`${event.kind}-${event.hash}-${index}`}><span className="event-hash-pill">{short(event.hash, 6)}</span><span className="event-copy"><b>{event.kind} · {event.member}</b><small>{event.note}</small></span><b className="event-amount">{event.amount ?? ''}</b><a className="event-open" href={explorer(event.hash)} target="_blank" rel="noreferrer" aria-label="Open transaction in Stellar Expert"><ExternalLink size={15} /></a></div>) : <div className="empty-state">No recent contract events found for Group #{group.id}.</div>}</div></section>
          </>}
        </>}

        {page === 'groups' && <section className="surface page-surface"><div className="section-heading"><div><p className="eyebrow">CONTRACT GROUPS</p><h2>Groups for the connected wallet</h2></div><span className="count-chip">{myGroups.length} groups</span></div>{myGroups.length ? <div className="group-listings">{myGroups.map((item) => { const joinedByWallet = Boolean(wallet && item.joined.includes(wallet)); return <button className={`group-listing ${item.id === activeGroupId ? 'group-listing-selected' : ''}`} key={item.id} aria-current={item.id === activeGroupId ? 'page' : undefined} onClick={() => switchGroup(item.id)}><span className="group-symbol">{item.name.slice(0, 1) || 'P'}</span><span className="group-listing-copy"><b>{item.name || `Group #${item.id}`}</b><small>{joinedByWallet ? `Group #${item.id} · ${item.joined.length}/${item.members.length} joined · ${xlm(item.contribution)} per cycle` : `Group #${item.id} · Invitation pending · Join to view group activity`}</small></span><span className={`group-state ${item.active ? '' : 'group-state-done'}`}>{item.active ? <Radio size={14} /> : <CircleCheck size={14} />}{item.active ? 'Active' : 'Completed'}</span><ArrowRight className="group-arrow" size={17} /></button>; })}</div> : <p className="section-description">{!wallet ? 'Connect a wallet that has joined a PayWise group to see its group list.' : groupsLoading ? 'Loading groups from Stellar Testnet…' : 'No saved groups include this wallet address.'}</p>}<div className="honest-note"><ShieldCheck size={19} /><p><b>Connected to Stellar Testnet.</b><br />Creating, joining, and contributing submit real Soroban transactions signed with Freighter.</p></div></section>}

        {page === 'ledger' && (canViewCurrentGroup ? <section className="surface page-surface ledger-surface"><div className="section-heading"><div><p className="eyebrow">GROUP #{activeGroupId} · {historySource === 'live-rpc' ? 'LIVE EVENTS' : historySource === 'saved-cache' ? 'SAVED EVENTS' : 'NO EVENTS'}</p><h2>Confirmed testnet transactions</h2></div><span className="count-chip">{historyEntries.length} records</span></div><p className="section-description">{historySource === 'live-rpc' ? 'Contract events queried from Soroban RPC with Stellar Expert links.' : historySource === 'saved-cache' ? 'Events previously loaded in this browser. Each transaction remains verifiable on Stellar Expert.' : 'No on-chain events were returned by the current RPC query.'}</p><div className="ledger-list">{historyEntries.length ? historyEntries.map((event, index) => <article className="ledger-row" key={`${event.kind}-${event.hash}-${index}`}><span className={`ledger-icon ${event.kind === 'Payout' ? 'ledger-payout' : ''}`}>{event.kind === 'Payout' ? <ArrowDownLeft size={17} /> : event.kind === 'Group created' ? <Plus size={17} /> : event.kind === 'Member joined' ? <Users size={17} /> : <ArrowUpRight size={17} />}</span><div className="ledger-copy"><b>{event.kind}<span> · </span>{event.member}</b><small>{event.note}{event.amount ? ` · ${event.amount}` : ''}</small><a href={explorer(event.hash)} target="_blank" rel="noreferrer">{short(event.hash, 12)} <ExternalLink size={13} /></a></div><span className="confirmed-tag"><CircleCheck size={14} /> Confirmed</span></article>) : <div className="empty-state">No on-chain events found for Group #{activeGroupId} in the current RPC window.</div>}</div></section> : <section className="group-access-card"><span className="modal-mark"><ShieldAlert size={19} /></span><h2>{!wallet ? 'Connect and join to view activity' : isCurrentGroupMember ? 'Join this group to view activity' : 'Group activity is for joined members'}</h2><p>{!wallet ? 'Connect a wallet listed in this group and join it to view its contributions and transaction history.' : isCurrentGroupMember ? 'This wallet is listed for the group but has not joined yet. Join with this wallet to view contribution activity.' : 'Connect a wallet that has joined this group to view its contribution and payout history.'}</p>{!wallet && <button className="button button-primary" onClick={() => void connect()}><Wallet size={16} />Connect Freighter</button>}{wallet && isCurrentGroupMember && <button className="button button-primary" onClick={() => { setInvitePrefill(`PW-${activeGroupId}`); setModal('join'); }}><Link2 size={16} />Join Group #{activeGroupId}</button>}</section>)}

        {page === 'reputation' && <section className="surface reputation-surface"><div className="section-heading"><div><p className="eyebrow">ON-CHAIN MEMBER RECORD</p><h2>Your reputation</h2></div><ShieldCheck size={25} className="rep-shield" /></div>{!wallet ? <div className="reputation-empty"><div className="empty-icon"><Wallet size={23} /></div><h3>Connect your wallet to check your record</h3><p>PayWise reads the reputation score for your public address from the contract. Your wallet must be a member of group #0.</p><button className="button button-primary" onClick={connect}><Wallet size={17} />Connect wallet</button></div> : !group?.members.includes(wallet) ? <div className="reputation-empty"><div className="empty-icon"><Users size={23} /></div><h3>This wallet is not a member of group #0</h3><p>Reputation is available for member addresses recorded by the PayWise contract.</p></div> : repLoading ? <div className="loading-card"><span className="spinner" />Reading reputation from Soroban RPC…</div> : repError ? <div className="notice-card error-card"><b>Reputation could not be loaded</b><p>{repError}</p></div> : reputation && <><div className="rep-score"><span>REPUTATION SCORE</span><b>{reputation.score}<small> points</small></b><p>Read from the contract for <code>{short(wallet, 9)}</code></p></div><div className="rep-breakdown"><div><span>On-time contributions</span><b>{reputation.onTime}</b></div><div><span>Late contributions</span><b>{reputation.late}</b></div><div><span>Defaults</span><b>{reputation.defaults}</b></div></div></>}</section>}

        <footer className="app-footer"><img src="/paywise-logo.svg" alt="PayWise" /><span>Ajo without the runaway collector.</span><a href={groupExplorer} target="_blank" rel="noreferrer">Stellar Testnet <ExternalLink size={13} /></a></footer>
      </div>
    </main>

    <nav className="mobile-nav" aria-label="Main navigation">{nav.map(([id, label, Icon]) => <button key={id} className={page === id ? 'mobile-nav-active' : ''} onClick={() => setPage(id)}><Icon size={19} /><span>{label === 'Reputation' ? 'Trust' : label}</span></button>)}</nav>
    {notice && <div role="status" className="toast"><ShieldCheck size={18} /><span>{notice}</span><button aria-label="Dismiss" onClick={() => setNotice('')}><X size={16} /></button></div>}
    {modal === 'create' && (
      <CreateGroupModal
        wallet={wallet}
        isTestnet={isTestnet}
        onConnect={connect}
        onClose={() => setModal(null)}
        onCreated={switchGroup}
        onNotify={notify}
      />
    )}
    {modal === 'join' && (
      <JoinGroupModal
        wallet={wallet}
        isTestnet={isTestnet}
        initialInviteCode={invitePrefill}
        onConnect={connect}
        onClose={() => setModal(null)}
        onJoined={switchGroup}
      />
    )}
  </div>;
}

export default App;
