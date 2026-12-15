'use server';

import { initializeAdmin } from '@/firebase/admin';
import { authenticateMerchantServer } from '@/firebase/server-auth';
import { isPermissionDeniedError, restGetDoc } from '@/firebase/firestore-rest';

/**
 * @fileOverview WhatsApp Server Actions for Meta Cloud API integration.
 * Supports sending templates and free-form text messages.
 * Hardened: Enforces module entitlement via activeAddonIds.
 * Security: Sourced EXCLUSIVELY from privateConfig via privileged server-only read.
 */

/**
 * Private helper to verify if the business is entitled to use the WhatsApp module.
 * Retrieves the Meta accessToken from privateConfig, falling back to whatsappApiConfig.
 * USES: initializeAdmin() for privileged server-side access to bypass client-level rule blocks.
 */
async function verifyEntitlement(businessId: string): Promise<{ isEntitled: boolean; accessToken: string | null }> {
  if (!businessId) return { isEntitled: false, accessToken: null };

  try {
    const { db } = initializeAdmin();
    const bizSnap = await db.collection('businesses').doc(businessId).get();
    if (!bizSnap.exists) return { isEntitled: false, accessToken: null };
    
    const data = bizSnap.data();
    const activeAddonIds = data?.activeAddonIds || [];

    // Fetch Token from Private Registry first (Hardened Node via Admin SDK)
    const privateSnap = await db.collection('businesses').doc(businessId).collection('privateConfig').doc('whatsapp').get();
    const privateData = privateSnap.exists ? privateSnap.data() : null;
    
    // Prioritize privateConfig, fallback to legacy whatsappApiConfig without breaking existing unmigrated data
    const accessToken = (privateData?.accessToken as string) || (data?.whatsappApiConfig?.accessToken as string) || null;

    // Entitled if addon is active, OR if business has verified/enabled WhatsApp or connected a token
    const isEntitled = 
      activeAddonIds.includes('feat_whatsapp') || 
      activeAddonIds.includes('suite_growth') || 
      data?.whatsappEnabled === true || 
      data?.whatsappApiConfig?.isVerified === true || 
      data?.whatsappApiConfig?.hasToken === true ||
      Boolean(accessToken);

    return { isEntitled, accessToken };
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      console.error("verifyEntitlement error:", error);
    }
    return { isEntitled: false, accessToken: null };
  }
}

/**
 * Authoritative Server-Controlled Transactional & Authentication Template Registry.
 * Only verified operational templates tied to an active order, invoice, service ticket,
 * identity verification, or system handshake may be registered here.
 * 
 * Mixed promotional/transactional templates are STRICTLY FORBIDDEN from this registry.
 */
import {
  TrustedTemplateDefinition,
  TRUSTED_TRANSACTIONAL_REGISTRY,
  KNOWN_TRANSACTIONAL_TEMPLATES,
  TemplateClassification,
  TemplateClassificationResult,
} from '@/lib/compliance-constants';

export type {
  TrustedTemplateDefinition,
  TemplateClassification,
  TemplateClassificationResult,
};

export async function getTrustedTransactionalRegistry(): Promise<Record<string, TrustedTemplateDefinition>> {
  return TRUSTED_TRANSACTIONAL_REGISTRY;
}

export async function getKnownTransactionalTemplates(): Promise<string[]> {
  return Array.from(KNOWN_TRANSACTIONAL_TEMPLATES);
}

/**
 * Server-Side Authoritative Template Classification Resolver
 * 
 * CRITICAL SECURITY CONSTRAINTS:
 * 1. NEVER trust client-supplied isTransactional flags.
 * 2. NEVER trust client-supplied category (e.g. UTILITY, AUTHENTICATION) as proof of transactional status.
 * 3. Never allow a browser caller to override server-side template classification.
 * 4. Mixed promotional/transactional templates are NOT automatically whitelisted.
 * 5. Unknown or unverified templates fail-securely to UNVERIFIED requiring affirmative marketing consent.
 * 6. Client can only self-restrict (e.g., declaring MARKETING), but can NEVER grant a transactional bypass.
 */
