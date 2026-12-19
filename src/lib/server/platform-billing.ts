import crypto from 'crypto';
import Razorpay from 'razorpay';
import { initializeAdmin } from '@/firebase/admin';
import { bundles, individuals, type MarketplaceItem } from '@/app/marketplace/data';
import {
  calculateMarketplacePrice,
  mergeMarketplaceCatalog,
  normalizeSystemLimits,
  resolveModuleActivationStatus,
  type MarketplaceBillingCycle,
} from '@/lib/marketplace-catalog';
import { safeEqual } from '@/lib/server/razorpay-settlement';
import { PLATFORM_GST_PERCENT } from '@/lib/platform-billing-shared';
import { mirrorToBranches } from '@/lib/server/branches';

/**
 * Platform billing: Biztrix charging tenants for paid modules through Razorpay Subscriptions (autopay).
 * Server-only. One Razorpay subscription per module per business. State lives in
 * businesses/{id}/platformSubscriptions/{moduleId}; activeAddonIds is a cache rebuilt from it.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Razorpay retries failed autopay charges; access continues this long after the period end. */
const PAST_DUE_GRACE_MS = 3 * DAY_MS;

export type PlatformSubStatus =
  | 'trial' | 'pending_auth' | 'active' | 'past_due' | 'halted' | 'cancelled' | 'expired' | 'grace';

export interface PlatformSubscription {
  moduleId: string;
  status: PlatformSubStatus;
  /** Epoch ms. Access ends here (plus PAST_DUE_GRACE_MS while past_due). */
  currentPeriodEnd: number;
  cycle?: MarketplaceBillingCycle;
  razorpaySubscriptionId?: string;
  planId?: string;
  trialUsed?: boolean;
  lastPaymentId?: string;
  cancelAtPeriodEnd?: boolean;
  /** created_at (unix s) of the last webhook applied; older events are ignored. */
  lastEventAt?: number;
  updatedAt?: number;
}

export class BillingError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export function isEntitled(sub: PlatformSubscription | null | undefined, now = Date.now()): boolean {
  if (!sub) return false;
  const end = Number(sub.currentPeriodEnd) || 0;
  switch (sub.status) {
    case 'trial':
    case 'grace':
    case 'cancelled': // cancelled at period end keeps access until then
      return end > now;
    case 'active': // the renewal webhook can land a little after the period end
    case 'past_due':
      return end + PAST_DUE_GRACE_MS > now;
    default:
      return false;
  }
}

/**
 * Recompute activeAddonIds. Modules with no platform subscription doc were switched on before
 * platform billing existed; they are left untouched here (the Phase 4 migration moves them to grace).
 */
export function rebuildAddonIds(
  current: string[],
  subs: Map<string, PlatformSubscription>,
  now = Date.now()
): string[] {
  const kept = current.filter((id) => !subs.has(id) || isEntitled(subs.get(id), now));
  const added = [...subs.entries()]
    .filter(([id, s]) => isEntitled(s, now) && !kept.includes(id))
    .map(([id]) => id);
  return [...kept, ...added];
}

// ---------- Catalog and pricing (always from the server, never from the browser) ----------

export async function loadCatalogItem(moduleId: string): Promise<MarketplaceItem | null> {
  const { db } = initializeAdmin();
  const [limitsSnap, remoteSnap] = await Promise.all([
    db.doc('system/config/limits/default').get(),
    db.collection('system/config/marketplace').get(),
  ]);
  const limits = normalizeSystemLimits(limitsSnap.exists ? limitsSnap.data() : null);
  const remoteDocs = remoteSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const { allItems } = mergeMarketplaceCatalog(bundles, individuals, remoteDocs, { limits });
  return allItems.find((i) => i.id === moduleId) || null;
}

