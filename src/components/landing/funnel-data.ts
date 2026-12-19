export type FunnelStageId = 'attract' | 'convert' | 'fulfill' | 'retain' | 'decide';

export interface FunnelStage {
  id: FunnelStageId;
  step: string;
  label: string;
  headline: string;
  outcome: string;
  description: string;
  modules: Array<{
    name: string;
    role: string;
    route: string;
  }>;
  flowSteps: string[];
  metricLabel: string;
  metricValue: string;
}

export const FUNNEL_STAGES: FunnelStage[] = [
  {
    id: 'attract',
    step: '01',
    label: 'Attract & Capture',
    headline: 'Har inquiry aur storefront visit ko seedhe CRM me capture karein',
    outcome: 'Zero missed leads across Storefront, WhatsApp, and walk-ins',
    description:
      'Apne custom-domain online store, WhatsApp, aur QR portals se aane wale har customer ko ek central pipeline me score karein aur automated WhatsApp nurture shuru karein.',
    modules: [
      { name: 'Store Builder', role: 'Custom-domain online catalog & checkout', route: '/website' },
      { name: 'CRM & Leads', role: 'Intent scoring & pipeline stages', route: '/leads' },
      { name: 'WhatsApp Automation', role: 'Official Meta API 3-step drip flows', route: '/whatsapp-automation' },
      { name: 'WhatsApp Campaigns', role: 'Template broadcasts to customer segments', route: '/whatsapp-automation/campaigns' },
    ],
    flowSteps: [
      'Customer visits store or clicks Meta ad',
      'Lead auto-logged with 10-digit phone identity',
      'Day 1-3-7 WhatsApp follow-up triggers automatically',
    ],
    metricLabel: 'Capture Coverage',
    metricValue: 'Store + Meta + WhatsApp',
  },
  {
    id: 'convert',
    step: '02',
    label: 'Quote & Convert',
    headline: 'Fast GST billing, quotations aur verified online payments',
    outcome: 'Instant HSN/GST invoices & Razorpay settlement without double entry',
    description:
      'Lead ready hote hi BOM ya itemized quotation bhejein, POS ya online storefront se GST invoice generate karein, aur Razorpay webhook verification ke saath payment settle karein.',
    modules: [
      { name: 'Smart Billing & POS', role: 'Thermal invoices with CGST/SGST split', route: '/billing' },
      { name: 'Quotations Engine', role: 'A4 print preview, 1-click WhatsApp share & quote-to-bill conversion', route: '/quotations' },
      { name: 'Payment Approvals', role: 'Multi-level payment request & settlement', route: '/payment-requests' },
      { name: 'Marketing & Coupons', role: 'Promo codes, bundles & campaign ROI', route: '/marketing' },
    ],
    flowSteps: [
      'Send GST quotation with A4 preview or storefront checkout link',
      'Razorpay / UPI payment verified server-side',
      'Invoice issued and order queued for fulfillment',
    ],
    metricLabel: 'Tax & Checkout',
    metricValue: 'GST + Razorpay Ready',
  },
  {
    id: 'fulfill',
    step: '03',
    label: 'Fulfill & Operate',
    headline: 'Command Center: Stock, barcode labels, staff aur daily cashbook ek jagah control karein',
    outcome: 'Atomic inventory deduction, 24-up barcode printing and vendor ledger reconciliation',
    description:
      'Bill bante hi stock auto-deduct hota hai. 24-up A4 sheets ya 50x25mm thermal roll par barcode labels print karein, AI Bill Scanner se purchase invoice scan karein, aur staff tasks aur milestones track karein.',
    modules: [
      { name: 'Master Inventory', role: 'SKU stock, 24-up barcode sticker generator & audit ledger', route: '/inventory' },
      { name: 'Command Center', role: 'Daily operations hub: POS, stock, cashbook, invoices & quotes', route: '/dashboard' },
      { name: 'Daily Cash Book & Vendors', role: 'Credit/debit entries & vendor payables', route: '/daily-entries' },
      { name: 'Staff & Project Suite', role: 'Biometric payroll, tasks & milestones', route: '/staff' },
    ],
    flowSteps: [
      'Print barcode labels (24-up sheet / 50x25mm roll) for incoming stock',
      'Order deducts stock with immutable audit log entry',
      'Daily cashbook and vendor ledgers reconciled in real time',
    ],
    metricLabel: 'Stock Integrity',
    metricValue: 'Non-Negative Audit Ledger',
  },
  {
    id: 'retain',
    step: '04',
    label: 'Retain & Reward',
    headline: 'One-time buyers ko loyal repeat members me badlein',
    outcome: 'OTP-verified membership wallets, support desk & CSAT loop',
    description:
      'Customers ko digital loyalty card aur cashback wallet dein, live OTP portal se points track karne dein, aur har complaint ya feedback ticket ko SLA alerts ke saath resolve karein.',
    modules: [
      { name: 'Loyalty & Membership', role: 'Tier multipliers, cards & cashback wallet', route: '/loyalty' },
      { name: 'Customer Registry', role: 'Unified 10-digit history & notes', route: '/customers' },
      { name: 'Customer Support Pro', role: 'Support tickets, timeline & SLA alerts', route: '/complaints' },
      { name: 'Feedback System', role: 'Public CSAT forms & reply tracker', route: '/feedback' },
    ],
    flowSteps: [
      'Customer earns tier points or cashback on bill',
      'Tracks digital card & rewards via mobile OTP',
      'Support tickets & feedback sync to customer profile',
    ],
    metricLabel: 'Retention Loop',
    metricValue: 'Digital Card + Support SLA',
  },
  {
    id: 'decide',
    step: '05',
    label: 'Decide with AI',
    headline: 'Roz subah Gemini AI brief, 1-Click Month Close aur real-time P&L clarity paayein',
    outcome: 'Hinglish morning action brief, auto-posting month close & 4-way granular security',
    description:
      'Har din shuru karne se pehle AI Advisor se morning brief lein, Fixed Overheads me 1-Click Month Close se sabhi regular expenses cashbook me debit karein, aur 4-Way Roles & Access se team control karein.',
    modules: [
      { name: 'AI Advisor Pro', role: 'Gemini-powered Hinglish morning brief', route: '/ai-insights' },
      { name: 'Fixed Overheads Suite', role: 'Auto-posting, 1-Click Month Close & budget pie-chart', route: '/fixed-expenses' },
      { name: '4-Way Roles & Security', role: 'No/Read/Write/Delete permissions & deep action switches', route: '/settings?tab=roles' },
      { name: 'Command Dashboard', role: 'Customizable daily pulse & KPI cards', route: '/dashboard' },
    ],
    flowSteps: [
      'AI scans yesterday revenue, stock & overdue leads',
      'Flags top priorities & reorder quantities',
      'Owner executes decisions in 1 click',
    ],
    metricLabel: 'Decision Cadence',
    metricValue: 'Daily Morning Brief',
  },
];

