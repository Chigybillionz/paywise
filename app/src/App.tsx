import { useEffect, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, Check, ChevronRight, CircleCheck, CircleHelp, Clock3, Database, ExternalLink, Globe2, LayoutDashboard, Link2, Plus, Radio, ShieldCheck, UserRoundX, Users, Wallet, X } from 'lucide-react';
import { connectFreighter } from './lib/wallet';
import { readTestnetGroup, readTestnetReputation, type ChainGroup, type ChainReputation } from './lib/contract';
import { explorer } from './lib/stellar';
import { testnetHistory } from './lib/history';
import './BrandLogo.css';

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

function App() {
  const [page, setPage] = useState<Page>('overview');
  const [wallet, setWallet] = useState('');
  const [isTestnet, setIsTestnet] = useState(false);
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState<'create' | 'join' | null>(null);
  const [group, setGroup] = useState<ChainGroup | null>(null);
  const [groupError, setGroupError] = useState('');
  const [reputation, setReputation] = useState<ChainReputation | null>(null);
  const [repError, setRepError] = useState('');
  const [repLoading, setRepLoading] = useState(false);

  useEffect(() => {
    let active = true;
    readTestnetGroup().then((value) => { if (active) setGroup(value); })
      .catch((error: unknown) => { if (active) setGroupError(error instanceof Error ? error.message : 'Could not read the group from Stellar Testnet.'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!wallet || !group?.members.includes(wallet)) { setReputation(null); setRepError(''); return; }
    let active = true;
    setRepLoading(true);
    readTestnetReputation(wallet).then((value) => { if (active) setReputation(value); })
      .catch((error: unknown) => { if (active) setRepError(error instanceof Error ? error.message : 'Could not read your reputation.'); })
      .finally(() => { if (active) setRepLoading(false); });
    return () => { active = false; };
  }, [wallet, group]);

  const notify = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 4500);
  };
  const connect = async () => {
    try {
      const result = await connectFreighter();
      setWallet(result.address);
      setIsTestnet(result.isTestnet);
      notify(result.isTestnet ? 'Freighter connected on Stellar Testnet.' : `Wallet connected${result.network ? ` on ${result.network}` : ''}. Switch Freighter to Stellar Testnet.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not connect Freighter.'); }
  };

  const joined = group?.joined ?? [];
  const paid = group?.paidThisCycle ?? [];
  const nextRecipient = group?.payoutOrder[group.currentCycle];
  const groupExplorer = import.meta.env.VITE_CONTRACT_ID
    ? `https://stellar.expert/explorer/testnet/contract/${import.meta.env.VITE_CONTRACT_ID}` : undefined;

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#overview" onClick={(event) => { event.preventDefault(); setPage('overview'); }}><img className="brand-logo" src="/paywise-logo.svg" alt="PayWise" /></a>
      <div className="workspace-card"><span className="workspace-avatar">P</span><span><b>PayWise workspace</b><small>Stellar Testnet</small></span><span className="workspace-status" /></div>
      <p className="nav-label">WORKSPACE</p>
      <nav className="side-nav" aria-label="Main navigation">{nav.map(([id, label, Icon]) => <button key={id} className={`nav-item ${page === id ? 'selected' : ''}`} onClick={() => setPage(id)}><Icon size={18} /><span>{label}</span>{id === 'groups' && group && <small className="nav-count">{group.active ? 1 : 0}</small>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="guide-card"><CircleHelp size={19} /><b>New to Ajo?</b><p>Members contribute together, then take turns receiving the pool.</p><button onClick={() => notify('Ajo and Esusu are rotating savings circles. PayWise records group activity on Stellar.')}>How it works <ArrowRight size={14} /></button></div>
        <div className="profile-row"><span className="profile-avatar">{wallet ? wallet.slice(0, 2) : '·'}</span><span><b>{wallet ? 'Connected wallet' : 'Wallet not connected'}</b><small>{wallet ? short(wallet, 5) : 'Connect to see your member data'}</small></span></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><b>{pageTitle[page]}</b></div><div className="topbar-actions"><span className="network-pill" aria-label="Stellar Testnet"><Globe2 size={16} /><span>Stellar Testnet</span></span>{wallet ? <button className="wallet-button wallet-connected" onClick={() => notify(`${wallet} · ${isTestnet ? 'Stellar Testnet' : 'Check wallet network'}`)}><i />{short(wallet, 5)}</button> : <button className="wallet-button" onClick={connect}><Wallet size={17} />Connect wallet</button>}</div></header>
      <div className="content-wrap">
        <div className="page-heading"><div><p className="eyebrow">AJO, WITH EVERY MOVE ACCOUNTED FOR</p><h1>{page === 'overview' ? 'Your savings circle' : page === 'groups' ? 'Your groups' : page === 'ledger' ? 'Activity record' : 'Your reputation'}</h1><p className="page-intro">{page === 'overview' ? 'See the live status of your group on Stellar Testnet.' : page === 'groups' ? 'Groups read directly from the PayWise contract.' : page === 'ledger' ? 'Confirmed transactions from the completed testnet cycle.' : 'Reputation data comes from the contract for your connected member wallet.'}</p></div><div className="heading-actions"><button className="button button-light" onClick={() => setModal('create')}><Plus size={17} />Create group</button><button className="button button-primary" onClick={() => setModal('join')}><Link2 size={17} />Join with code</button></div></div>

        {page === 'overview' && <>
          {groupError && <section className="notice-card error-card"><b>Could not load the testnet group</b><p>{groupError}</p><button className="button button-light" onClick={() => { setGroupError(''); readTestnetGroup().then(setGroup).catch((error: unknown) => setGroupError(error instanceof Error ? error.message : 'Request failed.')); }}>Try again</button></section>}
          {!group && !groupError && <section className="loading-card"><span className="spinner" />Reading group #0 from Stellar Testnet…</section>}
          {group && <>
            <section className="live-card">
              <div className="live-card-top"><div><p className="eyebrow live-eyebrow"><Radio size={14} aria-hidden="true" /> LIVE CONTRACT DATA</p><h2>{group.name || `Group #${group.id}`}</h2><p className="live-subtitle">Group #{group.id} <span>·</span> {group.active ? 'Active' : 'Completed'} <span>·</span> Soroban RPC</p></div><span className="chain-badge"><ShieldCheck size={14} aria-hidden="true" /> ON-CHAIN</span></div>
              <div className="metrics-grid">
                <div className="metric metric-pool"><span>Current pool</span><b>{xlm(group.pool)}</b><small>Cycle {group.currentCycle + 1}</small></div>
                <div className="metric"><span>Contribution</span><b>{xlm(group.contribution)}</b><small>Per member / cycle</small></div>
                <div className="metric"><span>Members joined</span><b>{joined.length}<small className="metric-total"> / {group.members.length}</small></b><small>Group capacity</small></div>
                <div className="metric metric-next"><span>Next payout</span><b>{nextRecipient ? short(nextRecipient, 6) : 'Cycle complete'}</b><small>{group.active ? `Cycle ${group.currentCycle + 1}` : 'Group inactive'}</small></div>
              </div>
              <div className="live-card-foot"><span><Database size={14} aria-hidden="true" /> Values read from the contract</span>{groupExplorer && <a href={groupExplorer} target="_blank" rel="noreferrer">View contract <ExternalLink size={14} /></a>}</div>
            </section>

            <div className="overview-grid">
              <section className="surface members-card"><div className="section-heading"><div><p className="eyebrow">GROUP MEMBERS</p><h2>Contribution status</h2></div><span className="count-chip">{paid.length} / {joined.length} paid this cycle</span></div>
                {group.members.length ? <div className="member-list">{group.members.map((address, index) => {
                  const isJoined = joined.includes(address); const isPaid = paid.includes(address);
                  return <div className="member-row" key={address}><span className={`member-number ${isPaid ? 'member-paid' : ''}`}>{isPaid ? <Check size={15} /> : index + 1}</span><span className="member-details"><b>{wallet === address ? 'You' : `Member ${index + 1}`}{wallet === address && <em>YOU</em>}</b><small>{short(address, 8)}</small></span><span className={`member-status ${isPaid ? 'status-paid' : isJoined ? 'status-waiting' : 'status-unjoined'}`}>{isPaid ? <CircleCheck size={15} /> : isJoined ? <Clock3 size={15} /> : <UserRoundX size={15} />}{isPaid ? 'Paid' : isJoined ? 'Awaiting payment' : 'Not joined'}</span></div>;
                })}</div> : <div className="empty-state">No members have been added to this group yet.</div>}
                <div className="member-card-foot"><span>Next in payout order</span><b>{nextRecipient ? `Member ${(group.payoutOrder.indexOf(nextRecipient) + 1) || group.currentCycle + 1} · ${short(nextRecipient, 6)}` : 'No recipient scheduled'}</b></div>
              </section>
              <section className="surface cycle-card"><div className="section-heading"><div><p className="eyebrow">ROTATION</p><h2>How the cycle works</h2></div><span className="cycle-index">{String(group.currentCycle + 1).padStart(2, '0')}<small> / {String(group.payoutOrder.length).padStart(2, '0')}</small></span></div>
                <div className="rotation-list">{group.payoutOrder.map((address, index) => <div className={`rotation-item ${index < group.currentCycle ? 'rotation-done' : index === group.currentCycle ? 'rotation-current' : ''}`} key={`${address}-${index}`}><span>{index < group.currentCycle ? <Check size={13} /> : index + 1}</span><div><b>{wallet === address ? 'You' : `Member ${group.members.indexOf(address) + 1}`}</b><small>{short(address, 6)}</small></div>{index === group.currentCycle && <em>NEXT</em>}</div>)}</div>
                <p className="cycle-explainer">The payout order is set for this group. Member names are not stored on-chain.</p>
              </section>
            </div>
            <section className="surface recent-card"><div className="section-heading"><div><p className="eyebrow">VERIFIED TESTNET HISTORY</p><h2>First completed cycle</h2></div><button className="inline-link" onClick={() => setPage('ledger')}>Full activity <ArrowRight size={15} /></button></div><p className="section-description">These are confirmed transactions from cycle 1. Current cycle status above is read live from the contract.</p><div className="recent-events">{testnetHistory.slice(0, 3).map((event, index) => <div className="recent-event" key={`${event.kind}-${event.hash}-${index}`}><span className={`event-mark ${event.kind === 'Payout' ? 'event-payout' : ''}`}>{event.kind === 'Payout' ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}</span><span className="event-copy"><b>{event.kind} · {event.member}</b><small>{event.note}</small></span><b className="event-amount">{event.amount ?? ''}</b><a className="event-open" href={explorer(event.hash)} target="_blank" rel="noreferrer" aria-label="Open transaction in Stellar Expert"><ExternalLink size={15} /></a></div>)}</div></section>
          </>}
        </>}

        {page === 'groups' && <section className="surface page-surface"><div className="section-heading"><div><p className="eyebrow">CONTRACT GROUPS</p><h2>Groups on this deployment</h2></div></div>{group ? <button className="group-listing" onClick={() => setPage('overview')}><span className="group-symbol">{group.name.slice(0, 1) || 'P'}</span><span className="group-listing-copy"><b>{group.name || `Group #${group.id}`}</b><small>Group #{group.id} · {group.members.length} places · {xlm(group.contribution)} per cycle</small></span><span className={`group-state ${group.active ? '' : 'group-state-done'}`}>{group.active ? <Radio size={14} /> : <CircleCheck size={14} />}{group.active ? 'Active' : 'Completed'}</span><ArrowRight className="group-arrow" size={17} /></button> : <p className="section-description">{groupError || 'Loading the group from Stellar Testnet…'}</p>}<div className="honest-note"><ShieldCheck size={19} /><p><b>Only verified groups appear here.</b><br />Creating and joining groups from this screen are preview flows; they do not submit a contract transaction yet.</p></div></section>}

        {page === 'ledger' && <section className="surface page-surface ledger-surface"><div className="section-heading"><div><p className="eyebrow">GROUP #0 · CYCLE 1</p><h2>Confirmed testnet transactions</h2></div><span className="count-chip">{testnetHistory.length} records</span></div><p className="section-description">Transactions from the first completed cycle. Each entry links to Stellar Expert; the payout and Member 4 contribution share one transaction.</p><div className="ledger-list">{testnetHistory.map((event, index) => <article className="ledger-row" key={`${event.kind}-${event.hash}-${index}`}><span className={`ledger-icon ${event.kind === 'Payout' ? 'ledger-payout' : ''}`}>{event.kind === 'Payout' ? <ArrowDownLeft size={17} /> : event.kind === 'Group created' ? <Plus size={17} /> : event.kind === 'Member joined' ? <Users size={17} /> : <ArrowUpRight size={17} />}</span><div className="ledger-copy"><b>{event.kind}<span> · </span>{event.member}</b><small>{event.note}{event.amount ? ` · ${event.amount}` : ''}</small><a href={explorer(event.hash)} target="_blank" rel="noreferrer">{short(event.hash, 12)} <ExternalLink size={13} /></a></div><span className="confirmed-tag"><CircleCheck size={14} /> Confirmed</span></article>)}</div></section>}

        {page === 'reputation' && <section className="surface reputation-surface"><div className="section-heading"><div><p className="eyebrow">ON-CHAIN MEMBER RECORD</p><h2>Your reputation</h2></div><ShieldCheck size={25} className="rep-shield" /></div>{!wallet ? <div className="reputation-empty"><div className="empty-icon"><Wallet size={23} /></div><h3>Connect your wallet to check your record</h3><p>PayWise reads the reputation score for your public address from the contract. Your wallet must be a member of group #0.</p><button className="button button-primary" onClick={connect}><Wallet size={17} />Connect wallet</button></div> : !group?.members.includes(wallet) ? <div className="reputation-empty"><div className="empty-icon"><Users size={23} /></div><h3>This wallet is not a member of group #0</h3><p>Reputation is available for member addresses recorded by the PayWise contract.</p></div> : repLoading ? <div className="loading-card"><span className="spinner" />Reading reputation from Soroban RPC…</div> : repError ? <div className="notice-card error-card"><b>Reputation could not be loaded</b><p>{repError}</p></div> : reputation && <><div className="rep-score"><span>REPUTATION SCORE</span><b>{reputation.score}<small> points</small></b><p>Read from the contract for <code>{short(wallet, 9)}</code></p></div><div className="rep-breakdown"><div><span>On-time contributions</span><b>{reputation.onTime}</b></div><div><span>Late contributions</span><b>{reputation.late}</b></div><div><span>Defaults</span><b>{reputation.defaults}</b></div></div></>}</section>}

        <footer className="app-footer"><img src="/paywise-logo.svg" alt="PayWise" /><span>Ajo without the runaway collector.</span><a href={groupExplorer} target="_blank" rel="noreferrer">Stellar Testnet <ExternalLink size={13} /></a></footer>
      </div>
    </main>

    <nav className="mobile-nav" aria-label="Main navigation">{nav.map(([id, label, Icon]) => <button key={id} className={page === id ? 'mobile-nav-active' : ''} onClick={() => setPage(id)}><Icon size={19} /><span>{label === 'Reputation' ? 'Trust' : label}</span></button>)}</nav>
    {notice && <div role="status" className="toast"><ShieldCheck size={18} /><span>{notice}</span><button aria-label="Dismiss" onClick={() => setNotice('')}><X size={16} /></button></div>}
    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="preview-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={() => setModal(null)} aria-label="Close"><X size={19} /></button><span className="modal-mark">{modal === 'create' ? <Plus size={21} /> : <Link2 size={21} />}</span><p className="eyebrow">{modal === 'create' ? 'CREATE A GROUP' : 'JOIN A GROUP'}</p><h2 id="modal-title">{modal === 'create' ? 'Set up your Ajo' : 'Join with an invite code'}</h2><p className="modal-description">{modal === 'create' ? 'Choose a group name, contribution, and cycle length. Review the rules before inviting members.' : 'Enter the invite code shared by your group organiser to review the group details.'}</p>{modal === 'create' ? <><label className="field-label">Group name<input placeholder="e.g. Friday Ajo" /></label><div className="form-fields"><label className="field-label">Contribution<input inputMode="decimal" placeholder="10 XLM" /></label><label className="field-label">Cycle length<select defaultValue="7"><option value="7">Every week</option><option value="14">Every two weeks</option><option value="30">Every month</option></select></label></div></> : <label className="field-label">Invite code<input placeholder="Paste your group code" /></label>}<div className="preview-note"><ShieldCheck size={18} /><span><b>Preview only</b><br />This flow is not wired to submit a transaction. No wallet approval or on-chain change will occur.</span></div><button className="button button-primary modal-action" onClick={() => setModal(null)}>Got it <ArrowRight size={16} /></button></section></div>}
  </div>;
}

export default App;
