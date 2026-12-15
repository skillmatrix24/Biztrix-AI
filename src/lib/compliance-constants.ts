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