export type ModuleCategory = 'all' | 'core' | 'growth' | 'operations' | 'verticals';

export interface CatalogItem {
  id: string;
  name: string;
  category: Exclude<ModuleCategory, 'all'>;
  kind: 'Core OS' | 'Pro Suite' | 'Add-on';
  priceLabel: string;
  summary: string;
  highlights: string;
}

export const MODULE_CATALOG: CatalogItem[] = [
  {
    id: 'core_billing_inventory',
    name: 'Core Business OS',
    category: 'core',
    kind: 'Core OS',
    priceLabel: 'Included in Base',
    summary: 'Command Center daily operations: Smart GST Billing & POS, Master Inventory with 24-up A4 & thermal barcode printing, Quotations with A4 preview & WhatsApp share, CRM Leads, Customers, Vendors, and Daily Cash Book.',
    highlights: 'Billing · Barcode Inventory · Quotes · Cash Book',
  },
  {
    id: 'suite_growth',
    name: 'Growth & Automation Suite',
    category: 'growth',
    kind: 'Pro Suite',
    priceLabel: '₹999/mo',
    summary: 'Official Meta Cloud API WhatsApp sequences, Instagram/Facebook lead capture, Marketing ROI analytics, and intent scoring.',
    highlights: 'WhatsApp API · Broadcasts · Campaign ROI',
  },
  {
    id: 'suite_loyalty',
    name: 'Loyalty & Membership Suite',
    category: 'growth',
    kind: 'Pro Suite',
    priceLabel: '₹899/mo',
    summary: 'Digital membership cards, cashback wallets, OTP member tracking portal, referral tracking, and coupon bundles.',
    highlights: 'Digital Cards · Cashback · OTP Portal',
  },
  {
    id: 'feat_store',
    name: 'Store & Funnel Builder',
    category: 'growth',
    kind: 'Add-on',
    priceLabel: '₹799/mo',
    summary: 'Publish a 23-section online storefront & distraction-free landing page sales funnels with custom domain DNS and Razorpay/COD checkout.',
    highlights: 'Storefront · Sales Funnels · Custom Domain',
  },
  {
    id: 'suite_intelligence',
    name: 'Intelligence & AI Suite',
    category: 'operations',
    kind: 'Pro Suite',
    priceLabel: '₹1,499/mo',
    summary: 'Gemini AI Advisor in Hinglish, Vision AI Bill Scanner (OCR to stock), predictive reorder math, and customer risk analysis.',
    highlights: 'Morning Brief · OCR Scanner · Reorder AI',
  },
  {
    id: 'suite_backoffice',
    name: 'Back Office Pro Suite',
    category: 'operations',
    kind: 'Pro Suite',
    priceLabel: '₹1,299/mo',
    summary: 'Fixed Overheads Suite (Auto-posting, 1-Click Month Close, Payee/Bank linking & Category breakdown), GST & GSTR-1, Team Directory, Staff Payroll & Attendance, 4-Way Granular Access Control, and multi-level payment approvals.',
    highlights: 'Fixed Overheads · GST · Payroll · 4-Way RBAC',
  },
  {
    id: 'suite_support',
    name: 'Customer Support Pro',
    category: 'operations',
    kind: 'Pro Suite',
    priceLabel: '₹699/mo',
    summary: 'Multi-channel complaint ticketing, staff assignment, 24h SLA alerts, live customer tracking portal, and CSAT feedback forms.',
    highlights: 'Ticketing · Public Tracker · Feedback',
  },
  {
    id: 'feat_branding',
    name: 'Custom Branding & Add-ons',
    category: 'operations',
    kind: 'Add-on',
    priceLabel: 'From ₹199/mo',
    summary: 'Pick individual nodes anytime: Task Manager (₹199), Custom Branding (₹299), AI Scanner (₹299), Staff Payroll (₹299), Payment Approvals (₹349).',
    highlights: '14 Modular Add-ons · Pay Only What You Use',
  },
  {
    id: 'suite_solar',
    name: 'Solar Business OS',
    category: 'verticals',
    kind: 'Pro Suite',
    priceLabel: '₹1,999/mo',
    summary: 'Complete solar EPC lifecycle: inquiries, site surveys, technical designs, BOM quotes, atomic inventory issue, handover & AMC/warranty portal.',
    highlights: 'Site Survey · BOM · Installations · AMC',
  },
  {
    id: 'suite_property',
    name: 'Property Pro Suite',
    category: 'verticals',
    kind: 'Pro Suite',
    priceLabel: '₹1,499/mo',
    summary: 'Technical property catalog (plot, khet, commercial facing/road/soil fields), site-visit scheduling, agent commission matrix, and public portals.',
    highlights: 'Asset Catalog · Site Visits · Agent Matrix',
  },
];