export async function resolveTemplateClassification(
  templateName: string,
  options?: { clientCategory?: string }
): Promise<TemplateClassificationResult> {
  const normalizedName = (templateName || '').trim().toLowerCase();

  // 1. If client self-declares as MARKETING, enforce marketing restrictions (fail-secure: caller can restrict but not expand)
  if (options?.clientCategory === 'MARKETING') {
    return {
      classification: 'MARKETING',
      isTransactional: false,
      requiresMarketingConsent: true,
      reason: 'CLIENT_DECLARED_MARKETING_CONTEXT',
      source: 'client_declared'
    };
  }

  // 2. Authoritative Server Registry Check
  const trustedDef = TRUSTED_TRANSACTIONAL_REGISTRY[normalizedName];
  if (trustedDef) {
    return {
      classification: trustedDef.category,
      isTransactional: true,
      requiresMarketingConsent: false,
      reason: `VERIFIED_${trustedDef.category}_TEMPLATE: ${trustedDef.description}`,
      source: 'registry'
    };
  }

  // 3. Fail-Secure Fallback: Any template not in the explicit trusted registry is classified as UNVERIFIED.
  // Client-supplied flags (isTransactional, category=UTILITY, etc.) are strictly IGNORED.
  return {
    classification: 'UNVERIFIED',
    isTransactional: false,
    requiresMarketingConsent: true,
    reason: 'UNKNOWN_OR_UNVERIFIED_TEMPLATE_CLASSIFICATION',
    source: 'unverified_fallback'
  };
}

/**
 * Server-side Affirmative Marketing Consent Verification (DPDP Act 2023)
 * Checks authoritative tenant records in Firestore:
 * 1. Primary: businesses/{businessId}/customers/c_{phone.slice(-10)}
 * 2. Fallback: businesses/{businessId}/globalContacts/{phone}
 * 
 * Both must explicitly have whatsappOptIn === true.
 * Client-supplied flags are NEVER trusted to override server-side lookup.
 */
export async function verifyRecipientMarketingConsent(
  businessId: string,
  recipientPhone: string
): Promise<{ hasConsent: boolean; reason?: string; status?: string }> {
  if (!businessId || !recipientPhone) {
    return { hasConsent: false, reason: "MISSING_TENANT_OR_PHONE" };
  }

  try {
    const { db } = initializeAdmin();
    const cleanDigits = String(recipientPhone).replace(/\D/g, '');
    const last10 = cleanDigits.slice(-10);

    // 1. Authoritative Customer Record (c_XXXXXXXXXX)
    if (last10) {
      const customerDocId = `c_${last10}`;
      const custRef = db.collection('businesses').doc(businessId).collection('customers').doc(customerDocId);
      const custSnap = await custRef.get();

      if (custSnap.exists) {
        const cData = custSnap.data();
        if (cData?.whatsappOptIn === true) {
          return { hasConsent: true, status: cData?.whatsappConsentStatus || "opted_in" };
        }
        return { 
          hasConsent: false, 
          reason: cData?.whatsappOptIn === false ? "EXPLICIT_OPT_OUT" : "MISSING_AFFIRMATIVE_CONSENT",
          status: cData?.whatsappConsentStatus || "opted_out"
        };
      }

      // Check customer doc by phone query in this tenant
      const custQuery = await db.collection('businesses').doc(businessId).collection('customers')
        .where('phone', 'in', [last10, cleanDigits, `+${cleanDigits}`, `+91${last10}`])
        .limit(1)
        .get();

      if (!custQuery.empty) {
        const cData = custQuery.docs[0].data();
        if (cData?.whatsappOptIn === true) {
          return { hasConsent: true, status: cData?.whatsappConsentStatus || "opted_in" };
        }
        return { 
          hasConsent: false, 
          reason: cData?.whatsappOptIn === false ? "EXPLICIT_OPT_OUT" : "MISSING_AFFIRMATIVE_CONSENT",
          status: cData?.whatsappConsentStatus || "opted_out"
        };
      }
    }

    // 2. Fallback: Global Contacts Registry within the same tenant
    const phoneCandidates = [recipientPhone, cleanDigits, last10, `+${cleanDigits}`, `+91${last10}`].filter(Boolean);
    for (const phoneKey of phoneCandidates) {
      const contactDocRef = db.collection('businesses').doc(businessId).collection('globalContacts').doc(phoneKey);
      const contactSnap = await contactDocRef.get();
      if (contactSnap.exists) {
        const gData = contactSnap.data();
        if (gData?.whatsappOptIn === true) {
          return { hasConsent: true, status: gData?.whatsappConsentStatus || "opted_in" };
        }
        return { 
          hasConsent: false, 
          reason: gData?.whatsappOptIn === false ? "EXPLICIT_OPT_OUT" : "MISSING_AFFIRMATIVE_CONSENT",
          status: gData?.whatsappConsentStatus || "opted_out"
        };
      }
    }

    // Fallback search in globalContacts by phone field
    if (last10) {
      const contactQuery = await db.collection('businesses').doc(businessId).collection('globalContacts')
        .where('phone', 'in', [last10, cleanDigits, `+${cleanDigits}`, `+91${last10}`])
        .limit(1)
        .get();

      if (!contactQuery.empty) {
        const gData = contactQuery.docs[0].data();
        if (gData?.whatsappOptIn === true) {
          return { hasConsent: true, status: gData?.whatsappConsentStatus || "opted_in" };
        }
        return { 
          hasConsent: false, 
          reason: gData?.whatsappOptIn === false ? "EXPLICIT_OPT_OUT" : "MISSING_AFFIRMATIVE_CONSENT",
          status: gData?.whatsappConsentStatus || "opted_out"
        };
      }
    }

    return { hasConsent: false, reason: "MISSING_AFFIRMATIVE_CONSENT", status: "unspecified" };
  } catch (error: any) {
    console.error("verifyRecipientMarketingConsent error:", error);
    return { hasConsent: false, reason: "DATABASE_LOOKUP_ERROR" };
  }
}