export function quoteModule(item: MarketplaceItem, cycle: MarketplaceBillingCycle) {
  const price = calculateMarketplacePrice(item.price, cycle, item.annualDiscountPercent ?? 30);
  const baseRupees = cycle === 'yearly' ? price.yearlyTotal : price.monthlyOriginal;
  // Catalog prices are GST-exclusive: rupees * (100 + GST%) = paise including GST.
  const amountPaise = Math.round(baseRupees * (100 + PLATFORM_GST_PERCENT));
  return { baseRupees, gstPercent: PLATFORM_GST_PERCENT, amountPaise };
}

// ---------- State changes (pure, so they are testable without Firestore) ----------

export function trialPatch(
  cur: PlatformSubscription | null,
  item: MarketplaceItem,
  now: number
): Partial<PlatformSubscription> {
  if (!item.isTrialAvailable) throw new BillingError('This module has no free trial.');
  if (cur?.trialUsed) throw new BillingError('The free trial for this module was already used.', 409);
  if (isEntitled(cur, now)) throw new BillingError('This module is already active.', 409);
  const days = typeof item.trialDays === 'number' && item.trialDays > 0 ? item.trialDays : 14;
  return { status: 'trial', currentPeriodEnd: now + days * DAY_MS, trialUsed: true, cancelAtPeriodEnd: false };
}

export interface RazorpaySubscriptionEvent {
  event: string;
  created_at?: number;
  payload?: {
    subscription?: { entity?: { id: string; current_end?: number | null; plan_id?: string; notes?: Record<string, any> } };
    payment?: { entity?: { id: string; amount?: number } };
  };
}

/** Maps a Razorpay subscription webhook event to a state patch. null = ignore. */
export function eventPatch(
  cur: PlatformSubscription | null,
  evt: RazorpaySubscriptionEvent,
  now: number
): Partial<PlatformSubscription> | null {
  const entity = evt.payload?.subscription?.entity;
  if (!entity?.id) return null;
  // Events from an older, replaced subscription must not touch the current one.
  if (cur?.razorpaySubscriptionId && cur.razorpaySubscriptionId !== entity.id) return null;
  if (evt.created_at && cur?.lastEventAt && evt.created_at < cur.lastEventAt) return null;

  const base: Partial<PlatformSubscription> = {
    razorpaySubscriptionId: entity.id,
    ...(entity.plan_id ? { planId: entity.plan_id } : {}),
    ...(evt.created_at ? { lastEventAt: evt.created_at } : {}),
  };
  const periodEnd = Math.max(Number(cur?.currentPeriodEnd) || 0, (Number(entity.current_end) || 0) * 1000);

  switch (evt.event) {
    case 'subscription.authenticated':
      // Mandate approved. A running trial/grace keeps its status; the first charge comes at start_at.
      return isEntitled(cur, now) ? base : { ...base, status: 'pending_auth', currentPeriodEnd: cur?.currentPeriodEnd || 0 };
    case 'subscription.activated':
    case 'subscription.charged':
    case 'subscription.resumed':
      return {
        ...base,
        status: 'active',
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        ...(evt.payload?.payment?.entity?.id ? { lastPaymentId: evt.payload.payment.entity.id } : {}),
      };
    case 'subscription.pending':
      return { ...base, status: 'past_due' };
    case 'subscription.halted':
    case 'subscription.paused':
      return { ...base, status: 'halted' };
    case 'subscription.cancelled':
    case 'subscription.completed':
      return { ...base, status: 'cancelled' };
    default:
      return null;
  }
}

// ---------- Firestore ----------

/**
 * Applies one module's change and rebuilds activeAddonIds in a single transaction,
 * so the cache can never disagree with the subscription docs.
 */