export interface Official19ModuleItem {
  id: string;
  number: number;
  name: string;
  category: 'Core OS' | 'Sales & Billing' | 'Finance & Ops' | 'Growth & CRM' | 'Industry Suites';
  statusLabel: 'Included in Base' | 'Add-on' | 'Pro Suite';
  priceLabel: string;
  route: string;
  marketplaceHref: string;
  summary: string;
  highlights: string[];
  iconName: string;
}

export const OFFICIAL_19_MODULES: Official19ModuleItem[] = [
  {
    id: 'mod_dashboard',
    number: 1,
    name: 'Dashboard & Executive KPIs',
    category: 'Core OS',
    statusLabel: 'Included in Base',
    priceLabel: 'Included Free',
    route: '/dashboard',
    marketplaceHref: '/marketplace',
    summary: 'Daily cashflow pulse, net profit, low-stock warnings, and cross-department business telemetry.',
    highlights: ['Daily Pulse', 'Real-time KPIs', 'Executive Brief'],
    iconName: 'LayoutDashboard',
  },
  {
    id: 'mod_billing',
    number: 2,
    name: 'Billing (POS) & Invoice Checkout',
    category: 'Sales & Billing',
    statusLabel: 'Included in Base',
    priceLabel: 'Free Tier / ₹349 Pro',
    route: '/billing',
    marketplaceHref: '/marketplace',
    summary: 'Thermal & A4 counter billing, barcode scanner lookup, split-pay & instant cash/UPI settlement.',
    highlights: ['Split Bill', 'Thermal Print', 'Barcode POS'],
    iconName: 'Receipt',
  },
  {
    id: 'mod_invoices_eway',
    number: 3,
    name: 'Invoices, Receipts & E-Way Bills',
    category: 'Sales & Billing',
    statusLabel: 'Add-on',
    priceLabel: '₹399/mo',
    route: '/invoices',
    marketplaceHref: '/marketplace',
    summary: 'Live GSP E-Way Bill API generation, Part-B transport updates, tax invoices & GSTR-1/3B filing exports.',
    highlights: ['Live GSP API', 'Part-B Vehicle', 'GSTR-1 JSON'],
    iconName: 'FileSpreadsheet',
  },
  {
    id: 'mod_quotations',
    number: 4,
    name: 'Quotations & Estimates',
    category: 'Sales & Billing',
    statusLabel: 'Included in Base',
    priceLabel: 'Included Free',
    route: '/quotations',
    marketplaceHref: '/marketplace',
    summary: 'Customer price proposals, A4 PDF preview, 1-click WhatsApp PDF sharing, and 1-click conversion to POS bills.',
    highlights: ['A4 PDF Preview', 'WhatsApp Share', '1-Click Bill'],
    iconName: 'FileText',
  },
  {
    id: 'mod_crm_leads',
    number: 5,
    name: 'Sales CRM & Lead Pipeline',
    category: 'Growth & CRM',
    statusLabel: 'Included in Base',
    priceLabel: 'Free / ₹999 Growth',
    route: '/leads',
    marketplaceHref: '/marketplace',
    summary: 'Inbound lead capture, intent scoring, stage pipeline, and follow-up reminders.',
    highlights: ['Intent Score', 'Follow-up Reminders', 'Pipeline Stages'],
    iconName: 'Target',
  },
  {
    id: 'mod_party_directories',
    number: 6,
    name: 'Customer & Vendor Directories',
    category: 'Core OS',
    statusLabel: 'Included in Base',
    priceLabel: 'Included Free',
    route: '/customers',
    marketplaceHref: '/marketplace',
    summary: 'Complete party profiles, GSTIN validation, customer credit balance (Udhaar), and supplier ledgers.',
    highlights: ['Udhaar Tracking', 'Party Ledgers', 'GSTIN Lookup'],
    iconName: 'Users',
  },
  {
    id: 'mod_inventory',
    number: 7,
    name: 'Inventory & Stock Adjustments',
    category: 'Core OS',
    statusLabel: 'Included in Base',
    priceLabel: 'Free / ₹299 OCR',
    route: '/inventory',
    marketplaceHref: '/marketplace',
    summary: 'Multi-SKU stock counts, 24-up A4 & thermal roll barcode sticker printing, and audited stock movement.',
    highlights: ['Code-128 Barcodes', 'Stock Alerts', 'AI Bill Scanner'],
    iconName: 'Package',
  },
  {
    id: 'mod_staff_attendance',
    number: 8,
    name: 'Staff Attendance & Daily Entries',
    category: 'Finance & Ops',
    statusLabel: 'Add-on',
    priceLabel: '₹299/mo',
    route: '/staff',
    marketplaceHref: '/marketplace',
    summary: 'Daily employee check-in/out, biometric-style attendance matrix, half-days, and self-service staff portal.',
    highlights: ['Punch Card', 'Shift Tracking', 'Staff Portal'],
    iconName: 'UserCheck',
  },
  {
    id: 'mod_staff_payroll',
    number: 9,
    name: 'Staff Payroll & Wage Payouts',
    category: 'Finance & Ops',
    statusLabel: 'Add-on',
    priceLabel: '₹299/mo',
    route: '/staff',
    marketplaceHref: '/marketplace',
    summary: 'Monthly salary calculations, overtime math, advance deduction, digital salary slips, and cashbook posting.',
    highlights: ['Salary Slips', 'Advance Sync', 'Overtime Math'],
    iconName: 'BadgeDollarSign',
  },
  {
    id: 'mod_accounting_cashbook',
    number: 10,
    name: 'Accounting, Ledgers & Cashbook',
    category: 'Finance & Ops',
    statusLabel: 'Add-on',
    priceLabel: '₹599/mo',
    route: '/accounting',
    marketplaceHref: '/marketplace',
    summary: 'Double-entry P&L statement, daily cash vs bank reconciliation, category heatmaps, and audited ledger.',
    highlights: ['Live P&L', 'Cashbook Lock', 'Bank Recon'],
    iconName: 'Wallet',
  },
  {
    id: 'mod_customer_support',
    number: 11,
    name: 'Customer Care & Support Desk',
    category: 'Growth & CRM',
    statusLabel: 'Pro Suite',
    priceLabel: '₹499/mo',
    route: '/support',
    marketplaceHref: '/marketplace',
    summary: 'Multi-channel complaint tickets, staff assignment, 24h SLA alerts, and dynamic CSAT customer feedback forms.',
    highlights: ['SLA Timers', 'Ticket Queue', 'CSAT Feedback'],
    iconName: 'Headset',
  },
  {
    id: 'mod_loyalty_rewards',
    number: 12,
    name: 'Loyalty Program & Rewards',
    category: 'Growth & CRM',
    statusLabel: 'Pro Suite',
    priceLabel: '₹699/mo',
    route: '/loyalty',
    marketplaceHref: '/marketplace',
    summary: 'Digital loyalty cards, VIP tier multipliers, mobile OTP member portal, cashback wallet, and coupon engine.',
    highlights: ['Digital Pass', 'Cashback Wallet', 'Stacking Coupons'],
    iconName: 'Ticket',
  },
  {
    id: 'mod_whatsapp_automation',
    number: 13,
    name: 'WhatsApp Automation & Marketing',
    category: 'Growth & CRM',
    statusLabel: 'Add-on',
    priceLabel: '₹499/mo',
    route: '/whatsapp-automation',
    marketplaceHref: '/marketplace',
    summary: 'Official Meta Cloud API keyword auto-responders, 3-step drip follow-ups, and interactive catalog messages.',
    highlights: ['Meta Cloud API', 'Keyword Bots', 'Drip Sequences'],
    iconName: 'SmartphoneNfc',
  },
  {
    id: 'mod_storefront_funnels',
    number: 14,
    name: 'Online Storefront & Orders',
    category: 'Sales & Billing',
    statusLabel: 'Add-on',
    priceLabel: '₹799/mo',
    route: '/website',
    marketplaceHref: '/marketplace',
    summary: '23-section online store, visual live editor, 7 sales funnel landing pages, custom domain, and Razorpay/COD.',
    highlights: ['Visual Editor', 'Sales Funnels', 'Custom Domain'],
    iconName: 'ShoppingBag',
  },
  {
    id: 'mod_fixed_expenses',
    number: 15,
    name: 'Fixed Expenses & Commitments',
    category: 'Finance & Ops',
    statusLabel: 'Included in Base',
    priceLabel: 'Free / ₹349 Pro',
    route: '/fixed-expenses',
    marketplaceHref: '/marketplace',
    summary: 'Recurring shop rent, utilities, loan EMIs, 1-Click Month Close, and automatic cashbook posting.',
    highlights: ['1-Click Month Close', 'Budget Pie-Chart', 'Auto-Posting'],
    iconName: 'Coins',
  },
  {
    id: 'mod_projects_tasks',
    number: 16,
    name: 'Projects & Task Management',
    category: 'Finance & Ops',
    statusLabel: 'Add-on',
    priceLabel: 'From ₹199/mo',
    route: '/notes',
    marketplaceHref: '/marketplace',
    summary: 'Kanban & list task board, AI SOP checklist generator, client milestone tracking, and milestone-to-POS billing.',
    highlights: ['Kanban Board', 'AI SOP Steps', 'Client Milestones'],
    iconName: 'ListTodo',
  },
  {
    id: 'mod_real_estate',
    number: 17,
    name: 'Real Estate & Property Catalog',
    category: 'Industry Suites',
    statusLabel: 'Pro Suite',
    priceLabel: '₹1,299/mo',
    route: '/properties',
    marketplaceHref: '/marketplace',
    summary: 'Technical asset catalog (plot, khet, commercial facing/road/soil fields), site-visits, and agent commissions.',
    highlights: ['20+ Technical Fields', 'Site Visits', 'Agent Matrix'],
    iconName: 'Building',
  },
  {
    id: 'mod_solar_engineering',
    number: 18,
    name: 'Solar Operations & Engineering',
    category: 'Industry Suites',
    statusLabel: 'Pro Suite',
    priceLabel: '₹1,499/mo',
    route: '/solar/operations',
    marketplaceHref: '/marketplace',
    summary: 'Complete solar EPC lifecycle: site survey, system design, BOM quotations, atomic stock issue, and AMC warranties.',
    highlights: ['Site Surveys', 'BOM Quotes', 'AMC Warranties'],
    iconName: 'Sun',
  },
  {
    id: 'mod_settings_rbac',
    number: 19,
    name: 'OS Settings & Role Configuration',
    category: 'Core OS',
    statusLabel: 'Included in Base',
    priceLabel: 'Included Free',
    route: '/settings?tab=roles',
    marketplaceHref: '/marketplace',
    summary: '4-way granular permissions (No/Read/Write/Full), role simulation, custom logo/branding, and business policies.',
    highlights: ['4-Way RBAC', 'Deep Switches', 'Branding Pro'],
    iconName: 'ShieldCheck',
  },
];

