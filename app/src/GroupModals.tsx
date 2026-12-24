import { useEffect, useMemo, useState } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Plus,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import {
  createGroupOnChain,
  joinGroupOnChain,
  readTestnetGroup,
  type ChainGroup,
  type TxPhase,
} from './lib/contract';
import { buildInviteUrl, parseInviteCode, txPhaseLabel } from './lib/invites';
import { explorer } from './lib/stellar';

const short = (value: string, start = 6) => (value ? `${value.slice(0, start)}…${value.slice(-4)}` : '—');
const xlm = (stroops: number) => `${(stroops / 10_000_000).toFixed(2)} XLM`;

function parseAddresses(raw: string): { valid: string[]; invalid: string[]; duplicates: string[] } {
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  const duplicates: string[] = [];
  for (const addr of parts) {
    if (seen.has(addr)) {
      duplicates.push(addr);
      continue;
    }
    seen.add(addr);
    if (StrKey.isValidEd25519PublicKey(addr)) valid.push(addr);
    else invalid.push(addr);
  }
  return { valid, invalid, duplicates };
}

type CreateProps = {
  wallet: string;
  isTestnet: boolean;
  onConnect: () => Promise<void>;
  onClose: () => void;
  onCreated: (groupId: number) => void;
  onNotify: (msg: string) => void;
};