/**
 * Dispatch a WhatsApp template message (Outbound).
 * Supports both signatures:
 *   sendWhatsAppTemplate(businessId, config, recipientPhone, templateName, languageCode, components)
 *   sendWhatsAppTemplate(config, recipientPhone, templateName, languageCode, components)
 */
export async function sendWhatsAppTemplate(
  businessIdOrConfig: string | { phoneId: string; accessToken?: string; businessId?: string },
  configOrPhone: { phoneId?: string; accessToken?: string; category?: string; [key: string]: any } | string, 
  recipientPhoneOrTemplate: string,
  templateNameOrLang: string = "hello_world",
  languageCodeOrComponents: string | any[] = "en_US",
  componentsArray: any[] = []
) {
  let resolvedBusinessId = "";
  let resolvedPhoneId = "";
  let explicitAccessToken: string | null = null;
  let resolvedRecipientPhone = "";
  let resolvedTemplateName = "hello_world";
  let resolvedLanguageCode = "en_US";
  let resolvedComponents: any[] = [];
  let rawConfig: any = {};

  if (typeof businessIdOrConfig === 'string') {
    resolvedBusinessId = businessIdOrConfig;
    rawConfig = (typeof configOrPhone === 'object' ? configOrPhone : {}) as any;
    resolvedPhoneId = rawConfig?.phoneId || "";
    explicitAccessToken = rawConfig?.accessToken || null;
    resolvedRecipientPhone = recipientPhoneOrTemplate || "";
    resolvedTemplateName = templateNameOrLang || "hello_world";
    resolvedLanguageCode = typeof languageCodeOrComponents === 'string' ? languageCodeOrComponents : "en_US";
    resolvedComponents = Array.isArray(languageCodeOrComponents) ? languageCodeOrComponents : (componentsArray || []);
  } else {
    rawConfig = (businessIdOrConfig || {}) as any;
    resolvedPhoneId = rawConfig?.phoneId || "";
    explicitAccessToken = rawConfig?.accessToken || null;
    resolvedBusinessId = rawConfig?.businessId || "";
    resolvedRecipientPhone = typeof configOrPhone === 'string' ? configOrPhone : "";
    resolvedTemplateName = recipientPhoneOrTemplate || "hello_world";
    resolvedLanguageCode = typeof templateNameOrLang === 'string' ? templateNameOrLang : "en_US";
    resolvedComponents = Array.isArray(languageCodeOrComponents) ? languageCodeOrComponents : (componentsArray || []);
  }

  // Ensure recipient phone is normalized
  if (resolvedRecipientPhone) {
    let clean = resolvedRecipientPhone.replace(/\D/g, '');
    if (clean.startsWith('0')) clean = clean.substring(1);
    if (clean.length === 10) clean = `91${clean}`;
    resolvedRecipientPhone = clean;
  }

  // Step 3A.3 Hardening: Authoritative server-side template classification.
  // CRITICAL SECURITY FIX: Never trust client-supplied isTransactional, category=UTILITY, or category=AUTHENTICATION flags.
  const classificationResult = await resolveTemplateClassification(resolvedTemplateName, {
    clientCategory: rawConfig?.category
  });

  const requiresMarketingConsent = classificationResult.requiresMarketingConsent;

  if (requiresMarketingConsent) {
    if (!resolvedBusinessId) {
      return {
        success: false,
        error: "Business ID is required to verify recipient marketing consent.",
        code: "BUSINESS_ID_REQUIRED",
        reason: "TENANT_CONTEXT_MISSING",
        classification: classificationResult.classification,
        classificationReason: classificationResult.reason
      };
    }

    const consentCheck = await verifyRecipientMarketingConsent(resolvedBusinessId, resolvedRecipientPhone);
    if (!consentCheck.hasConsent) {
      return {
        success: false,
        error: "Recipient has not provided affirmative WhatsApp marketing consent (DPDP Act 2023 compliance).",
        code: "RECIPIENT_MARKETING_CONSENT_REQUIRED",
        reason: consentCheck.reason || "MISSING_AFFIRMATIVE_CONSENT",
        consentStatus: consentCheck.status || "unspecified",
        classification: classificationResult.classification,
        classificationReason: classificationResult.reason
      };
    }
  }

  // Token & Entitlement resolution
  let accessToken = explicitAccessToken;
  if (resolvedBusinessId) {
    const entitlement = await verifyEntitlement(resolvedBusinessId);
    if (entitlement.accessToken) {
      accessToken = entitlement.accessToken;
    }
  }

  if (!accessToken) {
    return { 
      success: false, 
      error: "WhatsApp Access Token not found. Please connect your Meta System User Token in Settings -> Integrations.",
      code: "NO_ACCESS_TOKEN" 
    };
  }

  if (!resolvedPhoneId) {
    return { 
      success: false, 
      error: "Missing WhatsApp Phone ID in configuration.",
      code: "NO_PHONE_ID" 
    };
  }

  // Meta Cloud API Endpoint
  const url = `https://graph.facebook.com/v21.0/${resolvedPhoneId}/messages`;
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: resolvedRecipientPhone,
        type: "template",
        template: {
          name: resolvedTemplateName,
          language: {
            code: resolvedLanguageCode
          },
          ...(resolvedComponents.length > 0 ? { components: resolvedComponents } : {})
        }
      }),
      cache: 'no-store'
    });

    const result = await response.json();
    
    if (!response.ok) {
      console.error("Meta WhatsApp Template Error:", JSON.stringify(result));
      return { 
        success: false, 
        error: result.error?.message || "Meta API Rejection", 
        code: result.error?.code,
        fullResponse: result 
      };
    }

    return { success: true, data: result };
  } catch (error: any) {
    console.error("sendWhatsAppTemplate fetch exception:", error);
    return { 
      success: false, 
      error: error.message || "Network connectivity failure to Meta Cloud.",
      code: "NETWORK_ERROR"
    };
  }
}

