import test from 'node:test';
import assert from 'node:assert/strict';
import { selectInitialGroup } from '../src/lib/groupSelection.js';

test('a fresh browser opens the create-or-join empty state instead of requesting group zero', () => {
  assert.deepEqual(selectInitialGroup(null, []), {
    activeGroupId: null,
    hasActiveGroup: false,
  });
});

test('an invite opens the requested group', () => {
  assert.deepEqual(selectInitialGroup(7, []), {
    activeGroupId: 7,
    hasActiveGroup: true,
  });
});

test('a browser with remembered groups opens the latest known group', () => {
  assert.deepEqual(selectInitialGroup(null, [9, 4]), {
    activeGroupId: 9,
    hasActiveGroup: true,
  });
});
