/** Which billing warnings a workspace should see. Pure and browser-safe (no server imports). */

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