async function updateModule(
  businessId: string,
  moduleId: string,
  change: (cur: PlatformSubscription | null, now: number) => Partial<PlatformSubscription> | null
): Promise<PlatformSubscription | null> {
  const { db } = initializeAdmin();
  const bizRef = db.doc(`businesses/${businessId}`);
  const subsCol = bizRef.collection('platformSubscriptions');
  let addonsChanged = false;
  const result = await db.runTransaction(async (tx) => {
    addonsChanged = false; // the callback can run again on contention
    const [bizSnap, subsSnap] = await Promise.all([tx.get(bizRef), tx.get(subsCol)]);
    if (!bizSnap.exists) throw new BillingError('Business not found.', 404);
    if (bizSnap.data()?.isBranch) throw new BillingError(BRANCH_BILLING_ERROR, 403);
    const subs = new Map(subsSnap.docs.map((d) => [d.id, d.data() as PlatformSubscription]));
    const cur = subs.get(moduleId) ?? null;
    const now = Date.now();
    const patch = change(cur, now);
    if (!patch) return cur;

    const next = { status: 'expired', currentPeriodEnd: 0, ...cur, ...patch, moduleId, updatedAt: now } as PlatformSubscription;
    subs.set(moduleId, next);
    tx.set(subsCol.doc(moduleId), next);

    const current: string[] = Array.isArray(bizSnap.data()?.activeAddonIds) ? bizSnap.data()!.activeAddonIds : [];
    const ids = rebuildAddonIds(current, subs, now);
    if (ids.join('|') !== current.join('|')) {
      tx.update(bizRef, { activeAddonIds: ids, updatedAt: new Date(now).toISOString() });
      addonsChanged = true;
    }
    return next;
  });
  if (addonsChanged) {
    // Billing already committed; a failed copy is fixed by this business's next billing change.
    await mirrorToBranches(businessId).catch((err) => console.error('[billing/branches]', businessId, err));
  }
  return result;
}

export const BRANCH_BILLING_ERROR = 'Branches use the main business plan. Buy from the main business.';

async function readModule(businessId: string, moduleId: string): Promise<PlatformSubscription | null> {
  const { db } = initializeAdmin();
  const snap = await db.doc(`businesses/${businessId}/platformSubscriptions/${moduleId}`).get();
  return snap.exists ? (snap.data() as PlatformSubscription) : null;
}

// ---------- Razorpay (Biztrix's own account) ----------

function platformRazorpay() {
  const key_id = process.env.PLATFORM_RAZORPAY_KEY_ID;
  const key_secret = process.env.PLATFORM_RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) throw new BillingError('Platform billing is not configured.', 503);
  return { rzp: new Razorpay({ key_id, key_secret }), keyId: key_id };
}

async function getOrCreatePlan(item: MarketplaceItem, cycle: MarketplaceBillingCycle, amountPaise: number) {
  const { db } = initializeAdmin();
  // A price change makes a new plan; existing subscribers keep theirs.
  const ref = db.doc(`platformPlans/${item.id}_${cycle}_${amountPaise}`);
  const snap = await ref.get();
  if (snap.exists) return snap.data()!.planId as string;
  const { rzp } = platformRazorpay();
  const plan = await rzp.plans.create({
    period: cycle,
    interval: 1,
    item: { name: `Biztrix ${item.name} (${cycle})`, amount: amountPaise, currency: 'INR' },
    notes: { moduleId: item.id, cycle },
  });
  await ref.set({ planId: plan.id, moduleId: item.id, cycle, amountPaise, createdAt: Date.now() });
  return plan.id;
}

// ---------- Public operations (callers must authorize first) ----------

export async function startTrial(businessId: string, moduleId: string) {
  const item = await loadCatalogItem(moduleId);
  if (!item) throw new BillingError('Unknown module.', 404);
  return updateModule(businessId, moduleId, (cur, now) => trialPatch(cur, item, now));
}

/**
 * "Buy now". Charges today, or at the end of a running trial/grace/cancelled period so the
 * user never pays twice for the same days. The browser opens Checkout with the returned id.
 */