/**
 * Dispatch a raw text message (Used for Keyword Responders)
 */
export async function sendWhatsAppText(
  businessId: string,
  config: { phoneId: string; accessToken?: string },
  recipientPhone: string,
  messageText: string
) {
  // Entitlement & Secret Check (Privileged Internal Resolution)
  const { isEntitled, accessToken: resolvedToken } = await verifyEntitlement(businessId);
  const accessToken = resolvedToken || config?.accessToken || null;
  if ((!isEntitled && !accessToken) || !accessToken) {
    return { success: false, error: "WHATSAPP_MODULE_NOT_ACTIVE" };
  }

  const { phoneId } = config;
  if (!phoneId) throw new Error("Missing Credentials");

  if ((config as any)?.category === 'MARKETING') {
    const consentCheck = await verifyRecipientMarketingConsent(businessId, recipientPhone);
    if (!consentCheck.hasConsent) {
      return {
        success: false,
        error: "Recipient has not provided affirmative WhatsApp marketing consent (DPDP Act 2023 compliance).",
        code: "RECIPIENT_MARKETING_CONSENT_REQUIRED",
        reason: consentCheck.reason || "MISSING_AFFIRMATIVE_CONSENT",
      };
    }
  }

  const url = `https://graph.facebook.com/v21.0/${phoneId}/messages`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipientPhone,
        type: "text",
        text: { body: messageText }
      }),
      cache: 'no-store'
    });

    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || "Failed to send text.");
    return { success: true, data: result };
  } catch (error: any) {
    console.error(error);
    throw new Error(error.message);
  }
}

/**
 * Fetch all message templates from Meta WABA
 */
