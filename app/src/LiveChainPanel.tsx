import { ExternalLink } from 'lucide-react';
import type { ChainGroup } from './lib/contract';
import './LiveChainPanel.css';

export function LiveChainPanel({ group }: { group: ChainGroup }) {
  const nextRecipient = group.payoutOrder[group.currentCycle];
  return <section className="panel live-chain-panel">
    <div className="live-state"><span className="live-dot"/> LIVE ON STELLAR TESTNET</div>
    <div className="panel-header"><div><h2>{group.name}</h2><p>Group #{group.id} · {group.active ? 'Active' : 'Completed'} · read from Soroban RPC</p></div><span className="chain-badge">ON-CHAIN</span></div>
    <div className="live-chain-stats">
      <div><small>POOL THIS CYCLE</small><b>{(group.pool / 10_000_000).toFixed(2)} <em>XLM</em></b></div>
      <div><small>CONTRIBUTION</small><b>{(group.contribution / 10_000_000).toFixed(2)} <em>XLM / member</em></b></div>
      <div><small>MEMBERS JOINED</small><b>{group.joined.length} <em>/ {group.members.length}</em></b></div>
      <div><small>NEXT PAYOUT</small><b>{nextRecipient ? `${nextRecipient.slice(0, 8)}…` : 'Cycle complete'}<em>{group.active ? ` · Cycle ${group.currentCycle + 1}` : ''}</em></b></div>
    </div>
    <a href={`https://stellar.expert/explorer/testnet/contract/${import.meta.env.VITE_CONTRACT_ID}`} target="_blank" rel="noreferrer">View contract on Stellar Expert <ExternalLink size={13}/></a>
  </section>;
}
