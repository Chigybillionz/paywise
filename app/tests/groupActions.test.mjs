import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canCancelUnstarted,
  canClaimOwed,
  canSettleOverdue,
} from '../src/lib/groupActions.js';

const group = {
  id: 7,
  name: 'Test circle',
  organiser: 'G-organiser',
  asset: 'C-asset',
  contribution: 10_000_000,
  cycleSeconds: 60,
  graceSeconds: 30,
  members: ['G-organiser', 'G-member'],
  joined: ['G-organiser'],
  payoutOrder: ['G-organiser', 'G-member'],
  currentCycle: 0,
  cycleStartedAt: 1_000,
  paidThisCycle: [],
  pool: 0,
  active: true,
};

test('settlement is available only after the active cycle grace deadline on testnet', () => {
  const deadline = group.cycleStartedAt + group.cycleSeconds + group.graceSeconds;
  assert.equal(canSettleOverdue(group, 'G-member', true, deadline), false);
  assert.equal(canSettleOverdue(group, 'G-member', true, deadline + 1), true);
  assert.equal(canSettleOverdue(group, null, true, deadline + 1), false);
  assert.equal(canSettleOverdue(group, 'G-member', false, deadline + 1), false);
  assert.equal(canSettleOverdue({ ...group, active: false }, 'G-member', true, deadline + 1), false);
  assert.equal(canSettleOverdue({ ...group, cycleStartedAt: 0 }, 'G-member', true, deadline + 1), false);
});

test('claim is available only for a positive owed balance on testnet', () => {
  assert.equal(canClaimOwed('G-member', true, 1), true);
  assert.equal(canClaimOwed('G-member', true, 0), false);
  assert.equal(canClaimOwed('G-member', true, null), false);
  assert.equal(canClaimOwed(null, true, 1), false);
  assert.equal(canClaimOwed('G-member', false, 1), false);
});

test('an organiser or joined member can cancel only an active unstarted group', () => {
  const unstarted = { ...group, cycleStartedAt: 0 };
  assert.equal(canCancelUnstarted(unstarted, 'G-organiser', true), true);
  assert.equal(canCancelUnstarted(unstarted, 'G-member', true), false);
  assert.equal(canCancelUnstarted({ ...unstarted, joined: ['G-organiser', 'G-member'] }, 'G-member', true), true);
  assert.equal(canCancelUnstarted({ ...unstarted, active: false }, 'G-organiser', true), false);
  assert.equal(canCancelUnstarted(group, 'G-organiser', true), false);
  assert.equal(canCancelUnstarted(unstarted, 'G-organiser', false), false);
});