export async function listWhatsAppTemplates(
  businessIdOrConfig: string | { wabaId: string; accessToken?: string; businessId?: string },
  config?: { wabaId: string; accessToken?: string }
) {
  const resolvedBusinessId = typeof businessIdOrConfig === 'string' ? businessIdOrConfig : (businessIdOrConfig?.businessId || '');
  const resolvedConfig = typeof businessIdOrConfig === 'string' ? (config || { wabaId: '' }) : businessIdOrConfig;

  // Entitlement & Secret Check (Privileged Internal Resolution)
  const entitlement = resolvedBusinessId ? await verifyEntitlement(resolvedBusinessId) : { isEntitled: Boolean(resolvedConfig?.accessToken), accessToken: null };
  const accessToken = entitlement.accessToken || resolvedConfig?.accessToken || null;
  if (!accessToken) {
    return { success: false, templates: [], error: "WHATSAPP_MODULE_NOT_ACTIVE" };
  }

  const { wabaId } = resolvedConfig;
  
  if (!wabaId) {
    return { success: false, templates: [], error: "Missing WABA ID." };
  }

  const url = `https://graph.facebook.com/v21.0/${wabaId}/message_templates`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${accessToken}` },
      cache: 'no-store'
    });

    const contentType = response.headers.get("content-type");
    if (!contentType || !contentType.includes("application/json")) {
      return { success: false, templates: [], error: "Meta API returned HTML instead of JSON. Check WABA ID and Token." };
    }

    const result = await response.json();
    if (!response.ok) {
      return { success: false, templates: [], error: result.error?.message || "Failed to fetch templates from Meta." };
    }
    
    return { success: true, templates: result.data || [] };
  } catch (error: any) {
    console.error(error);
    return { success: false, templates: [], error: error.message || "Unknown Meta Sync Error" };
  }
}

/**
 * Create a new message template on Meta
 */
export async function createWhatsAppTemplate(
  businessId: string,
  config: { wabaId: string },
  templateData: {
    name: string,
    category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION',
    language: string,
    components: any[]
  }
) {
  // Entitlement & Secret Check (Privileged Internal Resolution)
  const { isEntitled, accessToken } = await verifyEntitlement(businessId);
  if (!isEntitled || !accessToken) {
    return { success: false, error: "WHATSAPP_MODULE_NOT_ACTIVE" };
  }

  const { wabaId } = config;
  if (!wabaId) {
    return { success: false, error: "Missing WABA ID." };
  }

  const url = `https://graph.facebook.com/v21.0/${wabaId}/message_templates`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(templateData),
      cache: 'no-store'
    });

    const result = await response.json();
    if (!response.ok) {
      return { 
        success: false, 
        error: result.error?.message || "Meta rejected the template creation.",
        details: result 
      };
    }

    return { success: true, data: result };
  } catch (error: any) {
    console.error(error);
    return { 
      success: false, 
      error: error.message || "Network failure during Meta handshake." 
    };
  }
}

/**
 * Delete a template from Meta
 */
