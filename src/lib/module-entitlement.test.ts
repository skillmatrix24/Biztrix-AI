import test from 'node:test';
import assert from 'node:assert/strict';
import { isModuleUnlocked, paidModuleForRoute } from '@/lib/module-entitlement';

test('paid routes map to their module; core pages inside paid areas stay free', () => {
  assert.equal(paidModuleForRoute('/accounting')?.moduleId, 'feat_accounting');
  assert.equal(paidModuleForRoute('/accounting/gst'), null);
  assert.equal(paidModuleForRoute('/projects/abc')?.moduleId, 'feat_projects');
  assert.equal(paidModuleForRoute('/whatsapp-automation/campaigns')?.moduleId, 'feat_meta');
  assert.equal(paidModuleForRoute('/whatsapp-automation/chat')?.moduleId, 'suite_growth');
  assert.equal(paidModuleForRoute('/solar/plants/x')?.moduleId, 'suite_solar');
  assert.equal(paidModuleForRoute('/billing'), null);
  assert.equal(paidModuleForRoute('/dashboard'), null);
  assert.equal(paidModuleForRoute('/staffing'), null, 'prefix must match a whole segment');
});

test('a module unlocks via itself, its suite, a combo, enterprise or legacy pro', () => {
  const acc = paidModuleForRoute('/accounting')!;
  assert.equal(isModuleUnlocked([], 'trial', acc), false);
  assert.equal(isModuleUnlocked(['feat_accounting'], 'trial', acc), true);
  assert.equal(isModuleUnlocked(['suite_backoffice'], 'trial', acc), true);
  assert.equal(isModuleUnlocked(['suite_finance'], 'trial', acc), true);
  assert.equal(isModuleUnlocked(['suite_enterprise'], 'trial', acc), true);
  assert.equal(isModuleUnlocked([], 'pro', acc), true);
  assert.equal(isModuleUnlocked(['feat_staff'], 'trial', acc), false);
  // catalog says Customer Support Pro includes Customer Feedback
  assert.equal(isModuleUnlocked(['suite_support'], 'trial', paidModuleForRoute('/feedback')!), true);
  assert.equal(isModuleUnlocked(['suite_growth'], 'trial', paidModuleForRoute('/feedback')!), false);
});