export async function createModuleSubscription(businessId: string, moduleId: string, cycle: MarketplaceBillingCycle) {
  if (cycle !== 'monthly' && cycle !== 'yearly') throw new BillingError('Invalid billing cycle.');
  const item = await loadCatalogItem(moduleId);
  if (!item) throw new BillingError('Unknown module.', 404);
  const { amountPaise, baseRupees, gstPercent } = quoteModule(item, cycle);
  if (amountPaise <= 0) throw new BillingError('This module is free.');
  // Checked before Razorpay so a branch never gets a subscription it cannot use.
  const biz = await initializeAdmin().db.doc(`businesses/${businessId}`).get();
  if (biz.data()?.isBranch) throw new BillingError(BRANCH_BILLING_ERROR, 403);

  const cur = await readModule(businessId, moduleId);
  if (cur?.razorpaySubscriptionId && ['active', 'past_due'].includes(cur.status) && !cur.cancelAtPeriodEnd) {
    throw new BillingError('This module already has an active subscription.', 409);
  }

  const now = Date.now();
  const startAtMs = isEntitled(cur, now) && cur!.currentPeriodEnd - now > 10 * 60 * 1000 ? cur!.currentPeriodEnd : 0;
  const planId = await getOrCreatePlan(item, cycle, amountPaise);
  const { rzp, keyId } = platformRazorpay();
  // A mandate from an earlier "Buy now" (e.g. approved during the trial) would charge too: stop it first.
  if (cur?.razorpaySubscriptionId && !cur.cancelAtPeriodEnd) {
    await rzp.subscriptions.cancel(cur.razorpaySubscriptionId, false).catch(async () => {
      const old: any = await rzp.subscriptions.fetch(cur.razorpaySubscriptionId!);
      if (['created', 'authenticated', 'active', 'pending'].includes(old.status)) {
        throw new BillingError('Could not replace the previous subscription. Please try again.', 503);
      }
    });
  }
  const sub = await rzp.subscriptions.create({
    plan_id: planId,
    total_count: cycle === 'yearly' ? 10 : 120,
    customer_notify: 1,
    expire_by: Math.floor(now / 1000) + 24 * 60 * 60, // an abandoned checkout link dies after a day
    ...(startAtMs ? { start_at: Math.floor(startAtMs / 1000) } : {}),
    notes: { type: 'platform_module', businessId, moduleId, cycle },
  });

  // Only remember the new id; status changes come from webhooks.
  await updateModule(businessId, moduleId, () => ({ razorpaySubscriptionId: sub.id, planId, cycle, lastEventAt: 0 }));
  return { subscriptionId: sub.id, keyId, amountPaise, baseRupees, gstPercent, startsAt: startAtMs || now };
}

/** "Turn off": paid subscriptions stop renewing (access until period end); trials end now. */
export async function cancelModule(businessId: string, moduleId: string) {
  // No doc = switched on before platform billing; ending it here also removes it from activeAddonIds.
  const cur = await readModule(businessId, moduleId);
  if (cur?.razorpaySubscriptionId && !['halted', 'cancelled', 'expired'].includes(cur.status)) {
    const { rzp } = platformRazorpay();
    // Not yet charged (trial with a pending mandate, or pending_auth): cancel immediately.
    const atCycleEnd = cur.status === 'active' || cur.status === 'past_due';
    await rzp.subscriptions.cancel(cur.razorpaySubscriptionId, atCycleEnd);
  }
  return updateModule(businessId, moduleId, (c, now) =>
    c?.status === 'active' || c?.status === 'past_due'
      ? { cancelAtPeriodEnd: true }
      : { status: 'cancelled', currentPeriodEnd: Math.min(c?.currentPeriodEnd || now, now) }
  );
}