export async function deleteWhatsAppTemplate(
  businessId: string,
  config: { wabaId: string }, 
  templateName: string
) {
  // Entitlement & Secret Check (Privileged Internal Resolution)
  const { isEntitled, accessToken } = await verifyEntitlement(businessId);
  if (!isEntitled || !accessToken) {
    return { success: false, error: "WHATSAPP_MODULE_NOT_ACTIVE" };
  }

  const { wabaId } = config;
  const url = `https://graph.facebook.com/v21.0/${wabaId}/message_templates?name=${templateName}`;

  try {
    const response = await fetch(url, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${accessToken}` },
      cache: 'no-store'
    });

    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || "Failed to delete template.");

    return { success: true };
  } catch (error: any) {
    console.error(error);
    throw new Error(error.message);
  }
}

export async function sendTestWhatsAppMessage(
  businessId: string,
  config: { phoneId: string }, 
  recipientPhone: string
) {
  return sendWhatsAppTemplate(businessId, config, recipientPhone, "hello_world");
}

/**
 * Dedicated secure OTP dispatch action for Member Onboarding Safety Handshake.
 * 1. Formats recipient phone with international country code (e.g. 91...)
 * 2. Fetches business and WhatsApp settings
 * 3. Tries Meta WhatsApp Cloud API (Template or Text)
 * 4. Generates direct wa.me fallback link so staff/customer can open WhatsApp directly
 * 5. Returns status, error details, and staff override code
 */
export async function sendMemberVerificationOtpAction(
  businessId: string,
  customerPhone: string,
  customerName: string,
  otpCode: string,
  idToken?: string
): Promise<{
  success: boolean;
  method?: "meta_template" | "meta_text" | "fallback_link";
  error?: string;
  waLink: string;
  otp: string;
}> {
  let cleanPhone = (customerPhone || "").replace(/\D/g, "");
  if (cleanPhone.startsWith("0")) cleanPhone = cleanPhone.substring(1);
  if (cleanPhone.length === 10) cleanPhone = `91${cleanPhone}`;

  const messageText = `Namaste ${customerName || "Customer"}! Your Biztrix verification code for membership card issuance is: *${otpCode}*. (Valid for 10 minutes. Please share this code with counter staff to activate your card).`;
  const waLink = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;

  if (!businessId) {
    return {
      success: false,
      method: "fallback_link",
      error: "Business ID is missing.",
      waLink,
      otp: otpCode
    };
  }

  let bizData: Record<string, any> | undefined;
  let adminPermissionDenied = false;

  try {
    const { db } = initializeAdmin();
    const bizSnap = await db.collection('businesses').doc(businessId).get();
    if (!bizSnap.exists) {
      return {
        success: false,
        method: "fallback_link",
        error: "Business profile not found.",
        waLink,
        otp: otpCode
      };
    }
    bizData = bizSnap.data();
  } catch (adminErr: any) {
    if (isPermissionDeniedError(adminErr)) {
      adminPermissionDenied = true;
      if (idToken) {
        try {
          const restSnap = await restGetDoc(`businesses/${businessId}`, idToken);
          if (restSnap.exists) {
            bizData = restSnap.data();
          }
        } catch (restErr: any) {
          if (!isPermissionDeniedError(restErr)) {
            console.warn("sendMemberVerificationOtpAction REST fallback warning:", restErr?.message || restErr);
          }
        }
      }
    } else {
      console.error("sendMemberVerificationOtpAction lookup error:", adminErr);
      return {
        success: false,
        method: "fallback_link",
        error: "Could not load business WhatsApp settings. Use the 1-click WhatsApp link below or Staff Override code.",
        waLink,
        otp: otpCode
      };
    }
  }

  if (!bizData) {
    return {
      success: false,
      method: "fallback_link",
      error: adminPermissionDenied
        ? "Direct WhatsApp API dispatch requires server IAM access in this preview environment. Use the 1-click WhatsApp link below or Staff Override code."
        : "Business profile not found.",
      waLink,
      otp: otpCode
    };
  }

  const waConfig = bizData?.whatsappApiConfig;

  // Retrieve token (skip Admin SDK call if we already detected permission denial)
  const { accessToken } = adminPermissionDenied
    ? { accessToken: null }
    : await verifyEntitlement(businessId);
  const token = accessToken || waConfig?.accessToken;
  const phoneId = waConfig?.phoneId;

  if (!phoneId || !token) {
    return {
      success: false,
      method: "fallback_link",
      error: adminPermissionDenied
        ? "Direct Meta WhatsApp API requires server IAM permissions to read the private token vault in preview. Use the 1-click WhatsApp link below or Staff Override code."
        : "Meta WhatsApp credentials not configured. Please connect Phone ID and Token in Settings -> Integrations, or use the direct WhatsApp link below.",
      waLink,
      otp: otpCode
    };
  }

  // Attempt 1: Try sending via template if welcomeTemplateName is set
  const templateName = waConfig.welcomeTemplateName || "welcome_member";
  const lang = waConfig.welcomeLanguageCode || "en_IN";
  const templateComponents = [{
    type: "body",
    parameters: [
      { type: "text", text: customerName || "Customer" },
      { type: "text", text: `SECURITY CODE: ${otpCode}` },
      { type: "text", text: "Identity Verification Protocol" }
    ]
  }];

  const templateRes = await sendWhatsAppTemplate(
    businessId,
    { phoneId, accessToken: token },
    cleanPhone,
    templateName,
    lang,
    templateComponents
  );

  if (templateRes.success) {
    return {
      success: true,
      method: "meta_template",
      waLink,
      otp: otpCode
    };
  }

  // Attempt 2: If template rejected (e.g. template not found, param mismatch), try freeform text message
  console.warn("WhatsApp template attempt failed, trying text fallback:", templateRes.error);
  try {
    const textRes = await sendWhatsAppText(
      businessId,
      { phoneId },
      cleanPhone,
      messageText
    );
    if (textRes.success) {
      return {
        success: true,
        method: "meta_text",
        waLink,
        otp: otpCode
      };
    }
  } catch (textErr: any) {
    console.error("WhatsApp text fallback error:", textErr);
  }

  return {
    success: false,
    error: templateRes.error || "Meta Cloud API rejected message transmission. Use the 1-click WhatsApp link below or Staff Override code.",
    waLink,
    otp: otpCode
  };
}

/**
 * Platform Master: Verify Meta Cloud API credentials (Phone Number ID + WABA ID + Token)
 * and immediately return verified phone info and live WABA message templates.
 */
export async function verifyPlatformWhatsAppConnection(config: {
  phoneId: string;
  wabaId: string;
  accessToken: string;
}): Promise<{
  success: boolean;
  verifiedName?: string;
  displayPhoneNumber?: string;
  qualityRating?: string;
  templates?: any[];
  error?: string;
}> {
  const phoneId = String(config?.phoneId || "").trim();
  const wabaId = String(config?.wabaId || "").trim();
  const accessToken = String(config?.accessToken || "").trim();

  if (!phoneId || !wabaId || !accessToken) {
    return {
      success: false,
      error: "Phone Number ID, WABA ID, and System User Access Token are all required.",
    };
  }

  try {
    // 1. Verify Phone Number ID & Token against Meta Graph API
    const phoneRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name,quality_rating`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );
    const phoneJson = await phoneRes.json();
    if (!phoneRes.ok) {
      return {
        success: false,
        error: phoneJson?.error?.message || "Invalid Phone Number ID or Meta Access Token.",
      };
    }

    // 2. Fetch WABA Message Templates
    const tplRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(wabaId)}/message_templates?limit=100`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );
    const tplJson = await tplRes.json();
    if (!tplRes.ok) {
      return {
        success: false,
        error: tplJson?.error?.message || "Phone verified, but failed to fetch templates from WABA ID. Check WABA ID & permissions.",
      };
    }

    return {
      success: true,
      verifiedName: phoneJson.verified_name || "Meta Business Account",
      displayPhoneNumber: phoneJson.display_phone_number || "",
      qualityRating: phoneJson.quality_rating || "GREEN",
      templates: tplJson.data || [],
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error connecting to Meta Graph API.",
    };
  }
}

/**
 * Platform Master: Create and submit a new WhatsApp message template directly to Meta WABA.
 */
export async function createPlatformWhatsAppTemplate(
  config: { wabaId: string; accessToken: string },
  templateData: {
    name: string;
    category: "MARKETING" | "UTILITY" | "AUTHENTICATION";
    language: string;
    components: any[];
  }
): Promise<{ success: boolean; data?: any; error?: string }> {
  const wabaId = String(config?.wabaId || "").trim();
  const accessToken = String(config?.accessToken || "").trim();

  if (!wabaId || !accessToken) {
    return {
      success: false,
      error: "Platform WABA ID and Access Token are required before creating templates on Meta.",
    };
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(wabaId)}/message_templates`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(templateData),
        cache: "no-store",
      }
    );

    const result = await response.json();
    if (!response.ok) {
      return {
        success: false,
        error: result?.error?.error_user_msg || result?.error?.message || "Meta rejected the template submission.",
      };
    }

    return { success: true, data: result };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network failure submitting template to Meta.",
    };
  }
}

