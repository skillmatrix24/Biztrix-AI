'use server';

import { authenticateMerchantServer } from '@/firebase/server-auth';
import { verifyPlatformOwnerToken } from '@/app/actions/cleanup-actions';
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

/** Platform owner only: complimentary access for `days` (default one year), or revoke with days = 0. */
export async function ownerSetModuleAction(idToken: string, businessId: string, moduleId: string, days = 365) {
  if (!(await verifyPlatformOwnerToken(idToken)).authorized) return { success: false as const, error: 'UNAUTHORIZED' };
  try {
    return { success: true as const, data: await billing.ownerSetModule(businessId, moduleId, days) };
  } catch (err: any) {
    if (err instanceof billing.BillingError) return { success: false as const, error: err.message };
    console.error('[platform-billing owner]', err);
    return { success: false as const, error: 'Could not update the module. Please try again.' };
  }
}

/** Platform owner only: move modules switched on before billing to a 14-day grace period. */
export async function migrateLegacyModulesAction(idToken: string, dryRun = true) {
  if (!(await verifyPlatformOwnerToken(idToken)).authorized) return { success: false as const, error: 'UNAUTHORIZED' };
  try {
    return { success: true as const, data: await billing.migrateLegacyModules(dryRun) };
  } catch (err: any) {
    console.error('[platform-billing migrate]', err);
    return { success: false as const, error: 'Migration failed. Please try again.' };
  }
}