export function CreateGroupModal({ wallet, isTestnet, onConnect, onClose, onCreated, onNotify }: CreateProps) {
  const [name, setName] = useState('');
  const [contribution, setContribution] = useState('10');
  const [cycleDays, setCycleDays] = useState('7');
  const [graceDays, setGraceDays] = useState('2');
  const [membersInput, setMembersInput] = useState(wallet ? `${wallet}\n` : '');
  const [payoutOrder, setPayoutOrder] = useState<string[]>([]);

  const [phase, setPhase] = useState<TxPhase | null>(null);
  const [txError, setTxError] = useState('');
  const [created, setCreated] = useState<{ groupId: number; hash: string } | null>(null);

  useEffect(() => {
    if (wallet && !membersInput.trim()) {
      setMembersInput(`${wallet}\n`);
    }
  }, [wallet, membersInput]);

  const { valid: parsedMembers, invalid: invalidAddresses, duplicates } = useMemo(
    () => parseAddresses(membersInput),
    [membersInput],
  );

  useEffect(() => {
    setPayoutOrder((prev) => {
      const kept = prev.filter((addr) => parsedMembers.includes(addr));
      const added = parsedMembers.filter((addr) => !kept.includes(addr));
      return [...kept, ...added];
    });
  }, [parsedMembers]);

  const moveOrder = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= payoutOrder.length) return;
    setPayoutOrder((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const contributionNum = Number(contribution);
  const walletIncluded = Boolean(wallet && parsedMembers.includes(wallet));
  const disabledReason = !wallet
    ? 'Connect your Freighter wallet first.'
    : !isTestnet
      ? 'Switch Freighter to Stellar Testnet.'
      : !name.trim()
        ? 'Enter a group name.'
        : !Number.isFinite(contributionNum) || contributionNum <= 0
          ? 'Enter a contribution amount greater than 0.'
          : invalidAddresses.length > 0
            ? `Invalid Stellar address: ${short(invalidAddresses[0], 6)}`
            : parsedMembers.length < 2
              ? `Need at least 2 unique member addresses (currently ${parsedMembers.length}).`
              : parsedMembers.length > 12
                ? `Maximum 12 members allowed (currently ${parsedMembers.length}).`
                : !walletIncluded
                  ? `Include your connected wallet (${short(wallet)}) in the member list.`
                  : '';

  const canSubmit =
    !phase &&
    !disabledReason &&
    name.trim().length <= 64 &&
    payoutOrder.length === parsedMembers.length;

  const submit = async () => {
    setTxError('');
    try {
      const result = await createGroupOnChain({
        organiser: wallet,
        name: name.trim(),
        contributionXlm: contributionNum,
        cycleDays: Number(cycleDays),
        graceDays: Number(graceDays),
        members: parsedMembers,
        payoutOrder,
        onStatus: setPhase,
      });
      setCreated(result);
      setPhase(null);
      onCreated(result.groupId);
    } catch (error) {
      setPhase(null);
      setTxError(error instanceof Error ? error.message : 'Could not create group on Stellar Testnet.');
    }
  };

  const copyInvite = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(buildInviteUrl(created.groupId));
      onNotify(`Invite link for Group #${created.groupId} copied.`);
    } catch {
      onNotify(`Share invite code: PW-${created.groupId}`);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !phase) onClose(); }}>
      <section className="preview-modal" role="dialog" aria-modal="true" aria-labelledby="create-modal-title">
        <button className="modal-close" onClick={onClose} disabled={Boolean(phase)} aria-label="Close">
          <X size={19} />
        </button>
        <span className="modal-mark"><Plus size={21} /></span>
        <p className="eyebrow">CREATE ON STELLAR TESTNET</p>
        <h2 id="create-modal-title">Set up your Ajo</h2>
        <p className="modal-description">
          Define group terms and verify the fixed payout order before signing with Freighter.
        </p>

        {!wallet ? (
          <div className="tx-banner tx-banner-error">
            <Wallet size={17} />
            <div>
              <strong>Connect Freighter first.</strong> Your connected address acts as the group organiser.
              <div className="tx-actions-row">
                <button className="button button-primary" onClick={onConnect}><Wallet size={16} />Connect Freighter</button>
              </div>
            </div>
          </div>
        ) : !isTestnet ? (
          <div className="tx-banner tx-banner-error">
            <ShieldAlert size={17} />
            <span>Switch Freighter to <strong>Stellar Testnet</strong> and reconnect before creating a group.</span>
          </div>
        ) : null}

        {created ? (
          <div className="tx-banner tx-banner-success">
            <CheckCircle2 size={18} />
            <div>
              <strong>Group #{created.groupId} created on-chain!</strong>
              <div>
                Invite code: <code>PW-{created.groupId}</code>{' '}
                · <a href={explorer(created.hash)} target="_blank" rel="noreferrer">View tx <ExternalLink size={12} /></a>
              </div>
              <div className="tx-actions-row">
                <button className="button button-light" onClick={copyInvite}><Copy size={15} />Copy invite link</button>
                <button className="button button-primary" onClick={onClose}>Open group <ArrowRight size={15} /></button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <label className="field-label">
              Group name
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder="e.g. Friday Ajo" disabled={Boolean(phase)} />
            </label>
            <div className="form-fields">
              <label className="field-label">
                Contribution (XLM)
                <input inputMode="decimal" value={contribution} onChange={(e) => setContribution(e.target.value)} placeholder="10" disabled={Boolean(phase)} />
              </label>
              <label className="field-label">
                Cycle length
                <select value={cycleDays} onChange={(e) => setCycleDays(e.target.value)} disabled={Boolean(phase)}>
                  <option value="1">1 day (fast test)</option>
                  <option value="7">Every week (7 days)</option>
                  <option value="14">Every two weeks (14 days)</option>
                  <option value="30">Every month (30 days)</option>
                </select>
              </label>
            </div>
            <label className="field-label">
              Grace period before default settlement
              <select value={graceDays} onChange={(e) => setGraceDays(e.target.value)} disabled={Boolean(phase)}>
                <option value="0">No grace period (0 days)</option>
                <option value="1">1 day</option>
                <option value="2">2 days</option>
                <option value="3">3 days</option>
                <option value="7">7 days</option>
              </select>
            </label>

            <label className="field-label">
              Member Stellar addresses (2–12, one per line or comma-separated)
              <textarea
                className="field-textarea"
                value={membersInput}
                onChange={(e) => setMembersInput(e.target.value)}
                placeholder="Paste 2 to 12 Stellar Testnet public keys (G...)"
                disabled={Boolean(phase)}
              />
            </label>

            {invalidAddresses.length > 0 && (
              <div className="tx-banner tx-banner-error">
                <ShieldAlert size={16} />
                <span>Invalid Stellar address: <code>{invalidAddresses[0]}</code></span>
              </div>
            )}
            {wallet && parsedMembers.length > 0 && !walletIncluded && (
              <div className="tx-banner tx-banner-error">
                <ShieldAlert size={16} />
                <span>Your connected wallet (<code>{short(wallet)}</code>) must be included in the member list.</span>
              </div>
            )}

            <div className="payout-preview-box">
              <header>
                <span>FIXED PAYOUT ORDER ({payoutOrder.length} members)</span>
                <span>Locked on-chain</span>
              </header>
              {payoutOrder.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12, color: '#5c6b61' }}>
                  Add at least 2 valid Stellar addresses above to preview and order payouts.
                </p>
              ) : (
                <div className="payout-order-list">
                  {payoutOrder.map((addr, idx) => (
                    <div className="payout-order-row" key={addr}>
                      <span>
                        <strong>Cycle {idx + 1}:</strong> <code>{short(addr, 8)}</code>
                        {addr === wallet ? ' (You)' : ''}
                      </span>
                      <span className="payout-order-controls">
                        <button type="button" onClick={() => moveOrder(idx, -1)} disabled={idx === 0 || Boolean(phase)} aria-label="Move up">
                          <ArrowUp size={13} />
                        </button>
                        <button type="button" onClick={() => moveOrder(idx, 1)} disabled={idx === payoutOrder.length - 1 || Boolean(phase)} aria-label="Move down">
                          <ArrowDown size={13} />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {phase && (
              <div className="tx-banner tx-banner-pending">
                <span className="spinner" />
                <span>{txPhaseLabel(phase)}</span>
              </div>
            )}

            {txError && (
              <div className="tx-banner tx-banner-error">
                <ShieldAlert size={17} />
                <span>{txError}</span>
              </div>
            )}

            {duplicates.length > 0 && (
              <div className="tx-banner tx-banner-error">
                <ShieldAlert size={17} />
                <span>Duplicate address ignored ({short(duplicates[0], 6)}). Each member must be a different Stellar address.</span>
              </div>
            )}

            {disabledReason && !phase && !duplicates.length && (
              <div className="tx-banner tx-banner-error">
                <ShieldAlert size={17} />
                <span>{disabledReason}</span>
              </div>
            )}

            <button className="button button-primary modal-action" disabled={!canSubmit} onClick={submit}>
              {phase ? 'Processing…' : 'Create group & sign'} <ArrowRight size={16} />
            </button>
          </>
        )}
      </section>
    </div>
  );
}

