import React from 'react';
import { LegalPageLayout } from '@/components/legal/LegalPageLayout';
import Link from 'next/link';
import { GrievancePortal } from '@/components/compliance/GrievancePortal';

export const metadata = {
  title: 'Grievance Redressal Mechanism | Biztrix by Skill Matrix',
  description: 'Statutory Grievance Redressal Policy under Rule 3(2) of the Information Technology Intermediary Rules, 2021 (as amended) and forward-looking alignment with Section 13 of the DPDP Act, 2023 for Biztrix SaaS.',
};

const grievanceSections = [
  { id: 'statutory-framework', title: '1. Framework & Legal Role' },
  { id: 'officer-details', title: '2. Grievance Officer Contact Details' },
  { id: 'scope', title: '3. Scope & Eligible Complaints' },
  { id: 'procedure', title: '4. How to Lodge a Grievance' },
  { id: 'timelines', title: '5. Timelines & Redressal Process' },
  { id: 'third-party-disputes', title: '6. Merchant vs. End-Consumer Disputes' },
  { id: 'escalation', title: '7. Escalation & Appellate Avenues' },
];

export default function GrievancePage() {
  return (
    <LegalPageLayout
      title="Grievance Redressal Policy"
      subtitle="Grievance redressal mechanism established under Rule 3(2) of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 (as amended) and forward-looking readiness for Section 13 of the Digital Personal Data Protection Act, 2023."
      lastUpdated="December 10, 2026"
      badge="Statutory & Governance · Skill Matrix"
      tableOfContents={grievanceSections}
    >
      {/* Interactive Electronic Grievance Portal */}
      <GrievancePortal />

      {/* 1. STATUTORY FRAMEWORK */}
      <section id="statutory-framework">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          1. Legal Framework, Institutional Commitment &amp; Legal Role
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          <strong>Skill Matrix</strong>, a sole proprietorship established in Chhattisgarh, India, operates the <strong>Biztrix</strong> multi-tenant software-as-a-service (SaaS) platform. We are committed to addressing and resolving user complaints, service deficiencies, security concerns, and data privacy inquiries in a transparent, accountable, and time-bound manner.
        </p>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          This Grievance Redressal Policy is framed in alignment with:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-700 mb-4">
          <li>
            <strong>Rule 3(2) of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 (as amended):</strong> To the limited extent that Biztrix acts in the capacity of an intermediary by hosting merchant digital storefront content or facilitating electronic message transmission between merchants and their customers.
          </li>
          <li>
            <strong>Section 13 of the Digital Personal Data Protection Act, 2023 (DPDP Act):</strong> Substantive provisions of the DPDP Act (Sections 3–17, including Section 13 governing grievance redressal for Data Principals) are scheduled for commencement on <strong>13 May 2027</strong>. Skill Matrix voluntarily implements this redressal infrastructure today as part of our baseline data governance and forward-looking statutory readiness.
          </li>
          <li>
            <strong>Consumer Protection (E-Commerce) Rules, 2020:</strong> Regarding consumer grievance acknowledgment and ticket tracking mechanisms where applicable to digital commercial interactions.
          </li>
        </ul>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600">
          <strong>Clarification of Legal Role:</strong> Biztrix is primarily a B2B SaaS software provider offering business productivity, POS billing, and customer management tooling. Intermediary obligations apply strictly to user-generated or merchant-hosted content, and do not convert standard commercial contract disputes into intermediary content disputes.
        </div>
      </section>

      {/* 2. OFFICER DETAILS */}
      <section id="officer-details">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          2. Designated Grievance Officer Contact Details
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-4">
          Pursuant to Rule 3(2)(a) of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, the contact details of the designated Grievance Officer are set forth below:
        </p>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 mb-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <span className="block text-slate-500 font-medium">Designated Grievance Officer</span>
              <span className="font-semibold text-slate-900 text-sm">[Designated Grievance Officer Name]</span>
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Official Grievance Email</span>
              <a href="mailto:support@biztrix.in" className="font-semibold text-blue-600 underline text-sm">support@biztrix.in</a>
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Legal Entity / Organization</span>
              <span className="text-slate-800 font-medium">Skill Matrix (Sole Proprietorship)</span>
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Official Business Address</span>
              <span className="text-slate-800 font-medium">
                Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code], India.
              </span>
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Official Working Hours</span>
              <span className="text-slate-800 font-medium">Monday to Friday, 10:00 AM – 6:00 PM IST (Excluding Gazetted Holidays)</span>
            </div>
            <div>
              <span className="block text-slate-500 font-medium">Intermediary Acknowledgment Window</span>
              <span className="text-emerald-700 font-semibold">Within 24 hours of receipt</span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. SCOPE */}
      <section id="scope">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          3. Scope &amp; Eligible Complaints
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          The Grievance Redressal mechanism covers matters directly relating to Biztrix software platform operations, including:
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-700 mb-4">
          <div className="border border-slate-200 rounded p-3 bg-white">
            <span className="font-semibold text-slate-900 block mb-1">1. Intermediary Content &amp; Abuse Reports</span>
            Reports of unlawful content, copyright/trademark infringement, unauthorized impersonation, or prohibited content hosted on a merchant digital storefront.
          </div>
          <div className="border border-slate-200 rounded p-3 bg-white">
            <span className="font-semibold text-slate-900 block mb-1">2. Data Privacy &amp; Consent Inquiries</span>
            Requests for personal data access, correction, marketing consent verification, opt-out support, or account deletion inquiries.
          </div>
          <div className="border border-slate-200 rounded p-3 bg-white">
            <span className="font-semibold text-slate-900 block mb-1">3. Security Vulnerability Reports</span>
            Responsible disclosure of technical vulnerabilities, unauthorized access attempts, or suspected security anomalies.
          </div>
          <div className="border border-slate-200 rounded p-3 bg-white">
            <span className="font-semibold text-slate-900 block mb-1">4. Platform Billing &amp; Subscription Disputes</span>
            Disputed subscription debits, recurring Razorpay mandate errors, duplicate charges, or tax invoice reconciliation.
          </div>
        </div>
      </section>

      {/* 4. PROCEDURE */}
      <section id="procedure">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          4. How to Lodge a Grievance
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          To ensure thorough investigation and audit tracking, grievances must be submitted electronically via email to:
        </p>
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-xs text-blue-900 mb-4 space-y-2">
          <p><strong>To:</strong> <code className="bg-white px-1.5 py-0.5 rounded border border-blue-200">support@biztrix.in</code></p>
          <p><strong>Subject Line:</strong> <code>[GRIEVANCE ESCALATION] - [Your Registered Email / Account ID] - [Brief Summary]</code></p>
          <p><strong>Required Details to Include:</strong></p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Full legal name, trade name, and contact details.</li>
            <li>Registered phone number and email address associated with the Biztrix account (if applicable).</li>
            <li>Detailed statement of the grievance, including specific URLs, storefront links, or message identifiers.</li>
            <li>Supporting documentary evidence (e.g., payment transaction IDs, screenshots, WhatsApp message logs, legal notices).</li>
            <li>Specific corrective outcome or relief sought.</li>
          </ul>
        </div>
      </section>

      {/* 5. TIMELINES */}
      <section id="timelines">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          5. Applicable Timelines &amp; Investigation Process
        </h2>
        <div className="space-y-4">
          <div className="flex gap-4 items-start">
            <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">1</div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Intermediary Acknowledgment — Within 24 Hours</h3>
              <p className="text-xs text-slate-600 mt-1">
                Where Rule 3(2) of the IT Intermediary Rules applies to Biztrix in an intermediary role, the Grievance Officer will issue an electronic acknowledgment within <strong>twenty-four (24) hours</strong> of receipt, providing a unique reference number for tracking. For general customer support inquiries, acknowledgment is provided within 24 to 48 hours.
              </p>
            </div>
          </div>

          <div className="flex gap-4 items-start">
            <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">2</div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Intermediary Resolution Timeline — Within 7 Days</h3>
              <p className="text-xs text-slate-600 mt-1">
                Under the amended general timeline of Rule 3(2) of the IT Intermediary Rules, complaints falling within our intermediary capacity are investigated, acted upon, and redressed within <strong>seven (7) days</strong> from receipt.
              </p>
            </div>
          </div>

          <div className="flex gap-4 items-start">
            <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs shrink-0">3</div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Commercial &amp; Billing Inquiries — Internal Review Window</h3>
              <p className="text-xs text-slate-600 mt-1">
                For non-intermediary matters such as B2B subscription reconciliations, payment gateway double-debits, or technical assistance, resolutions are completed within <strong>[Standard Internal Review Window, e.g., 7-10 Business Days]</strong>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. THIRD PARTY DISPUTES */}
      <section id="third-party-disputes">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          6. Disputes Involving Merchant End-Consumers
        </h2>
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-xs text-amber-900 leading-relaxed mb-3">
          <strong>Important Notice for Retail Customers &amp; Consumers:</strong> Biztrix is a business-to-business (B2B) cloud software provider. If you made a retail purchase from an independent merchant using Biztrix software, your contractual and commercial relationship is solely with that independent merchant (the Data Fiduciary).
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Inquiries concerning product quality, delivery, in-store refunds, or retail warranties must be directed to the merchant. If a consumer reports that a merchant sent unsolicited messages or refused an opt-out, Skill Matrix will log the inquiry, notify the merchant, and take corrective action up to workspace suspension where persistent violations of our acceptable use policies are verified.
        </p>
      </section>

      {/* 7. ESCALATION */}
      <section id="escalation">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          7. External Escalation &amp; Appellate Authorities
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Where eligible under applicable Indian law, statutory escalation mechanisms may be accessed as follows:
        </p>
        <ul className="list-disc pl-5 space-y-2 text-xs text-slate-700 mb-4">
          <li>
            <strong>Grievance Appellate Committee (GAC) Appeals under Rule 3A:</strong> Pursuant to Rule 3A of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, any person aggrieved by an order or decision of the Grievance Officer, or by the failure of the Grievance Officer to resolve a grievance within the prescribed statutory timeline under Rule 3(2), may prefer an appeal to the central Grievance Appellate Committee via the official portal at <a href="https://www.gac.gov.in" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">gac.gov.in</a> within thirty (30) days from the date of receipt of such decision. In accordance with Rule 3A and Rule 3(2), this statutory appellate avenue applies to eligible grievances arising from an intermediary&rsquo;s obligations or actions concerning its computer resources (including actions regarding content access, account suspension, or intermediary rule compliance). It does not extend to private B2B commercial disputes, software licensing terms, or subscription billing reconciliations that fall outside the statutory intermediary framework.
          </li>
          <li>
            <strong>Data Protection Board of India (Future Statutory Recourse):</strong> Once the Data Protection Board of India is formally constituted and Section 13/Chapter VI of the DPDP Act is commenced (scheduled for 13 May 2027), Data Principals will have statutory recourse to the Board for unaddressed personal data grievances.
          </li>
          <li>
            <strong>National Consumer Helpline:</strong> For eligible consumer protection matters, complaints may be lodged via <a href="https://consumerhelpline.gov.in" target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">consumerhelpline.gov.in</a> or toll-free helpline 1915.
          </li>
        </ul>
        <div className="border-t border-slate-200 pt-4 mt-6 text-xs text-slate-500">
          <p>For questions regarding this policy, reach out to Skill Matrix Support at <a href="mailto:support@biztrix.in" className="text-blue-600 underline">support@biztrix.in</a>.</p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
