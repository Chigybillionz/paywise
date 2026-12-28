import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowRight, CircleHelp, ExternalLink, LayoutDashboard, Link2, Plus, ShieldCheck, Users, Wallet, X } from 'lucide-react';
import { Networks } from '@stellar/stellar-sdk';
import { WatchWalletChanges } from '@stellar/freighter-api';
import { connectFreighter } from './lib/wallet';
import { readTestnetGroup, readTestnetReputation, type ChainGroup, type ChainReputation } from './lib/contract';
import { loadGroupHistory, type HistoryEntry } from './lib/history';
import { buildInviteUrl, getInitialGroupFromUrl } from './lib/invites';
import { loadKnownGroupIds, rememberGroupIds } from './lib/groupRegistry';
import { selectInitialGroup } from './lib/groupSelection.js';
import { CreateGroupModal, JoinGroupModal } from './GroupModals';
import { GroupOverview } from './GroupOverview';
import { GroupsPage, LedgerPage, ReputationPage } from './AccountPages';
import './BrandLogo.css';
import './Transactions.css';

type Page = 'overview' | 'groups' | 'ledger' | 'reputation';
const nav = [
  ['overview', 'Overview', LayoutDashboard],
  ['groups', 'My groups', Users],
  ['ledger', 'Activity', Activity],
  ['reputation', 'Reputation', ShieldCheck],
] as const;
const short = (value: string, start = 6) => value ? `${value.slice(0, start)}…${value.slice(-4)}` : '—';
const pageTitle: Record<Page, string> = { overview: 'Overview', groups: 'My groups', ledger: 'Activity', reputation: 'Reputation' };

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
  const [knownGroupIds, setKnownGroupIds] = useState<number[]>(() => loadKnownGroupIds(initialUrl.groupId));
  const initialGroupSelection = selectInitialGroup(initialUrl.groupId, knownGroupIds);
  const [activeGroupId, setActiveGroupId] = useState<number>(initialGroupSelection.activeGroupId ?? 0);
  const [hasActiveGroup, setHasActiveGroup] = useState(initialGroupSelection.hasActiveGroup);
  const [group, setGroup] = useState<ChainGroup | null>(null);
  const [knownGroups, setKnownGroups] = useState<ChainGroup[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupError, setGroupError] = useState('');
  const [reputation, setReputation] = useState<ChainReputation | null>(null);
  const [repError, setRepError] = useState('');
  const [repLoading, setRepLoading] = useState(false);
  const [memberReps, setMemberReps] = useState<Record<string, ChainReputation>>({});
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [historySource, setHistorySource] = useState<'live-rpc' | 'saved-cache' | 'empty'>('empty');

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
    if (!hasActiveGroup) {
      setGroup(null);
      setGroupError('');
      return;
    }
    let active = true;
    readTestnetGroup(activeGroupId)
      .then((value) => { if (active) { setGroup(value); setGroupError(''); } })
      .catch((error: unknown) => { if (active) { setGroup(null); setGroupError(error instanceof Error ? error.message : 'Could not read the group from Stellar Testnet.'); } });
    return () => { active = false; };
  }, [activeGroupId, hasActiveGroup]);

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
      setReputation(null);
      setRepError('');
      if (hasActiveGroup) void loadGroup(activeGroupId);
      notify(`Switched to wallet ${short(address, 5)}.`);
      return;
    }
    notify(onTestnet ? 'Freighter connected on Stellar Testnet.' : 'Switch Freighter to Stellar Testnet before signing.');
  }, [activeGroupId, hasActiveGroup, loadGroup, notify, wallet]);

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
    const previousIds = hasActiveGroup ? [activeGroupId] : [];
    setKnownGroupIds(rememberGroupIds(...previousIds, groupId));
    setActiveGroupId(groupId);
    setHasActiveGroup(true);
    const url = new URL(window.location.href);
    url.searchParams.set('group', String(groupId));
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.toString());
    void loadGroup(groupId);
  };

  const copyGroupInvite = async (groupId: number) => {
    try {
      await navigator.clipboard.writeText(buildInviteUrl(groupId));
      notify(`Invite link for Group #${groupId} copied.`);
    } catch {
      notify(`Share invite code: PW-${groupId}`);
    }
  };

  const isCurrentGroupMember = Boolean(wallet && group?.members.includes(wallet));
  const hasJoinedCurrentGroup = Boolean(wallet && group?.joined.includes(wallet));
  const canViewCurrentGroup = isCurrentGroupMember && hasJoinedCurrentGroup;
  const groupExplorer = import.meta.env.VITE_CONTRACT_ID
    ? `https://stellar.expert/explorer/testnet/contract/${import.meta.env.VITE_CONTRACT_ID}` : undefined;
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

        {page === 'overview' && (
          <GroupOverview
            group={group}
            activeGroupId={activeGroupId}
            hasActiveGroup={hasActiveGroup}
            groupError={groupError}
            wallet={wallet}
            isTestnet={isTestnet}
            nowSec={nowSec}
            memberReps={memberReps}
            historyEntries={historyEntries}
            historySource={historySource}
            onConnect={() => void connect()}
            onCreateGroup={() => setModal('create')}
            onJoinGroup={(groupId) => { setInvitePrefill(groupId === undefined ? null : `PW-${groupId}`); setModal('join'); }}
            onRefreshGroup={loadGroup}
            onNotify={notify}
            onCopyInvite={copyGroupInvite}
            onShowLedger={() => setPage('ledger')}
          />
        )}
        {page === 'groups' && <GroupsPage groups={myGroups} activeGroupId={activeGroupId} wallet={wallet} loading={groupsLoading} onSelect={switchGroup} />}
        {page === 'ledger' && <LedgerPage groupId={activeGroupId} canView={canViewCurrentGroup} wallet={wallet} isCurrentGroupMember={isCurrentGroupMember} entries={historyEntries} source={historySource} onConnect={() => void connect()} onJoin={(groupId) => { setInvitePrefill(`PW-${groupId}`); setModal('join'); }} />}
        {page === 'reputation' && <ReputationPage wallet={wallet} group={group} reputation={reputation} loading={repLoading} error={repError} onConnect={() => void connect()} />}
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
