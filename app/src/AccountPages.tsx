import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CircleCheck,
  ExternalLink,
  Plus,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { ChainGroup, ChainReputation } from './lib/contract';
import type { HistoryEntry } from './lib/history';
import { explorer } from './lib/stellar';

const xlm = (stroops: number) => `${(stroops / 10_000_000).toFixed(2)} XLM`;
const short = (value: string, start = 6) => value ? `${value.slice(0, start)}…${value.slice(-4)}` : '—';

type GroupsPageProps = {
  groups: ChainGroup[];
  activeGroupId: number;
  wallet: string;
  loading: boolean;
  onSelect: (groupId: number) => void;
};

export function GroupsPage({ groups, activeGroupId, wallet, loading, onSelect }: GroupsPageProps) {
  return (
    <section className="surface page-surface">
      <div className="section-heading"><div><p className="eyebrow">CONTRACT GROUPS</p><h2>Groups for the connected wallet</h2></div><span className="count-chip">{groups.length} groups</span></div>
      {groups.length ? <div className="group-listings">{groups.map((item) => {
        const joinedByWallet = Boolean(wallet && item.members.includes(wallet) && item.joined.includes(wallet));
        return <button className={`group-listing ${item.id === activeGroupId ? 'group-listing-selected' : ''}`} key={item.id} aria-current={item.id === activeGroupId ? 'page' : undefined} onClick={() => onSelect(item.id)}>
          <span className="group-symbol">{item.name.slice(0, 1) || 'P'}</span>
          <span className="group-listing-copy"><b>{item.name || `Group #${item.id}`}</b><small>{joinedByWallet ? `Group #${item.id} · ${item.joined.length}/${item.members.length} joined · ${xlm(item.contribution)} per cycle` : `Group #${item.id} · Invitation pending · Join to view group activity`}</small></span>
          <span className={`group-state ${item.active ? '' : 'group-state-done'}`}>{item.active ? <Radio size={14} /> : <CircleCheck size={14} />}{item.active ? 'Active' : 'Completed'}</span><ArrowRight className="group-arrow" size={17} />
        </button>;
      })}</div> : <p className="section-description">{!wallet ? 'Connect a wallet that has joined a PayWise group to see its group list.' : loading ? 'Loading groups from Stellar Testnet…' : 'No saved groups include this wallet address.'}</p>}
      <div className="honest-note"><ShieldCheck size={19} /><p><b>Connected to Stellar Testnet.</b><br />Creating, joining, and contributing submit real Soroban transactions signed with Freighter.</p></div>
    </section>
  );
}

type LedgerPageProps = {
  groupId: number;
  canView: boolean;
  wallet: string;
  isCurrentGroupMember: boolean;
  entries: HistoryEntry[];
  source: 'live-rpc' | 'saved-cache' | 'empty';
  onConnect: () => void;
  onJoin: (groupId: number) => void;
};

export function LedgerPage({ groupId, canView, wallet, isCurrentGroupMember, entries, source, onConnect, onJoin }: LedgerPageProps) {
  if (!canView) {
    return <section className="group-access-card"><span className="modal-mark"><ShieldAlert size={19} /></span><h2>{!wallet ? 'Connect and join to view activity' : isCurrentGroupMember ? 'Join this group to view activity' : 'Group activity is for joined members'}</h2><p>{!wallet ? 'Connect a wallet listed in this group and join it to view its contributions and transaction history.' : isCurrentGroupMember ? 'This wallet is listed for the group but has not joined yet. Join with this wallet to view contribution activity.' : 'Connect a wallet that has joined this group to view its contribution and payout history.'}</p>{!wallet && <button className="button button-primary" onClick={onConnect}><Wallet size={16} />Connect Freighter</button>}{wallet && isCurrentGroupMember && <button className="button button-primary" onClick={() => onJoin(groupId)}><Users size={16} />Join Group #{groupId}</button>}</section>;
  }
  return (
    <section className="surface page-surface ledger-surface">
      <div className="section-heading"><div><p className="eyebrow">GROUP #{groupId} · {source === 'live-rpc' ? 'LIVE EVENTS' : source === 'saved-cache' ? 'SAVED EVENTS' : 'NO EVENTS'}</p><h2>Confirmed testnet transactions</h2></div><span className="count-chip">{entries.length} records</span></div>
      <p className="section-description">{source === 'live-rpc' ? 'Contract events queried from Soroban RPC with Stellar Expert links.' : source === 'saved-cache' ? 'Events previously loaded in this browser. Each transaction remains verifiable on Stellar Expert.' : 'No on-chain events were returned by the current RPC query.'}</p>
      <div className="ledger-list">{entries.length ? entries.map((event, index) => <article className="ledger-row" key={`${event.kind}-${event.hash}-${index}`}><span className={`ledger-icon ${event.kind === 'Payout' ? 'ledger-payout' : ''}`}>{event.kind === 'Payout' ? <ArrowDownLeft size={17} /> : event.kind === 'Group created' ? <Plus size={17} /> : event.kind === 'Member joined' ? <Users size={17} /> : <ArrowUpRight size={17} />}</span><div className="ledger-copy"><b>{event.kind}<span> · </span>{event.member}</b><small>{event.note}{event.amount ? ` · ${event.amount}` : ''}</small><a href={explorer(event.hash)} target="_blank" rel="noreferrer">{short(event.hash, 12)} <ExternalLink size={13} /></a></div><span className="confirmed-tag"><CircleCheck size={14} /> Confirmed</span></article>) : <div className="empty-state">No on-chain events found for Group #{groupId} in the current RPC window.</div>}</div>
    </section>
  );
}

type ReputationPageProps = {
  wallet: string;
  group: ChainGroup | null;
  reputation: ChainReputation | null;
  loading: boolean;
  error: string;
  onConnect: () => void;
};

export function ReputationPage({ wallet, group, reputation, loading, error, onConnect }: ReputationPageProps) {
  return (
    <section className="surface reputation-surface">
      <div className="section-heading"><div><p className="eyebrow">ON-CHAIN MEMBER RECORD</p><h2>Your reputation</h2></div><ShieldCheck size={25} className="rep-shield" /></div>
      {!wallet ? <div className="reputation-empty"><div className="empty-icon"><Wallet size={23} /></div><h3>Connect your wallet to check your record</h3><p>PayWise reads the reputation score for your public address from the contract. Your wallet must be a member of the selected group.</p><button className="button button-primary" onClick={onConnect}><Wallet size={17} />Connect wallet</button></div> : !group?.members.includes(wallet) ? <div className="reputation-empty"><div className="empty-icon"><Users size={23} /></div><h3>This wallet is not a member of Group #{group?.id ?? 0}</h3><p>Reputation is available for member addresses recorded by the PayWise contract.</p></div> : loading ? <div className="loading-card"><span className="spinner" />Reading reputation from Soroban RPC…</div> : error ? <div className="notice-card error-card"><b>Reputation could not be loaded</b><p>{error}</p></div> : reputation && <><div className="rep-score"><span>REPUTATION SCORE</span><b>{reputation.score}<small> points</small></b><p>Read from the contract for <code>{short(wallet, 9)}</code></p></div><div className="rep-breakdown"><div><span>On-time contributions</span><b>{reputation.onTime}</b></div><div><span>Late contributions</span><b>{reputation.late}</b></div><div><span>Defaults</span><b>{reputation.defaults}</b></div></div></>}
    </section>
  );
}