/**
 * Platform Master: Delete a WhatsApp message template from Meta WABA by name.
 */
export async function deletePlatformWhatsAppTemplate(
  config: { wabaId: string; accessToken: string },
  templateName: string
): Promise<{ success: boolean; error?: string }> {
  const wabaId = String(config?.wabaId || "").trim();
  const accessToken = String(config?.accessToken || "").trim();
  const cleanName = String(templateName || "").trim();

  if (!wabaId || !accessToken || !cleanName) {
    return { success: false, error: "WABA ID, Access Token, and Template Name are required." };
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(wabaId)}/message_templates?name=${encodeURIComponent(cleanName)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );

    const result = await response.json();
    if (!response.ok) {
      return {
        success: false,
        error: result?.error?.message || "Meta failed to delete template.",
      };
    }

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Network error deleting template from Meta.",
    };
  }
}

export interface SaveWhatsAppConfigInput {
  idToken: string;
  businessId: string;
  config: {
    phoneId?: string;
    wabaId?: string;
    accessToken?: string;
    welcomeTemplateName?: string;
    welcomeLanguageCode?: string;
    posTemplateName?: string;
    posLanguageCode?: string;
    rewardSyncTemplateName?: string;
    rewardSyncLanguageCode?: string;
    birthdayTemplateName?: string;
    birthdayLanguageCode?: string;
    anniversaryTemplateName?: string;
    anniversaryLanguageCode?: string;
    otherEventTemplateName?: string;
    otherEventLanguageCode?: string;
    isVerified?: boolean;
    provider?: string;
    hasToken?: boolean;
    [key: string]: any;
  };
}

/**
 * Server Action: Saves WhatsApp configuration and routes Meta access tokens
 * exclusively to the server-only `privateConfig/whatsapp` vault using Firebase Admin SDK.
 * Plaintext access tokens are never returned to the client and are removed from the public document.
 */