/** Applies a verified webhook event. Returns false when the event is not ours or not relevant. */
export async function applySubscriptionEvent(evt: RazorpaySubscriptionEvent): Promise<boolean> {
  const notes = evt.payload?.subscription?.entity?.notes || {};
  if (notes.type !== 'platform_module' || !notes.businessId || !notes.moduleId) return false;
  const businessId = String(notes.businessId);
  const moduleId = String(notes.moduleId);
  const next = await updateModule(businessId, moduleId, (cur, now) => eventPatch(cur, evt, now));
  const payment = evt.payload?.payment?.entity;
  if (evt.event === 'subscription.charged' && payment?.id && next?.razorpaySubscriptionId === evt.payload?.subscription?.entity?.id) {
    await recordInvoice(businessId, moduleId, String(notes.cycle || ''), payment);
  }
  return next !== null;
}

/** GST record per charge. The doc id is the payment id, so a repeated webhook writes it once. */
async function recordInvoice(businessId: string, moduleId: string, cycle: string, payment: { id: string; amount?: number }) {
  const { db } = initializeAdmin();
  const ref = db.doc(`platformInvoices/${payment.id}`);
  if ((await ref.get()).exists) return;
  const biz = (await db.doc(`businesses/${businessId}`).get()).data() || {};
  const amountPaise = Number(payment.amount) || 0;
  const taxablePaise = Math.round((amountPaise * 100) / (100 + PLATFORM_GST_PERCENT));
  await ref.set({
    paymentId: payment.id,
    businessId,
    businessName: biz.name || '',
    buyerGstin: biz.gstin || '',
    moduleId,
    cycle,
    amountPaise,
    taxablePaise,
    gstPaise: amountPaise - taxablePaise,
    gstPercent: PLATFORM_GST_PERCENT,
    paidAt: Date.now(),
  });
}

/**
 * Platform owner: give a module free for `days`, or revoke it now (days = 0).
 * Revoking also stops any running autopay so the tenant is not charged for a module they lost.
 */
export async function ownerSetModule(businessId: string, moduleId: string, days: number) {
  const cur = await readModule(businessId, moduleId);
  if (days <= 0 && cur?.razorpaySubscriptionId && !['halted', 'cancelled', 'expired'].includes(cur.status)) {
    const { rzp } = platformRazorpay();
    await rzp.subscriptions.cancel(cur.razorpaySubscriptionId, false);
  }
  return updateModule(businessId, moduleId, (_c, now) =>
    days > 0
      ? { status: 'grace', currentPeriodEnd: now + days * DAY_MS, cancelAtPeriodEnd: false }
      : { status: 'cancelled', currentPeriodEnd: now, cancelAtPeriodEnd: false }
  );
}

// ---------- Expiry sweep ----------

/** Statuses that can still grant access; every other status is already final. */
const LIVE_STATUSES: PlatformSubStatus[] = ['trial', 'active', 'past_due', 'grace', 'cancelled'];

export function sweepPatch(cur: PlatformSubscription | null, now: number): Partial<PlatformSubscription> | null {
  if (!cur || !LIVE_STATUSES.includes(cur.status) || isEntitled(cur, now)) return null;
  return { status: 'expired' };
}

/**
 * Expires ended trials, grace periods and lapsed subscriptions, and drops them from activeAddonIds.
 * Run by the scheduler (hourly), so a lost webhook never leaves a module on.
 */
export async function expireDue(now = Date.now()) {
  const { db } = initializeAdmin();
  // shortcut: 500 per run; only rows still inside the 3-day retry window are re-scanned, raise if that grows.
  const snap = await db
    .collectionGroup('platformSubscriptions')
    .where('status', 'in', LIVE_STATUSES)
    .where('currentPeriodEnd', '<', now)
    .limit(500)
    .get();
  let expired = 0;
  let failed = 0;
  for (const d of snap.docs) {
    const businessId = d.ref.parent.parent?.id;
    if (!businessId) continue;
    try {
      const next = await updateModule(businessId, d.id, (cur, t) => sweepPatch(cur, t));
      if (next?.status === 'expired') expired++;
    } catch (err) {
      failed++; // one broken tenant must not stop the rest
      console.error('[billing/sweep]', businessId, d.id, err);
    }
  }
  return { scanned: snap.size, expired, failed };
}

