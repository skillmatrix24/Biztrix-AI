import test from 'node:test';
import assert from 'node:assert/strict';
import { rootOf, canUseBranches, mirrorPatch } from '@/lib/server/branches';

test('rootOf: a branch points at its root, a root at itself', () => {
  assert.equal(rootOf({ id: 'b1', parentBusinessId: 'root' }), 'root');
  assert.equal(rootOf({ id: 'root' }), 'root');
  assert.equal(rootOf({ id: 'x', parentBusinessId: '' }), 'x');
});

test('canUseBranches needs Enterprise', () => {
  assert.equal(canUseBranches({ activeAddonIds: ['suite_enterprise'], status: 'active' }), true);
  assert.equal(canUseBranches({ activeAddonIds: ['suite_growth'], status: 'active' }), false);
  assert.equal(canUseBranches({ status: 'trial' }), false);
});

test('mirrorPatch copies root billing and removes what the root lost', () => {
  const DEL = Symbol('delete');
  const p = mirrorPatch({ id: 'root', name: 'Main', activeAddonIds: ['feat_staff'], status: 'active' }, DEL);
  assert.deepEqual(p.activeAddonIds, ['feat_staff']);
  assert.equal(p.status, 'active');
  assert.equal(p.trialEndDate, DEL, 'a field the root lacks is deleted on the branch');
  assert.equal(p.planTier, DEL);
  assert.equal('name' in p, false, 'branch keeps its own name');
});