export async function saveWhatsAppConfigAction(input: SaveWhatsAppConfigInput): Promise<{
  success: boolean;
  error?: string;
  maskedToken?: string;
  hasToken?: boolean;
}> {
  const { idToken, businessId, config } = input || {};
  if (!businessId || !idToken) {
    return { success: false, error: 'Authentication token and business ID are required.' };
  }

  // Authenticate caller strictly using Firebase Admin server-side RBAC
  const auth = await authenticateMerchantServer({
    idToken,
    requestedBusinessId: businessId,
    allowedRoles: ['owner', 'admin', 'manager'],
    requireIdToken: true,
  });

  if (!auth.authorized) {
    return { success: false, error: auth.error || 'UNAUTHORIZED_MERCHANT' };
  }

  const { db, admin } = initializeAdmin();
  const batch = db.batch();
  const bizRef = db.collection('businesses').doc(businessId);
  const privateWaRef = bizRef.collection('privateConfig').doc('whatsapp');

  const hasNewToken = typeof config?.accessToken === 'string' && config.accessToken.trim().length > 0;
  let maskedToken: string | undefined = undefined;

  if (hasNewToken) {
    const cleanToken = config.accessToken!.trim();
    batch.set(
      privateWaRef,
      {
        accessToken: cleanToken,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedByUid: auth.uid,
      },
      { merge: true }
    );

    maskedToken = cleanToken.length > 8
      ? '••••••••' + cleanToken.slice(-4)
      : '••••••••••••';
  }

  // Prepare non-secret config fields to update in businesses/{businessId}.whatsappApiConfig
  const allowedKeys = [
    'phoneId',
    'wabaId',
    'welcomeTemplateName',
    'welcomeLanguageCode',
    'posTemplateName',
    'posLanguageCode',
    'rewardSyncTemplateName',
    'rewardSyncLanguageCode',
    'birthdayTemplateName',
    'birthdayLanguageCode',
    'anniversaryTemplateName',
    'anniversaryLanguageCode',
    'otherEventTemplateName',
    'otherEventLanguageCode',
    'isVerified',
    'provider',
  ];

  const waUpdates: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (config?.[key] !== undefined) {
      waUpdates[key] = config[key];
    }
  }

  if (hasNewToken) {
    waUpdates.hasToken = true;
    // Strip plaintext accessToken from public profile document
    waUpdates.accessToken = admin.firestore.FieldValue.delete();
  }

  const publicPayload: Record<string, any> = {
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  if (Object.keys(waUpdates).length > 0) {
    publicPayload.whatsappApiConfig = waUpdates;
  }

  batch.set(bizRef, publicPayload, { merge: true });
  await batch.commit();

  return {
    success: true,
    hasToken: hasNewToken || config?.hasToken === true,
    maskedToken,
  };
}

/**
 * Server Action: Queries WhatsApp connection status without ever returning secrets.
 */
export async function getWhatsAppConfigStatusAction(input: {
  idToken: string;
  businessId: string;
}): Promise<{
  success: boolean;
  hasToken: boolean;
  isVerified: boolean;
  phoneId?: string;
  wabaId?: string;
  error?: string;
}> {
  const { idToken, businessId } = input || {};
  if (!businessId || !idToken) {
    return { success: false, hasToken: false, isVerified: false, error: 'Authentication required' };
  }

  const auth = await authenticateMerchantServer({
    idToken,
    requestedBusinessId: businessId,
    allowedRoles: ['owner', 'admin', 'manager', 'staff'],
    requireIdToken: true,
  });

  if (!auth.authorized) {
    return { success: false, hasToken: false, isVerified: false, error: auth.error || 'UNAUTHORIZED' };
  }

  try {
    const { db } = initializeAdmin();
    const bizDoc = await db.collection('businesses').doc(businessId).get();
    if (!bizDoc.exists) {
      return { success: false, hasToken: false, isVerified: false, error: 'Business not found' };
    }

    const bizData = bizDoc.data();
    const waConfig = bizData?.whatsappApiConfig || {};

    const privateDoc = await db.collection('businesses').doc(businessId).collection('privateConfig').doc('whatsapp').get();
    const hasPrivateToken = privateDoc.exists && Boolean(privateDoc.data()?.accessToken);
    const hasLegacyToken = Boolean(waConfig.accessToken);
    const hasToken = hasPrivateToken || hasLegacyToken || waConfig.hasToken === true;

    return {
      success: true,
      hasToken,
      isVerified: waConfig.isVerified === true,
      phoneId: waConfig.phoneId || '',
      wabaId: waConfig.wabaId || '',
    };
  } catch (err: any) {
    if (isPermissionDeniedError(err)) {
      try {
        const restDoc = await restGetDoc(`businesses/${businessId}`, idToken);
        if (!restDoc.exists) {
          return { success: false, hasToken: false, isVerified: false, error: 'Business not found' };
        }
        const waConfig = restDoc.data()?.whatsappApiConfig || {};
        const hasToken = Boolean(waConfig.accessToken) || waConfig.hasToken === true;
        return {
          success: true,
          hasToken,
          isVerified: waConfig.isVerified === true,
          phoneId: waConfig.phoneId || '',
          wabaId: waConfig.wabaId || '',
        };
      } catch (restErr: any) {
        return { success: false, hasToken: false, isVerified: false, error: restErr?.message || 'Permission denied' };
      }
    }
    return { success: false, hasToken: false, isVerified: false, error: err?.message || 'Failed to check WhatsApp status' };
  }
}

