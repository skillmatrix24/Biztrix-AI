import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  eventPatch,
  isEntitled,
  legacyModuleIds,
  quoteModule,
  rebuildAddonIds,
  sweepPatch,
  trialPatch,
  type PlatformSubscription,
} from '@/lib/server/platform-billing';
import { POST as webhookPost } from '@/app/api/billing/webhook/route';
import { POST as verifyPost } from '@/app/api/billing/verify/route';
import { POST as sweepPost } from '@/app/api/billing/sweep/route';
import { billingNotices, canStartTrial, chargeWithGst, moduleBillingLabel } from '@/lib/platform-billing-shared';
import {
  cancelModuleAction,
  createModuleSubscriptionAction,
  ownerSetModuleAction,
  migrateLegacyModulesAction,
  startModuleTrialAction,
} from '@/app/actions/billing-actions';
import type { MarketplaceItem } from '@/app/marketplace/data';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 19, 12);
const item = (over: Partial<MarketplaceItem> = {}) =>
  ({ id: 'feat_whatsapp', name: 'WhatsApp', price: '499', isTrialAvailable: true, trialDays: 14, annualDiscountPercent: 30, ...over }) as MarketplaceItem;
const sub = (over: Partial<PlatformSubscription>): PlatformSubscription =>
  ({ moduleId: 'feat_whatsapp', status: 'active', currentPeriodEnd: NOW + DAY, ...over });

test('entitlement ends exactly at the period end; past_due keeps 3 extra days', () => {
  assert.equal(isEntitled(sub({ status: 'trial', currentPeriodEnd: NOW + 60_000 }), NOW), true);
  assert.equal(isEntitled(sub({ status: 'trial', currentPeriodEnd: NOW - 1 }), NOW), false);
  assert.equal(isEntitled(sub({ status: 'past_due', currentPeriodEnd: NOW - 2 * DAY }), NOW), true);
  assert.equal(isEntitled(sub({ status: 'past_due', currentPeriodEnd: NOW - 4 * DAY }), NOW), false);
  assert.equal(isEntitled(sub({ status: 'halted' }), NOW), false);
  assert.equal(isEntitled(sub({ status: 'pending_auth' }), NOW), false);
  assert.equal(isEntitled(sub({ status: 'cancelled' }), NOW), true, 'cancelled keeps access until period end');
});

test('rebuildAddonIds leaves pre-billing modules alone and follows managed ones', () => {
  const subs = new Map<string, PlatformSubscription>([
    ['feat_whatsapp', sub({ status: 'halted' })],
    ['feat_store', sub({ moduleId: 'feat_store', status: 'trial' })],
  ]);
  assert.deepEqual(rebuildAddonIds(['legacy_mod', 'feat_whatsapp'], subs, NOW), ['legacy_mod', 'feat_store']);
});

test('price always comes from the catalog, GST-exclusive, yearly with discount', () => {
  assert.equal(quoteModule(item(), 'monthly').amountPaise, 499 * 118); // ₹588.82
  assert.equal(quoteModule(item(), 'yearly').amountPaise, Math.floor(499 * 0.7) * 12 * 118);
  assert.equal(quoteModule(item({ price: '0' }), 'monthly').amountPaise, 0);
});

test('free trial: 14 days, once per module, only when offered', () => {
  const patch = trialPatch(null, item(), NOW);
  assert.equal(patch.status, 'trial');
  assert.equal(patch.currentPeriodEnd, NOW + 14 * DAY);
  assert.throws(() => trialPatch(sub({ status: 'expired', currentPeriodEnd: 0, trialUsed: true }), item(), NOW), /already used/);
  assert.throws(() => trialPatch(null, item({ isTrialAvailable: false }), NOW), /no free trial/);
  assert.throws(() => trialPatch(sub({ status: 'active' }), item(), NOW), /already active/);
});

test('webhook events: charged is idempotent, stale and foreign events are ignored', () => {
  const evt = (event: string, created_at: number, id = 'sub_1', current_end = (NOW + 30 * DAY) / 1000) => ({
    event, created_at, payload: { subscription: { entity: { id, current_end } }, payment: { entity: { id: 'pay_1' } } },
  });
  const cur = sub({ status: 'pending_auth', currentPeriodEnd: 0, razorpaySubscriptionId: 'sub_1' });
  const once = { ...cur, ...eventPatch(cur, evt('subscription.charged', 100), NOW)! };
  const twice = { ...once, ...eventPatch(once, evt('subscription.charged', 100), NOW)! };
  assert.equal(once.status, 'active');
  assert.equal(once.currentPeriodEnd, NOW + 30 * DAY);
  assert.deepEqual(twice, once);
  assert.equal(eventPatch(once, evt('subscription.halted', 50), NOW), null, 'older event ignored');
  assert.equal(eventPatch(once, evt('subscription.halted', 200, 'sub_old'), NOW), null, 'other subscription ignored');
  assert.equal(eventPatch(once, evt('subscription.halted', 200), NOW)!.status, 'halted');
});

test('mandate approved during a trial keeps the trial running', () => {
  const trial = sub({ status: 'trial', currentPeriodEnd: NOW + 5 * DAY });
  const patch = eventPatch(trial, { event: 'subscription.authenticated', payload: { subscription: { entity: { id: 'sub_2' } } } }, NOW)!;
  assert.equal(patch.status, undefined);
  assert.equal(patch.razorpaySubscriptionId, 'sub_2');
});

