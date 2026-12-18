/**
 * @fileOverview Statutory and Compliance Version Constants for Biztrix AI (Skill Matrix).
 * Aligns with published legal documents dated December 10, 2026.
 */

export const COMPLIANCE_CONSTANTS = {
  // Published Legal Documents Version (matches /terms, /privacy, /dpa, /refund, etc.)
  TERMS_VERSION: "2026-12-10",
  PRIVACY_POLICY_VERSION: "2026-12-10",
  DPA_VERSION: "2026-12-10",
  COOKIE_POLICY_VERSION: "2026-12-10",
  GRIEVANCE_POLICY_VERSION: "2026-12-10",
  DATA_DELETION_POLICY_VERSION: "2026-12-10",

  // Specific Consent Purpose Identifiers
  PURPOSES: {
    PLATFORM_TERMS: "platform_terms_acceptance",
    PRIVACY_NOTICE: "privacy_notice_acknowledgement",
    WHATSAPP_MARKETING: "whatsapp_marketing_opt_in",
  },

  // Consent Status Enums
  STATUS: {
    GRANTED: "granted",
    WITHDRAWN: "withdrawn",
    PENDING: "pending",
    OPTED_IN: "opted_in",
    OPTED_OUT: "opted_out",
  },

  // Standard Opt-Out Keywords for WhatsApp Webhook
  OPT_OUT_KEYWORDS: ["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"] as const,

  // Recognized Affirmative Opt-In Keywords / Phrases for Inbound WhatsApp Verification
  OPT_IN_KEYWORDS: [
    "YES",
    "OPT IN",
    "OPT-IN",
    "OPTIN",
    "SUBSCRIBE",
    "START",
    "AGREE",
    "I AGREE",
    "JOIN",
    "YES OPT IN",
    "YES SUBSCRIBE",
    "ALLOW MARKETING",
    "ALLOW PROMOTIONS",
  ] as const,

  // Consent Verification Levels (Strictly separates digital verification from manual attestation)
  VERIFICATION_LEVELS: {
    VERIFIED_INBOUND: "verified_inbound",
    MANUALLY_ATTESTED: "manually_attested",
    NONE: "none",
  } as const,

  // Standard attestation text required for manually attested physical paper consent forms
  MANUAL_PAPER_ATTESTATION_STATEMENT:
    "Authorized business representative attests that genuine signed physical customer permission for WhatsApp promotional messaging was obtained. Not independently digitally verified by Biztrix.",

  // Entity Details
  ENTITY: {
    TRADE_NAME: "Skill Matrix",
    STRUCTURE: "Sole Proprietorship",
    OFFICIAL_EMAIL: "support@biztrix.in",
    ADDRESS: "Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG.",
  },
} as const;

export type ConsentPurpose = typeof COMPLIANCE_CONSTANTS.PURPOSES[keyof typeof COMPLIANCE_CONSTANTS.PURPOSES];
export type ConsentStatus = typeof COMPLIANCE_CONSTANTS.STATUS[keyof typeof COMPLIANCE_CONSTANTS.STATUS];
export type ConsentVerificationLevel =
  typeof COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS[keyof typeof COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS];

/**
 * Evaluates whether an inbound WhatsApp message text expresses an explicit,
 * unambiguous affirmative opt-in action for promotional messaging.
 * Rejects opt-out keywords, negations, and unrelated conversational messages.
 */
