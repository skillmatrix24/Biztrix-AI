'use server';

/**
 * Browser-callable WhatsApp server actions.
 * Every export here is a public endpoint, so each one verifies the caller's Firebase ID token
 * before delegating to the server-only implementation in '@/lib/server/whatsapp-core'.
 * Server code (webhooks, payment routes) must import from whatsapp-core directly.
 */

import * as core from '@/lib/server/whatsapp-core';
import { authenticateMerchantServer } from '@/firebase/server-auth';
import { verifyPlatformOwnerToken } from '@/app/actions/cleanup-actions';

export type {
  IssueMembershipCardParams,
  IssueMembershipCardResult,
  SaveWhatsAppConfigInput,
} from '@/lib/server/whatsapp-core';

const UNAUTHORIZED = { success: false, error: 'UNAUTHORIZED' } as const;
const MANAGER_ROLES = ['owner', 'admin', 'manager'];

/** Merchant calls are checked against the tenant; calls without a businessId are platform-owner only. */
async function isAllowed(idToken: string, businessId?: string, allowedRoles?: string[]) {
  if (!businessId) return (await verifyPlatformOwnerToken(idToken)).authorized;
  const auth = await authenticateMerchantServer({ idToken, requestedBusinessId: businessId, allowedRoles });
  return auth.authorized;
}

function businessIdOf(arg: unknown): string | undefined {
  if (typeof arg === 'string') return arg;
  return (arg as { businessId?: string } | undefined)?.businessId || undefined;
}

export async function sendWhatsAppTemplate(
  idToken: string,
  ...args: Parameters<typeof core.sendWhatsAppTemplate>
): Promise<any> {
  if (!(await isAllowed(idToken, businessIdOf(args[0])))) return UNAUTHORIZED;
  return core.sendWhatsAppTemplate(...args);
}

export async function sendWhatsAppText(
  idToken: string,
  ...args: Parameters<typeof core.sendWhatsAppText>
): Promise<any> {
  if (!args[0] || !(await isAllowed(idToken, args[0]))) return UNAUTHORIZED;
  return core.sendWhatsAppText(...args);
}

export async function sendTestWhatsAppMessage(
  idToken: string,
  ...args: Parameters<typeof core.sendTestWhatsAppMessage>
): Promise<any> {
  if (!args[0] || !(await isAllowed(idToken, args[0], MANAGER_ROLES))) return UNAUTHORIZED;
  return core.sendTestWhatsAppMessage(...args);
}

export async function listWhatsAppTemplates(
  idToken: string,
  ...args: Parameters<typeof core.listWhatsAppTemplates>
): Promise<any> {
  if (!(await isAllowed(idToken, businessIdOf(args[0])))) return { ...UNAUTHORIZED, templates: [] };
  return core.listWhatsAppTemplates(...args);
}

export async function createWhatsAppTemplate(
  idToken: string,
  ...args: Parameters<typeof core.createWhatsAppTemplate>
): Promise<any> {
  if (!args[0] || !(await isAllowed(idToken, args[0], MANAGER_ROLES))) return UNAUTHORIZED;
  return core.createWhatsAppTemplate(...args);
}

export async function deleteWhatsAppTemplate(
  idToken: string,
  ...args: Parameters<typeof core.deleteWhatsAppTemplate>
): Promise<any> {
  if (!args[0] || !(await isAllowed(idToken, args[0], MANAGER_ROLES))) return UNAUTHORIZED;
  return core.deleteWhatsAppTemplate(...args);
}

export async function verifyPlatformWhatsAppConnection(
  idToken: string,
  ...args: Parameters<typeof core.verifyPlatformWhatsAppConnection>
): Promise<any> {
  if (!(await isAllowed(idToken))) return UNAUTHORIZED;
  return core.verifyPlatformWhatsAppConnection(...args);
}

export async function createPlatformWhatsAppTemplate(
  idToken: string,
  ...args: Parameters<typeof core.createPlatformWhatsAppTemplate>
): Promise<any> {
  if (!(await isAllowed(idToken))) return UNAUTHORIZED;
  return core.createPlatformWhatsAppTemplate(...args);
}

export async function deletePlatformWhatsAppTemplate(
  idToken: string,
  ...args: Parameters<typeof core.deletePlatformWhatsAppTemplate>
): Promise<any> {
  if (!(await isAllowed(idToken))) return UNAUTHORIZED;
  return core.deletePlatformWhatsAppTemplate(...args);
}

// The actions below already verify the caller's token inside whatsapp-core.
export async function sendMemberVerificationOtpAction(...args: Parameters<typeof core.sendMemberVerificationOtpAction>) {
  return core.sendMemberVerificationOtpAction(...args);
}

export async function verifyMemberVerificationOtpAction(...args: Parameters<typeof core.verifyMemberVerificationOtpAction>) {
  return core.verifyMemberVerificationOtpAction(...args);
}

export async function issueMembershipCardAction(...args: Parameters<typeof core.issueMembershipCardAction>) {
  return core.issueMembershipCardAction(...args);
}

export async function saveWhatsAppConfigAction(...args: Parameters<typeof core.saveWhatsAppConfigAction>) {
  return core.saveWhatsAppConfigAction(...args);
}

export async function getWhatsAppConfigStatusAction(...args: Parameters<typeof core.getWhatsAppConfigStatusAction>) {
  return core.getWhatsAppConfigStatusAction(...args);
}
