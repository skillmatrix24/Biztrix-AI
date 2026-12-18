/** Platform billing helpers shared by server and browser. Pure: no server imports. */

/** Catalog prices are GST-exclusive; this is added on top at checkout. */
export const PLATFORM_GST_PERCENT = 18;

export interface ModuleBillingState {
  status: string;
  currentPeriodEnd: number;
  trialUsed?: boolean;
  cancelAtPeriodEnd?: boolean;
}

const dateText = (ms: number) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** One-line status under an active module, or null when there is nothing to say. */
export function moduleBillingLabel(sub: ModuleBillingState | undefined, now: number): string | null {
  if (!sub) return null;
  const end = Number(sub.currentPeriodEnd) || 0;
  switch (sub.status) {
    case 'trial':
      return end > now ? `Free trial until ${dateText(end)}` : null;
    case 'grace':
      return end > now ? `Free access until ${dateText(end)}. Subscribe to keep it.` : null;
    case 'active':
      return sub.cancelAtPeriodEnd ? `Cancelled. Active until ${dateText(end)}` : `Autopay renews on ${dateText(end)}`;
    case 'past_due':
      return 'Autopay payment failed. Razorpay is retrying.';
    case 'pending_auth':
      return 'Waiting for autopay approval';
    case 'cancelled':
      return end > now ? `Cancelled. Active until ${dateText(end)}` : null;
    default:
      return null;
  }
}

/** Free trial is offered once per module, only when the catalog allows it. */
export function canStartTrial(item: { isTrialAvailable?: boolean }, sub: ModuleBillingState | undefined): boolean {
  return Boolean(item.isTrialAvailable) && !sub?.trialUsed;
}

/** What "Buy now" charges per cycle, GST included (rupees, 2 decimals). */
export function chargeWithGst(baseRupees: number): number {
  return Math.round(baseRupees * (100 + PLATFORM_GST_PERCENT)) / 100;
}

const WARN_BEFORE_MS = 3 * 24 * 60 * 60 * 1000;

export interface BillingNotice {
  moduleId: string;
  kind: 'payment_failed' | 'trial_ending' | 'grace_ending';
  endsAt: number;
}

export function billingNotices(
  subs: Array<{ moduleId: string; status: string; currentPeriodEnd: number }>,
  now: number
): BillingNotice[] {
  const out: BillingNotice[] = [];
  for (const s of subs) {
    const endsAt = Number(s.currentPeriodEnd) || 0;
    if (s.status === 'past_due') out.push({ moduleId: s.moduleId, kind: 'payment_failed', endsAt });
    else if ((s.status === 'trial' || s.status === 'grace') && endsAt > now && endsAt - now <= WARN_BEFORE_MS) {
      out.push({ moduleId: s.moduleId, kind: s.status === 'trial' ? 'trial_ending' : 'grace_ending', endsAt });
    }
  }
  return out.sort((a, b) => a.endsAt - b.endsAt);
}