// ---------- One-time migration of pre-billing modules ----------

export const LEGACY_GRACE_DAYS = 14;

/**
 * Modules a business has without a platform subscription: switched on for free before billing,
 * or WhatsApp used through the old shortcuts (enabled flag / connected token) that no longer grant access.
 */
export function legacyModuleIds(
  biz: Record<string, any>,
  managedIds: Set<string>,
  hasWhatsAppToken = false
): string[] {
  const ids = new Set<string>(Array.isArray(biz.activeAddonIds) ? biz.activeAddonIds : []);
  const usedWhatsApp =
    hasWhatsAppToken ||
    biz.whatsappEnabled === true ||
    biz.whatsappApiConfig?.isVerified === true ||
    biz.whatsappApiConfig?.hasToken === true;
  if (usedWhatsApp && !resolveModuleActivationStatus('feat_whatsapp', [...ids], []).isAvailable) ids.add('feat_whatsapp');
  return [...ids].filter((id) => !managedIds.has(id));
}

/** Gives every legacy module 14 days of grace. Dry run only reports. Safe to run again. */
export async function migrateLegacyModules(dryRun: boolean) {
  const { db } = initializeAdmin();
  const bizSnap = await db.collection('businesses').get();
  const affected: Array<{ businessId: string; name: string; moduleIds: string[] }> = [];
  let failed = 0;
  for (const biz of bizSnap.docs) {
    const [subsSnap, waSnap] = await Promise.all([
      biz.ref.collection('platformSubscriptions').get(),
      biz.ref.collection('privateConfig').doc('whatsapp').get(),
    ]);
    const managed = new Set(subsSnap.docs.map((d) => d.id));
    const ids = legacyModuleIds(biz.data(), managed, Boolean(waSnap.data()?.accessToken));
    if (ids.length === 0) continue;
    affected.push({ businessId: biz.id, name: biz.data().name || '', moduleIds: ids });
    if (dryRun) continue;
    for (const id of ids) {
      try {
        await updateModule(biz.id, id, (cur, now) =>
          cur ? null : { status: 'grace', currentPeriodEnd: now + LEGACY_GRACE_DAYS * DAY_MS }
        );
      } catch (err) {
        failed++;
        console.error('[billing/migrate]', biz.id, id, err);
      }
    }
  }
  return {
    dryRun,
    businesses: affected.length,
    modules: affected.reduce((n, a) => n + a.moduleIds.length, 0),
    failed,
    affected: affected.slice(0, 200),
  };
}

// ---------- Signatures ----------

const hmac = (secret: string, data: string) => crypto.createHmac('sha256', secret).update(data).digest('hex');

export function verifyCheckoutSignature(paymentId: string, subscriptionId: string, signature: string): boolean {
  const secret = process.env.PLATFORM_RAZORPAY_KEY_SECRET;
  return Boolean(secret) && safeEqual(hmac(secret!, `${paymentId}|${subscriptionId}`), String(signature || ''));
}

export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.PLATFORM_RAZORPAY_WEBHOOK_SECRET;
  return Boolean(secret) && safeEqual(hmac(secret!, rawBody), String(signature || ''));
}

/** Browser fast path after Checkout: re-read the subscription from Razorpay and apply its state. */
export async function syncSubscriptionFromRazorpay(subscriptionId: string): Promise<boolean> {
  const { rzp } = platformRazorpay();
  const entity: any = await rzp.subscriptions.fetch(subscriptionId);
  const event =
    entity.status === 'active' ? 'subscription.activated'
    : entity.status === 'authenticated' ? 'subscription.authenticated'
    : null;
  if (!event) return false;
  // No created_at: a fresh read must not block later webhooks through lastEventAt.
  return applySubscriptionEvent({ event, payload: { subscription: { entity } } });
}