type JoinProps = {
  wallet: string;
  isTestnet: boolean;
  initialInviteCode?: string | null;
  onConnect: () => Promise<void>;
  onClose: () => void;
  onJoined: (groupId: number) => void;
};

export function JoinGroupModal({ wallet, isTestnet, initialInviteCode, onConnect, onClose, onJoined }: JoinProps) {
  const [codeInput, setCodeInput] = useState(initialInviteCode ?? '');
  const [preview, setPreview] = useState<ChainGroup | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [lookingUp, setLookingUp] = useState(false);

  const [phase, setPhase] = useState<TxPhase | null>(null);
  const [txError, setTxError] = useState('');
  const [joinedHash, setJoinedHash] = useState('');

  const parsedGroupId = useMemo(() => parseInviteCode(codeInput), [codeInput]);

  useEffect(() => {
    if (parsedGroupId === null) {
      setPreview(null);
      setLookupError('');
      return;
    }
    let active = true;
    setLookingUp(true);
    setLookupError('');
    readTestnetGroup(parsedGroupId)
      .then((g) => { if (active) setPreview(g); })
      .catch((err: unknown) => {
        if (active) {
          setPreview(null);
          setLookupError(err instanceof Error ? err.message : 'Could not load that group.');
        }
      })
      .finally(() => { if (active) setLookingUp(false); });
    return () => { active = false; };
  }, [parsedGroupId]);

  const isMember = Boolean(wallet && preview?.members.includes(wallet));
  const alreadyJoined = Boolean(wallet && preview?.joined.includes(wallet));
  const canJoin = Boolean(wallet && isTestnet && preview && preview.active && isMember && !alreadyJoined && !phase && !joinedHash);

  const submitJoin = async () => {
    if (parsedGroupId === null) return;
    setTxError('');
    try {
      const res = await joinGroupOnChain({
        member: wallet,
        groupId: parsedGroupId,
        onStatus: setPhase,
      });
      setPhase(null);
      setJoinedHash(res.hash);
      onJoined(parsedGroupId);
      setLookingUp(true);
      setLookupError('');
      try {
        const refreshed = await readTestnetGroup(parsedGroupId);
        setPreview(refreshed);
      } catch {
        setLookupError('Joined on-chain, but the member count could not be refreshed. Reopen the invite to verify it.');
      } finally {
        setLookingUp(false);
      }
    } catch (error) {
      setPhase(null);
      setTxError(error instanceof Error ? error.message : 'Could not join group on Stellar Testnet.');
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !phase) onClose(); }}>
      <section className="preview-modal" role="dialog" aria-modal="true" aria-labelledby="join-modal-title">
        <button className="modal-close" onClick={onClose} disabled={Boolean(phase)} aria-label="Close">
          <X size={19} />
        </button>
        <span className="modal-mark"><Link2 size={21} /></span>
        <p className="eyebrow">JOIN ON STELLAR TESTNET</p>
        <h2 id="join-modal-title">Join with an invite code</h2>
        <p className="modal-description">
          Paste the invite link or code (e.g. <code>PW-0</code> or <code>0</code>) shared by your organiser. Joining locks a 1× contribution deposit.
        </p>

        <label className="field-label">
          Invite code or link
          <input
            value={codeInput}
            onChange={(e) => { setCodeInput(e.target.value); setJoinedHash(''); setTxError(''); }}
            placeholder="PW-0 or https://..."
            disabled={Boolean(phase)}
          />
        </label>

        {!wallet ? (
          <div className="tx-banner tx-banner-error">
            <Wallet size={17} />
            <div>
              <strong>Connect Freighter</strong> to verify your eligibility and sign.
              <div className="tx-actions-row">
                <button className="button button-primary" onClick={onConnect}><Wallet size={16} />Connect Freighter</button>
              </div>
            </div>
          </div>
        ) : !isTestnet ? (
          <div className="tx-banner tx-banner-error">
            <ShieldAlert size={17} />
            <span>Switch Freighter to <strong>Stellar Testnet</strong> before joining.</span>
          </div>
        ) : null}

        {lookingUp && (
          <div className="tx-banner tx-banner-pending">
            <span className="spinner" />
            <span>Loading Group #{parsedGroupId} from Stellar Testnet…</span>
          </div>
        )}

        {lookupError && (
          <div className="tx-banner tx-banner-error">
            <ShieldAlert size={16} />
            <span>{lookupError}</span>
          </div>
        )}

        {preview && wallet && isMember && (
          <div className="join-preview-card">
            <h3>{preview.name || `Group #${preview.id}`}</h3>
            <div className="join-preview-meta">
              <span>Contribution: <strong>{xlm(preview.contribution)}</strong></span>
              <span>Deposit to lock: <strong>{xlm(preview.contribution)}</strong></span>
              <span>Joined: <strong>{preview.joined.length} / {preview.members.length}</strong></span>
              <span>Status: <strong>{preview.active ? 'Active' : 'Closed'}</strong></span>
            </div>
            {wallet && alreadyJoined && (
              <p style={{ margin: '10px 0 0', color: '#065f46', fontSize: 12 }}>
                You have already joined this group.
              </p>
            )}
          </div>
        )}

        {preview && wallet && !isMember && (
          <div className="tx-banner tx-banner-error">
            <ShieldAlert size={16} />
            <span>This wallet address is not on the group member list. Group contribution details are hidden.</span>
          </div>
        )}

        {phase && (
          <div className="tx-banner tx-banner-pending">
            <span className="spinner" />
            <span>{txPhaseLabel(phase)}</span>
          </div>
        )}

        {txError && (
          <div className="tx-banner tx-banner-error">
            <ShieldAlert size={17} />
            <span>{txError}</span>
          </div>
        )}

        {joinedHash ? (
          <div className="tx-banner tx-banner-success">
            <CheckCircle2 size={18} />
            <div>
              <strong>Joined Group #{parsedGroupId} on-chain!</strong>{' '}
              <a href={explorer(joinedHash)} target="_blank" rel="noreferrer">View tx <ExternalLink size={12} /></a>
              <div className="tx-actions-row">
                <button className="button button-primary" onClick={onClose}>Done <ArrowRight size={15} /></button>
              </div>
            </div>
          </div>
        ) : (
          <button className="button button-primary modal-action" disabled={!canJoin} onClick={submitJoin}>
            {phase ? 'Processing…' : preview ? `Join & lock ${xlm(preview.contribution)}` : 'Join group'} <ArrowRight size={16} />
          </button>
        )}
      </section>
    </div>
  );
}