export interface FragmentedToolOption {
  id: string;
  label: string;
  separateCost: number;
  biztrixPrice: number;
  biztrixModule: string;
}

export const FRAGMENTED_TOOL_OPTIONS: FragmentedToolOption[] = [
  {
    id: 'billing_inv',
    label: 'GST Billing, Inventory & Cash Book',
    separateCost: 1200,
    biztrixPrice: 0,
    biztrixModule: 'Core Business OS (Included)',
  },
  {
    id: 'whatsapp_crm',
    label: 'WhatsApp Marketing & Lead CRM',
    separateCost: 2500,
    biztrixPrice: 999,
    biztrixModule: 'Growth Suite',
  },
  {
    id: 'storefront',
    label: 'Online Storefront & Custom Domain',
    separateCost: 1800,
    biztrixPrice: 799,
    biztrixModule: 'Store Builder',
  },
  {
    id: 'loyalty',
    label: 'Loyalty Cards & Cashback Software',
    separateCost: 2000,
    biztrixPrice: 899,
    biztrixModule: 'Loyalty Suite',
  },
  {
    id: 'ops_ai',
    label: 'Staff Payroll, Accounting & AI Scanner',
    separateCost: 3000,
    biztrixPrice: 1499,
    biztrixModule: 'Intelligence / Back Office',
  },
  {
    id: 'support',
    label: 'Support Ticketing & Feedback Portal',
    separateCost: 1500,
    biztrixPrice: 699,
    biztrixModule: 'Customer Support Pro',
  },
];

export function calculateFunnelBundleEstimate(selectedIds: string[]): {
  separateMonthly: number;
  biztrixMonthly: number;
  monthlySavings: number;
  annualSavings: number;
} {
  const selected = FRAGMENTED_TOOL_OPTIONS.filter((opt) => selectedIds.includes(opt.id));
  const separateMonthly = selected.reduce((sum, item) => sum + item.separateCost, 0);
  const biztrixMonthly = selected.reduce((sum, item) => sum + item.biztrixPrice, 0);
  const monthlySavings = Math.max(0, separateMonthly - biztrixMonthly);
  return {
    separateMonthly,
    biztrixMonthly,
    monthlySavings,
    annualSavings: monthlySavings * 12,
  };
}
