export type HistoryKind = 'Payout' | 'Contribution' | 'Member joined' | 'Group created';
export type HistoryEntry = {
  kind: HistoryKind;
  member: string;
  amount?: string;
  note: string;
  hash: string;
};

// Confirmed testnet transactions for group 0, collected from the completed first cycle.
export const testnetHistory: HistoryEntry[] = [
  { kind:'Payout', member:'Member 1', amount:'40 XLM', note:'Automatic payout · Cycle 1', hash:'b2ac4fa7705f48bde5e27401184e1a67212deb503caf9351c54bf6e9e967c4d7' },
  { kind:'Contribution', member:'Member 4', amount:'10 XLM', note:'Cycle 1 · triggered payout', hash:'b2ac4fa7705f48bde5e27401184e1a67212deb503caf9351c54bf6e9e967c4d7' },
  { kind:'Contribution', member:'Member 3', amount:'10 XLM', note:'Cycle 1', hash:'e5f4c2dde7f1f0bdaa4ace273ceea7287bb8b1b625fc322d41b97910f3f999bf' },
  { kind:'Contribution', member:'Member 2', amount:'10 XLM', note:'Cycle 1', hash:'ebe09477e98f36d5d2fd763b65060d4569785d3778d5205923389ac24e08bacd' },
  { kind:'Contribution', member:'Member 1', amount:'10 XLM', note:'Cycle 1', hash:'c4339d15931721b5efbdfe01509afe37fe5e12454fe771063c8c740a3439bcdb' },
  { kind:'Member joined', member:'Member 4', note:'Group setup', hash:'9f4d11939cd35cbc866e0005a4046600f80b9d55fd1b332b4f5794cbbf929e2d' },
  { kind:'Member joined', member:'Member 3', note:'Group setup', hash:'83499fd46b50d84b02737d9173c630d9d7956f1576c35366fadcc8e3ef961cf4' },
  { kind:'Member joined', member:'Member 2', note:'Group setup', hash:'dcc35859dabb4a0fc0ebe1ece3b97db8d160afd640496619f3248382c4a3b3fc' },
  { kind:'Member joined', member:'Member 1', note:'Group setup', hash:'e7e588641e6cd339b231c183a36f4f6840caf38fd0609a821898d844b0994192' },
  { kind:'Group created', member:'Organiser', note:'PayWise test cycle 1 · 4 members', hash:'1d234c4281930760e16acc4a16a5815cabcc29b52a9dfcb5df7ff745d71bbc8f' },
];