test('platform webhook and checkout callback reject bad signatures', async () => {
  process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET = 'whsec';
  process.env.PLATFORM_RAZORPAY_KEY_SECRET = 'keysec';
  const body = JSON.stringify({ event: 'subscription.charged' });
  const bad = await webhookPost(new Request('http://x', { method: 'POST', body, headers: { 'x-razorpay-signature': 'forged' } }));
  assert.equal(bad.status, 401);

  const goodSig = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
  const good = await webhookPost(new Request('http://x', { method: 'POST', body, headers: { 'x-razorpay-signature': goodSig } }));
  assert.equal(good.status, 200, 'a signed event that is not ours is acknowledged, not retried');

  const verify = await verifyPost(new Request('http://x', {
    method: 'POST',
    body: JSON.stringify({ razorpay_payment_id: 'pay_1', razorpay_subscription_id: 'sub_1', razorpay_signature: 'forged' }),
  }));
  assert.equal(verify.status, 400);
});

test('billing actions refuse callers without an ID token', async () => {
  for (const res of await Promise.all([
    startModuleTrialAction('', 'biz_victim', 'feat_whatsapp'),
    createModuleSubscriptionAction('', 'biz_victim', 'feat_whatsapp', 'monthly'),
    cancelModuleAction('', 'biz_victim', 'feat_whatsapp'),
    ownerSetModuleAction('', 'biz_victim', 'feat_whatsapp', 365),
  ])) {
    assert.equal(res.success, false);
    assert.equal((res as any).error, 'UNAUTHORIZED');
  }
});

test('sweep expires ended trials and lapsed subscriptions, keeps live ones', () => {
  assert.deepEqual(sweepPatch(sub({ status: 'trial', currentPeriodEnd: NOW - 1 }), NOW), { status: 'expired' });
  assert.deepEqual(sweepPatch(sub({ status: 'grace', currentPeriodEnd: NOW - DAY }), NOW), { status: 'expired' });
  assert.equal(sweepPatch(sub({ status: 'trial', currentPeriodEnd: NOW + 60 * 60 * 1000 }), NOW), null);
  // Renewal webhook may land late: active/past_due keep 3 days before the sweep cuts them.
  assert.equal(sweepPatch(sub({ status: 'active', currentPeriodEnd: NOW - 2 * DAY }), NOW), null);
  assert.deepEqual(sweepPatch(sub({ status: 'past_due', currentPeriodEnd: NOW - 4 * DAY }), NOW), { status: 'expired' });
  assert.equal(sweepPatch(sub({ status: 'halted', currentPeriodEnd: 0 }), NOW), null, 'final states are left alone');
});

test('banner warns 3 days before a trial or grace ends, and on failed autopay', () => {
  const notices = billingNotices([
    { moduleId: 'a', status: 'trial', currentPeriodEnd: NOW + 2 * DAY },
    { moduleId: 'b', status: 'trial', currentPeriodEnd: NOW + 5 * DAY },
    { moduleId: 'c', status: 'grace', currentPeriodEnd: NOW + DAY },
    { moduleId: 'd', status: 'past_due', currentPeriodEnd: NOW - DAY },
    { moduleId: 'e', status: 'trial', currentPeriodEnd: NOW - 1 },
    { moduleId: 'f', status: 'active', currentPeriodEnd: NOW + DAY },
  ], NOW);
  assert.deepEqual(notices.map((n) => `${n.moduleId}:${n.kind}`), ['d:payment_failed', 'c:grace_ending', 'a:trial_ending']);
});

test('sweep route needs the cron secret', async () => {
  delete process.env.CRON_SECRET;
  assert.equal((await sweepPost(new Request('http://x', { method: 'POST' }))).status, 503);
  process.env.CRON_SECRET = 'cron123';
  const wrong = await sweepPost(new Request('http://x', { method: 'POST', headers: { authorization: 'Bearer nope' } }));
  assert.equal(wrong.status, 401);
});

test('UI helpers: trial button once, GST-inclusive charge, status line', () => {
  assert.equal(canStartTrial({ isTrialAvailable: true }, undefined), true);
  assert.equal(canStartTrial({ isTrialAvailable: true }, sub({ status: 'expired', trialUsed: true })), false);
  assert.equal(canStartTrial({ isTrialAvailable: false }, undefined), false);
  assert.equal(chargeWithGst(499), 588.82);
  assert.match(moduleBillingLabel(sub({ status: 'active' }), NOW)!, /Autopay renews/);
  assert.match(moduleBillingLabel(sub({ status: 'active', cancelAtPeriodEnd: true }), NOW)!, /Cancelled/);
  assert.equal(moduleBillingLabel(sub({ status: 'trial', currentPeriodEnd: NOW - 1 }), NOW), null);
  assert.equal(moduleBillingLabel(undefined, NOW), null);
});

test('legacy migration: free modules and WhatsApp shortcuts get grace, managed ones are skipped', () => {
  const managed = new Set(['feat_store']);
  assert.deepEqual(legacyModuleIds({ activeAddonIds: ['feat_store', 'suite_loyalty'] }, managed), ['suite_loyalty']);
  assert.deepEqual(legacyModuleIds({ whatsappEnabled: true }, new Set()), ['feat_whatsapp']);
  assert.deepEqual(legacyModuleIds({}, new Set(), true), ['feat_whatsapp'], 'connected token alone counts');
  // A suite that already includes WhatsApp needs no separate WhatsApp grace.
  assert.deepEqual(legacyModuleIds({ activeAddonIds: ['suite_ecommerce'], whatsappEnabled: true }, new Set()), ['suite_ecommerce']);
  assert.deepEqual(legacyModuleIds({ activeAddonIds: [] }, new Set()), []);
});

test('grace migration action is owner-only', async () => {
  const res = await migrateLegacyModulesAction('', true);
  assert.equal(res.success, false);
});
