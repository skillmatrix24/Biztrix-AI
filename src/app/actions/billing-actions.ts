'use server';

import { authenticateMerchantServer } from '@/firebase/server-auth';
import * as billing from '@/lib/server/platform-billing';
import type { MarketplaceBillingCycle } from '@/lib/marketplace-catalog';

/** Platform billing actions: only the business owner or admin may start, buy or cancel modules. */
async function run<T>(idToken: string, businessId: string, op: () => Promise<T>) {
  if (!businessId) return { success: false as const, error: 'UNAUTHORIZED' };
  const auth = await authenticateMerchantServer({ idToken, requestedBusinessId: businessId, allowedRoles: ['owner', 'admin'] });
  if (!auth.authorized) return { success: false as const, error: 'UNAUTHORIZED' };
  try {
    return { success: true as const, data: await op() };
  } catch (err: any) {
    if (err instanceof billing.BillingError) return { success: false as const, error: err.message };
    console.error('[platform-billing]', err);
    return { success: false as const, error: 'Billing request failed. Please try again.' };
  }
}

export async function startModuleTrialAction(idToken: string, businessId: string, moduleId: string) {
  return run(idToken, businessId, () => billing.startTrial(businessId, moduleId));
}

export async function createModuleSubscriptionAction(
  idToken: string,
  businessId: string,
  moduleId: string,
  cycle: MarketplaceBillingCycle
) {
  return run(idToken, businessId, () => billing.createModuleSubscription(businessId, moduleId, cycle));
}

export async function cancelModuleAction(idToken: string, businessId: string, moduleId: string) {
  return run(idToken, businessId, () => billing.cancelModule(businessId, moduleId));
}