export function isAffirmativeWhatsAppOptInText(rawText: string | null | undefined): boolean {
  if (!rawText || typeof rawText !== "string") return false;
  const normalized = rawText
    .trim()
    .toUpperCase()
    .replace(/[!.,?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return false;

  // Never treat opt-out or negative responses as opt-in
  if ((COMPLIANCE_CONSTANTS.OPT_OUT_KEYWORDS as readonly string[]).includes(normalized)) {
    return false;
  }
  if (/^(NO|NOPE|DON'?T|DO NOT|NEVER|OPT[\s-]?OUT)\b/.test(normalized)) {
    return false;
  }

  return (COMPLIANCE_CONSTANTS.OPT_IN_KEYWORDS as readonly string[]).includes(normalized);
}

/**
 * Authoritative Server-Controlled Transactional & Authentication Template Registry.
 * Only verified operational templates tied to an active order, invoice, service ticket,
 * identity verification, or system handshake may be registered here.
 * 
 * Mixed promotional/transactional templates are STRICTLY FORBIDDEN from this registry.
 */
export interface TrustedTemplateDefinition {
  name: string;
  category: 'TRANSACTIONAL' | 'AUTHENTICATION';
  description: string;
  allowedContexts: string[];
}

export const TRUSTED_TRANSACTIONAL_REGISTRY: Record<string, TrustedTemplateDefinition> = {
  // Developer & System Handshake
  hello_world: {
    name: 'hello_world',
    category: 'TRANSACTIONAL',
    description: 'Meta developer connectivity test handshake',
    allowedContexts: ['system_test', 'handshake'],
  },
  // In-store Billing & Invoicing
  pos_invoice: {
    name: 'pos_invoice',
    category: 'TRANSACTIONAL',
    description: 'Counter POS bill and receipt delivery',
    allowedContexts: ['pos_billing', 'counter_sale'],
  },
  pos_receipt: {
    name: 'pos_receipt',
    category: 'TRANSACTIONAL',
    description: 'Payment confirmation and digital POS receipt',
    allowedContexts: ['pos_billing', 'payment_receipt'],
  },
  invoice_share: {
    name: 'invoice_share',
    category: 'TRANSACTIONAL',
    description: 'Digital tax invoice document transmission',
    allowedContexts: ['invoice_delivery', 'tax_invoice'],
  },
  // Member Enrollment & Identity Verification
  welcome_member: {
    name: 'welcome_member',
    category: 'TRANSACTIONAL',
    description: 'Membership card activation and enrollment confirmation',
    allowedContexts: ['member_onboarding', 'card_activation'],
  },
  member_verification: {
    name: 'member_verification',
    category: 'AUTHENTICATION',
    description: 'Member identity verification handshake',
    allowedContexts: ['member_verification', 'id_handshake'],
  },
  // Security OTPs & Authentication
  otp_verify: {
    name: 'otp_verify',
    category: 'AUTHENTICATION',
    description: 'One-time password for identity verification',
    allowedContexts: ['otp_delivery', 'security_verification'],
  },
  auth_otp: {
    name: 'auth_otp',
    category: 'AUTHENTICATION',
    description: 'Account authentication OTP code',
    allowedContexts: ['auth_verification', 'login_otp'],
  },
  // Loyalty Ledger Sync
  reward_sync_alert: {
    name: 'reward_sync_alert',
    category: 'TRANSACTIONAL',
    description: 'Transactional reward points balance and ledger update',
    allowedContexts: ['loyalty_ledger', 'points_update'],
  },
  // Order Updates
  order_update: {
    name: 'order_update',
    category: 'TRANSACTIONAL',
    description: 'Operational order processing and dispatch status update',
    allowedContexts: ['order_tracking', 'fulfillment_update'],
  },
  order_status_update: {
    name: 'order_status_update',
    category: 'TRANSACTIONAL',
    description: 'Operational storefront order status update',
    allowedContexts: ['order_tracking', 'fulfillment_update'],
  },
  // Booking & Appointment Management
  booking_confirmation: {
    name: 'booking_confirmation',
    category: 'TRANSACTIONAL',
    description: 'Operational service booking confirmation',
    allowedContexts: ['booking_fulfillment', 'schedule_confirmation'],
  },
  appointment_reminder: {
    name: 'appointment_reminder',
    category: 'TRANSACTIONAL',
    description: 'Operational appointment time reminder notification',
    allowedContexts: ['appointment_reminder', 'schedule_notice'],
  },
  // Support, Tickets & Grievance Complaints
  ticket_update: {
    name: 'ticket_update',
    category: 'TRANSACTIONAL',
    description: 'Customer service ticket status change update',
    allowedContexts: ['support_ticket', 'service_resolution'],
  },
  complaint_update: {
    name: 'complaint_update',
    category: 'TRANSACTIONAL',
    description: 'Formal customer complaint investigation update',
    allowedContexts: ['complaint_resolution', 'ticket_progress'],
  },
  ticket_status_update: {
    name: 'ticket_status_update',
    category: 'TRANSACTIONAL',
    description: 'Customer grievance ticket resolution notification',
    allowedContexts: ['support_ticket', 'ticket_status'],
  },
  // Field Operations & Installation Services
  installation_update: {
    name: 'installation_update',
    category: 'TRANSACTIONAL',
    description: 'Solar/hardware system installation progress and milestone status',
    allowedContexts: ['installation_milestone', 'field_ops'],
  },
  service_update: {
    name: 'service_update',
    category: 'TRANSACTIONAL',
    description: 'Field service ticket resolution update',
    allowedContexts: ['maintenance_service', 'service_ticket'],
  },
  quotation_share: {
    name: 'quotation_share',
    category: 'TRANSACTIONAL',
    description: 'Customer-requested quotation and estimate document delivery',
    allowedContexts: ['quotation_requested', 'estimate_delivery'],
  },
  reference_alert: {
    name: 'reference_alert',
    category: 'TRANSACTIONAL',
    description: 'Member reference notice on new enrollment',
    allowedContexts: ['loyalty_members', 'reference_notice'],
  },
  account_cleanup_alert: {
    name: 'account_cleanup_alert',
    category: 'TRANSACTIONAL',
    description: 'Tenant account lifecycle, expiry, and data retention warning',
    allowedContexts: ['tenant_maintenance', 'account_retention'],
  },
};

/**
 * Known Transactional Templates Whitelist (Set for fast O(1) membership check)
 */
export const KNOWN_TRANSACTIONAL_TEMPLATES = new Set(Object.keys(TRUSTED_TRANSACTIONAL_REGISTRY));

export type TemplateClassification = 
  | 'TRANSACTIONAL' 
  | 'AUTHENTICATION' 
  | 'MARKETING' 
  | 'UNVERIFIED';

export interface TemplateClassificationResult {
  classification: TemplateClassification;
  isTransactional: boolean;
  requiresMarketingConsent: boolean;
  reason: string;
  source: 'registry' | 'client_declared' | 'unverified_fallback';
}

export const GRIEVANCE_FRAMEWORKS = {
  IT_RULES_RULE_3_2: 'it_rules_rule_3_2',
  COMMERCIAL_CONTRACT: 'commercial_contract',
  PENDING_LEGAL_REVIEW: 'pending_legal_review',
  // Backwards compatibility aliases
  INTERMEDIARY: 'it_rules_rule_3_2',
  COMMERCIAL_B2B: 'commercial_contract',
} as const;

export type GrievanceFramework = (typeof GRIEVANCE_FRAMEWORKS)[keyof typeof GRIEVANCE_FRAMEWORKS];

/**
 * Legal applicability classification for Intermediary Status under Section 2(1)(w) of IT Act, 2000.
 * Intermediary obligations under Rule 3(2) only arise where Biztrix actually hosts public digital
 * storefront content or acts as an intermediary for electronic record transmission.
 * Cannot be inferred from grievance category alone.
 */
export type IntermediaryApplicability =
  | 'applicable'            // Conclusively established: Biztrix hosts public storefront/content for this complaint
  | 'inapplicable'          // Not an intermediary function: Internal B2B SaaS, POS billing, accounting, credentials
  | 'pending_legal_review'; // Unconfirmed: Category selected but active hosted storefront not confirmed; requires manual review

export const GRIEVANCE_CATEGORIES = {
  INTERMEDIARY_CONTENT_ABUSE: 'intermediary_content_abuse',
  ACCOUNT_LOGIN: 'account_login',
  PRIVACY_PERSONAL_DATA: 'privacy_personal_data',
  WHATSAPP_CONSENT: 'whatsapp_consent',
  BILLING_SUBSCRIPTION: 'billing_subscription',
  PAYMENT_REFUND: 'payment_refund',
  SECURITY_UNAUTHORIZED_ACCESS: 'security_unauthorized_access',
  OTHER: 'other',
} as const;

export type GrievanceCategory = (typeof GRIEVANCE_CATEGORIES)[keyof typeof GRIEVANCE_CATEGORIES];

export const GRIEVANCE_CATEGORY_LABELS: Record<GrievanceCategory, string> = {
  intermediary_content_abuse: 'Merchant Storefront Content & Abuse (IT Rule 3(2))',
  account_login: 'Account Access & Login Issues (B2B)',
  privacy_personal_data: 'Privacy & Personal Data Inquiries',
  whatsapp_consent: 'WhatsApp Messaging & Consent',
  billing_subscription: 'B2B Billing & Subscription Disputes',
  payment_refund: 'Payment Gateway & Refund Reconciliation',
  security_unauthorized_access: 'Security Vulnerability & Technical Report',
  other: 'General Grievance / Other',
};

/**
 * Helper to determine if a grievance category is nominally related to intermediary content reports.
 * NOTE: As required by Step 3B.4.2, selecting this category DOES NOT automatically make Biztrix an intermediary.
 * True intermediary status requires factual determination of whether Biztrix hosts public storefront content
 * for that specific complaint; if not conclusively established, it must be marked for manual legal review.
 */
export function isIntermediaryCategoryNominal(category: GrievanceCategory): boolean {
  return category === GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE;
}

export const isIntermediaryGrievanceCategory = isIntermediaryCategoryNominal;

export const GRIEVANCE_SLA = {
  ACKNOWLEDGEMENT_HOURS: 24, // Rule 3(2) statutory acknowledgement target: within 24 hours of receipt
  INTERMEDIARY_RESOLUTION_DAYS: 7, // Rule 3(2) statutory resolution timeline: within 7 days
  COMMERCIAL_RESOLUTION_DAYS: 10, // B2B SaaS contractual review target: 7-10 business days (internal target, not statutory)
} as const;

/**
 * Determines whether the relevant Biztrix functionality actually makes Biztrix an intermediary
 * for a specific complaint.
 * - Does NOT infer intermediary status from category alone.
 * - Confirmed only where Biztrix actively hosts a public digital storefront for that business or reference.
 * - If applicability cannot be established from code/service model, marks as pending_legal_review.
 */
export function determineIntermediaryApplicability(input: {
  category: GrievanceCategory;
  hasActiveHostedStorefront?: boolean;
  hasVerifiedStorefrontReference?: boolean;
}): {
  applicability: IntermediaryApplicability;
  isIntermediary: boolean;
  governingFramework: GrievanceFramework;
  resolutionTarget: string;
  resolutionDays: number;
  isStatutorySla: boolean;
} {
  if (input.category !== GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE) {
    return {
      applicability: 'inapplicable',
      isIntermediary: false,
      governingFramework: GRIEVANCE_FRAMEWORKS.COMMERCIAL_CONTRACT,
      resolutionTarget:
        'Standard internal commercial review target (7–10 business days; internal operational target, not a statutory deadline)',
      resolutionDays: GRIEVANCE_SLA.COMMERCIAL_RESOLUTION_DAYS,
      isStatutorySla: false,
    };
  }

  // Complainant selected intermediary_content_abuse
  // Verify whether Biztrix actually hosts an active public storefront or verified public content
  if (input.hasActiveHostedStorefront || input.hasVerifiedStorefrontReference) {
    return {
      applicability: 'applicable',
      isIntermediary: true,
      governingFramework: GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2,
      resolutionTarget:
        'Within 7 days pursuant to Rule 3(2) of the Information Technology Intermediary Rules, 2021 (Statutory Target)',
      resolutionDays: GRIEVANCE_SLA.INTERMEDIARY_RESOLUTION_DAYS,
      isStatutorySla: true,
    };
  }

  // Cannot establish from current automated context — mark for manual legal review
  // Do NOT claim universal Rule 3(2) coverage
  return {
    applicability: 'pending_legal_review',
    isIntermediary: false,
    governingFramework: GRIEVANCE_FRAMEWORKS.PENDING_LEGAL_REVIEW,
    resolutionTarget:
      'Pending manual legal review of intermediary applicability (Internal Target 7–10 business days unless Rule 3(2) confirmed)',
    resolutionDays: GRIEVANCE_SLA.COMMERCIAL_RESOLUTION_DAYS,
    isStatutorySla: false,
  };
}

export interface GrievanceSlaStatus {
  isAckOverdue: boolean;
  ackRemainingHours: number;
  isResolutionOverdue: boolean;
  resolutionRemainingDays: number | null;
  isStatutorySla: boolean; // True only if Rule 3(2) applicability is confirmed
  slaType: 'statutory_rule_3_2' | 'internal_commercial' | 'pending_assessment';
}

export const GRIEVANCE_STATUSES = {
  SUBMITTED: 'submitted',
  ACKNOWLEDGED: 'acknowledged',
  IN_REVIEW: 'in_review',
  CLARIFICATION_REQUESTED: 'clarification_requested',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
} as const;

export type GrievanceStatus = (typeof GRIEVANCE_STATUSES)[keyof typeof GRIEVANCE_STATUSES];

/**
 * Computes dynamic SLA status (acknowledgement and resolution overdue flags, remaining times,
 * and clear statutory vs internal commercial classification).
 */
export function computeGrievanceSla(record: {
  acknowledgementDeadline?: string;
  isAcknowledged?: boolean;
  resolutionDeadline?: string | null;
  status?: string;
  isIntermediary?: boolean;
  intermediaryApplicability?: IntermediaryApplicability;
  governingFramework?: GrievanceFramework;
}): GrievanceSlaStatus {
  const now = Date.now();
  const ackDeadlineMs = record.acknowledgementDeadline ? new Date(record.acknowledgementDeadline).getTime() : now;
  const isAckOverdue = !record.isAcknowledged && now > ackDeadlineMs;
  const ackRemainingHours = record.isAcknowledged
    ? 0
    : Math.max(0, Math.round((ackDeadlineMs - now) / (3600 * 1000)));

  const resDeadlineMs = record.resolutionDeadline ? new Date(record.resolutionDeadline).getTime() : null;
  const isResolved = record.status === GRIEVANCE_STATUSES.RESOLVED || record.status === GRIEVANCE_STATUSES.CLOSED;
  const isResolutionOverdue = !isResolved && resDeadlineMs !== null && now > resDeadlineMs;
  const resolutionRemainingDays =
    resDeadlineMs !== null && !isResolved
      ? Math.max(0, Math.ceil((resDeadlineMs - now) / (24 * 3600 * 1000)))
      : null;

  const isConfirmedIntermediary =
    record.isIntermediary === true &&
    record.intermediaryApplicability === 'applicable' &&
    record.governingFramework === GRIEVANCE_FRAMEWORKS.IT_RULES_RULE_3_2;

  const isPendingAssessment =
    record.intermediaryApplicability === 'pending_legal_review' ||
    record.governingFramework === GRIEVANCE_FRAMEWORKS.PENDING_LEGAL_REVIEW;

  return {
    isAckOverdue,
    ackRemainingHours,
    isResolutionOverdue,
    resolutionRemainingDays,
    isStatutorySla: isConfirmedIntermediary,
    slaType: isConfirmedIntermediary
      ? 'statutory_rule_3_2'
      : isPendingAssessment
      ? 'pending_assessment'
      : 'internal_commercial',
  };
}

export const DATA_RIGHTS_TYPES = {
  DATA_ACCESS: 'DATA_ACCESS',
  DATA_CORRECTION: 'DATA_CORRECTION',
  DATA_ERASURE: 'DATA_ERASURE',
  PRIVACY_QUERY: 'PRIVACY_QUERY',
  CONSENT_WITHDRAWAL: 'CONSENT_WITHDRAWAL',
} as const;

export type DataRightsType = (typeof DATA_RIGHTS_TYPES)[keyof typeof DATA_RIGHTS_TYPES];

export const DATA_RIGHTS_TYPE_LABELS: Record<DataRightsType, string> = {
  DATA_ACCESS: 'Right to access information about personal data (DPDP s.11)',
  DATA_CORRECTION: 'Right to correction and rectification (DPDP s.12)',
  DATA_ERASURE: 'Right to erasure and account closure (DPDP s.12)',
  PRIVACY_QUERY: 'Privacy Notice & Sub-Processor Inquiry',
  CONSENT_WITHDRAWAL: 'WhatsApp Marketing Consent Withdrawal (Frictionless)',
};

export const DATA_RIGHTS_STATUSES = {
  SUBMITTED: 'submitted',
  UNDER_REVIEW: 'under_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  COMPLETED: 'completed',
} as const;

export type DataRightsStatus = (typeof DATA_RIGHTS_STATUSES)[keyof typeof DATA_RIGHTS_STATUSES];

/**
 * Authoritative statutory retention reference rules under Indian legislation.
 */
export const STATUTORY_RETENTION_RULES = {
  // CGST Act, 2017 Section 36: Books of accounts, subscription tax invoices, vouchers
  CGST_SECTION_36: {
    statute: 'Central Goods and Services Tax Act, 2017',
    section: 'Section 36 read with Section 44',
    retentionPeriodMonths: 72,
    MONTHS: 72,
    retentionAnchorCalculation:
      '72 months from the due date of furnishing the annual return (under Section 44) for the relevant financial year',
    START_EVENT: 'Due date of furnishing annual return for the relevant financial year (Section 44)',
    proceedingsExtension:
      'Where records are the subject of an appeal, revision or any other proceedings under Chapter XVIII or an investigation for an offence under Chapter XIX, retain until one year after final disposal of such proceedings or investigation, or 72 months from the annual return due date, whichever is later',
    PROCEEDINGS_EXTENSION:
      'If subject to appeal/revision/proceedings under Chapter XVIII or investigation for an offence under Chapter XIX, retain 1 year after final disposal of such proceedings or investigation, or 72 months from the annual return due date, whichever is later',
    applicableRecordTypes: ['books_of_account', 'tax_invoices', 'credit_debit_notes', 'payment_vouchers'],
    APPLIES_TO: ['B2B platform subscription tax invoices', 'credit notes', 'payment vouchers', 'books of accounts'],
    excludedRecordTypes: ['crm_leads', 'marketing_prospect_lists', 'opt_in_marketing_contacts'],
    EXCLUDES: ['Non-accounting customer CRM leads', 'marketing prospect lists', 'conversational chat caches'],
  },
  // CERT-In Direction No. 20(3)/2022-CERT-In: ICT system logs
  CERT_IN_DIRECTION_20_2022: {
    statute: 'Information Technology Act, 2000 (Section 70B)',
    direction: 'Direction No. 20(3)/2022-CERT-In',
    retentionPeriodDays: 180,
    jurisdictionRequirement: 'Within the Indian jurisdiction',
    applicableRecordTypes: ['ict_system_logs', 'firewall_network_access_logs', 'authentication_event_logs'],
    excludedRecordTypes: ['customer_personal_data', 'crm_profiles'],
  },
  CERT_IN_LOGS: {
    DAYS: 180,
    LOCATION: 'Mandated to be securely maintained within Indian jurisdiction',
    APPLIES_TO: ['ICT system logs', 'server authentication records', 'network perimeter logs'],
    EXCLUDES: ['Ordinary customer profile data', 'retail merchant customer records'],
  },
  // DPDP Act, 2023 Section 11: Right to access information about personal data
  DPDP_SECTION_11_ACCESS: {
    statute: 'Digital Personal Data Protection Act, 2023',
    section: 'Section 11',
    legalDescription: 'Right to access information about personal data',
    isStatutoryPortability: false,
    voluntaryFeatureScope:
      'Biztrix provides machine-readable JSON exports as a voluntary operational machine-readable export feature rather than a generalized statutory data portability entitlement',
    phasedCommencementDate: '13 May 2027',
  },
} as const;

