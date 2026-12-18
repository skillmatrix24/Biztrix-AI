import React from 'react';
import { LegalPageLayout } from '@/components/legal/LegalPageLayout';
import Link from 'next/link';
import { DataRightsPortal } from '@/components/compliance/DataRightsPortal';

export const metadata = {
  title: 'Data Deletion & Account Closure Policy | Biztrix by Skill Matrix',
  description: 'Data Deletion and Account Closure Policy complying with Meta Platform Developer Terms, Indian accounting retention laws, and forward-looking alignment with Section 12 of the DPDP Act 2023.',
};

const deletionSections = [
  { id: 'overview', title: '1. Overview & Statutory Context' },
  { id: 'meta-instructions', title: '2. Meta / WhatsApp Data Deletion Instructions' },
  { id: 'merchant-closure', title: '3. Merchant Workspace Closure Procedure' },
  { id: 'end-customer-erasure', title: '4. End-Customer (Retail) Erasure Requests' },
  { id: 'deletion-timelines', title: '5. Operational Timelines & Retention Lifecycles' },
  { id: 'statutory-exceptions', title: '6. Statutory Retention Exceptions under Indian Law' },
  { id: 'contact', title: '7. Submitting Deletion Requests' },
];

export default function DataDeletionPage() {
  return (
    <LegalPageLayout
      title="Data Deletion & Account Closure Policy"
      subtitle="Operational procedures for account closure, right to access information about personal data, and erasure under Meta Platform Developer Policies, current Indian data privacy norms, and forward-looking alignment with Section 11 and Section 12 of the DPDP Act 2023."
      lastUpdated="December 10, 2026"
      badge="Operational & Regulatory Safeguard · Skill Matrix"
      tableOfContents={deletionSections}
    >
      {/* Interactive Data Rights & Privacy Desk */}
      <DataRightsPortal />

      {/* 1. OVERVIEW */}
      <section id="overview">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          1. Overview &amp; Statutory Context
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          <strong>Skill Matrix</strong> respects data autonomy, data minimization, and the right to account closure. This Data Deletion &amp; Account Closure Policy sets forth the operational procedures by which business subscribers (&ldquo;Merchants&rdquo;), application administrators, Facebook/Meta platform users, and retail end-consumers may request the closure of accounts and deletion of personal data processed by Biztrix.
        </p>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          This policy is established in accordance with:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-700 mb-4">
          <li>
            <strong>Meta Platform Terms &amp; Developer Policies:</strong> Fulfilling mandatory User Data Deletion Callback requirements and manual data deletion instruction guidelines for Meta APIs (WhatsApp Cloud API, Facebook Login).
          </li>
          <li>
            <strong>Information Technology Act, 2000 &amp; SPDI Rules, 2011:</strong> Mandating lawful collection, purpose limitation, and secure disposal of digital personal information when no longer required.
          </li>
          <li>
            <strong>Digital Personal Data Protection Act, 2023 (DPDP Act):</strong> Substantive provisions in Sections 3–17 (including Section 11 governing the Right to access information about personal data and Section 12 governing the statutory Right to Correction and Erasure) are scheduled for phased commencement on <strong>13 May 2027</strong>. In the interim, Skill Matrix honors account closure, voluntary machine-readable data access exports, and data deletion requests contractually and operationally as described herein.
          </li>
        </ul>
      </section>

      {/* 2. META INSTRUCTIONS */}
      <section id="meta-instructions">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          2. Meta / WhatsApp User Data Deletion Instructions
        </h2>
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 mb-4">
          <h3 className="font-semibold text-blue-950 text-sm mb-2 flex items-center gap-2">
            <span>📱</span> Meta App Platform Compliance Notice
          </h3>
          <p className="text-xs text-blue-800 leading-relaxed mb-3">
            If you have connected your Meta Facebook Account or WhatsApp Business Account with Biztrix and wish to delete your connected account data, Meta Platform policies permit you to request complete deletion of data obtained through Meta APIs.
          </p>

          <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wide mb-2">Step-by-Step Meta Data Deletion Instructions:</h4>
          <ol className="list-decimal pl-5 space-y-2 text-xs text-blue-900">
            <li>
              <strong>Disconnect the Application in Facebook:</strong> Log into your Facebook account &gt; Go to <strong>Settings &amp; Privacy &gt; Settings &gt; Apps and Websites</strong> &gt; Locate <strong>Biztrix</strong> &gt; Click <strong>Remove</strong>.
            </li>
            <li>
              <strong>Automatic Request Callback:</strong> When you remove Biztrix from your Facebook Apps and Websites, Meta transmits a signed deletion callback to our server. We log the request, verify the confirmation code, and queue your profile identifiers for operational deletion.
            </li>
            <li>
              <strong>Manual Deletion Request via Email:</strong> You can also submit an immediate manual request by sending an email to <a href="mailto:support@biztrix.in" className="underline font-bold">support@biztrix.in</a> with the subject:
              <div className="bg-white p-2 rounded border border-blue-300 font-mono text-[11px] mt-1 text-slate-900">
                DATA DELETION REQUEST - META USER ID [Insert Your Meta User ID or WhatsApp Phone Number]
              </div>
            </li>
            <li>
              <strong>Execution &amp; Confirmation:</strong> Upon manual verification by our operations team, our systems disconnect your WhatsApp Cloud API tokens, purge webhook authorization keys, delete connected template caches, and issue a written confirmation receipt.
            </li>
          </ol>
        </div>
      </section>

      {/* 3. MERCHANT CLOSURE */}
      <section id="merchant-closure">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          3. Merchant Workspace Closure Procedure &amp; Data Access
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          If you are a subscribed business owner or agency administrator seeking to close your Biztrix business workspace and delete your organizational account:
        </p>

        <div className="space-y-3 text-xs text-slate-700 mb-4">
          <div className="border border-slate-200 rounded p-3 bg-slate-50">
            <span className="font-semibold text-slate-900 block mb-1">Step 1: Export Your Workspace Records (Voluntary Data Access Feature)</span>
            Before requesting closure, log into your Biztrix dashboard and export your customer contacts, invoice ledgers, product catalog, and quotation history via the standard CSV or PDF export tools. Please note that while Biztrix provides machine-readable export tooling for customer data access under Section 11 principles, this constitutes a voluntary platform feature rather than a generalized statutory data portability entitlement. Once deletion is executed, tenant operational data is permanently unrecoverable.
          </div>
          <div className="border border-slate-200 rounded p-3 bg-slate-50">
            <span className="font-semibold text-slate-900 block mb-1">Step 2: Terminate Active Subscriptions</span>
            Ensure your recurring subscription is cancelled in the <Link href="/pricing" className="text-blue-600 underline">Billing Settings</Link> or through your Razorpay account to prevent unexpected renewal charges.
          </div>
          <div className="border border-slate-200 rounded p-3 bg-slate-50">
            <span className="font-semibold text-slate-900 block mb-1">Step 3: Submit Verified Closure Request</span>
            Send an account closure request from your primary account owner&rsquo;s registered email address to <a href="mailto:support@biztrix.in" className="text-blue-600 underline">support@biztrix.in</a>. For tenant security, all workspace purge requests are reviewed and executed manually by our operations team following email-based identity confirmation.
          </div>
        </div>
      </section>

      {/* 4. END CUSTOMER ERASURE */}
      <section id="end-customer-erasure">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          4. End-Customer (Retail Consumer) Erasure Requests
        </h2>
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-xs text-amber-900 mb-3">
          <strong>Important Role Distinction:</strong> As established in our <Link href="/dpa" className="underline font-bold">Data Processing Agreement</Link>, Biztrix is a software Data Processor. The independent business from whom you purchased goods or services is the <strong>Data Fiduciary</strong> who determines the purposes and means of processing your customer profile.
        </div>
        <p className="text-xs text-slate-600 leading-relaxed mb-3">
          If you are an individual customer seeking erasure of your records from a specific merchant:
        </p>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-700 mb-3">
          <li><strong>Direct Request to the Business:</strong> We encourage contacting the merchant directly. The merchant can delete your profile from their Biztrix customer registry in real time.</li>
          <li><strong>Assisted Request through Skill Matrix:</strong> If the merchant is unresponsive or unreachable, submit an assistance request to <a href="mailto:support@biztrix.in" className="text-blue-600 underline">support@biztrix.in</a> with the merchant&rsquo;s name and your registered phone number. Skill Matrix will notify the merchant fiduciary and assist in facilitating lawful erasure.</li>
        </ol>
      </section>

      {/* 5. DELETION TIMELINES */}
      <section id="deletion-timelines">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          5. Operational Timelines &amp; Retention Lifecycles
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs mb-4">
          <div className="border border-slate-200 rounded-lg p-3 bg-white">
            <span className="block font-bold text-slate-900 mb-1">14-Day Internal Grace Window</span>
            <span className="text-slate-600">As an internal operational policy, upon receiving a verified closure request, accounts enter a 14-day soft-deactivation state during which an accidental deletion request may be rescinded by the account owner.</span>
          </div>
          <div className="border border-slate-200 rounded-lg p-3 bg-white">
            <span className="block font-bold text-slate-900 mb-1">30-Day Operational Purge</span>
            <span className="text-slate-600">Following the grace period, our operations team manually purges active workspace documents, credentials, and customer records from primary Firestore databases.</span>
          </div>
          <div className="border border-slate-200 rounded-lg p-3 bg-white">
            <span className="block font-bold text-slate-900 mb-1">90-Day Cloud Backup Cycle</span>
            <span className="text-slate-600">Automated disaster recovery cloud snapshots are systematically overwritten in rolling 90-day cycles, after which no residual traces persist.</span>
          </div>
        </div>
      </section>

      {/* 6. STATUTORY EXCEPTIONS */}
      <section id="statutory-exceptions">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          6. Statutory Retention Exceptions under Indian Law
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          The right to erasure does not require the destruction of records where retention is mandated by applicable statutory law. Skill Matrix is legally obligated under Indian legislation to retain specific archival records even following account closure:
        </p>

        <div className="space-y-3 text-xs text-slate-700 mb-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong className="text-slate-900">Goods and Services Tax (GST) Accounting Records:</strong> Section 36 of the Central Goods and Services Tax Act, 2017 mandates that every registered taxable person maintain true and correct accounts and records for a period of <strong>72 months from the due date of furnishing the annual return (Section 44)</strong> for the relevant financial year. Furthermore, pursuant to the proviso to Section 36, where records are the subject of an appeal, revision, or other proceedings under Chapter XVIII or an investigation for an offence under Chapter XIX, they shall be retained for a period of one year after final disposal of such proceedings or investigation, or 72 months from the annual return due date, whichever is later.
            <p className="mt-1 text-slate-600">
              <em>Strict Scope of Retention:</em> This statutory exception applies strictly to books of account, B2B platform subscription tax invoices, credit notes, and payment vouchers. It does <strong>not</strong> apply to general CRM customer leads, marketing prospect lists, or non-accounting customer contacts, which are permanently purged upon workspace closure.
            </p>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong className="text-slate-900">Corporate &amp; Income Tax Books of Account:</strong> Section 128 of the Companies Act, 2013 and Section 44AA of the Income Tax Act, 1961 require preserving financial books of accounts, banking ledgers, and transaction vouchers for up to <strong>8 financial years</strong>.
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong className="text-slate-900">Cybersecurity ICT System Log Preservation:</strong> Separately, pursuant to CERT-In Direction No. 20(3)/2022-CERT-In under Section 70B of the Information Technology Act, 2000, ICT system logs, server authentication records, and network access logs must be maintained within the Indian jurisdiction for a rolling period of <strong>180 days</strong>. This requirement applies exclusively to technical network and infrastructure logs, and does not apply to consumer CRM profiles or personal data.
          </div>
        </div>

        <div className="bg-slate-100 border border-slate-300 rounded p-3 text-xs text-slate-700">
          <strong>Archival Segregation:</strong> Records retained strictly pursuant to tax, commercial, or cybersecurity statutes are segregated from active operational systems. They are never processed for marketing or analytical purposes and are retained solely for tax audit defense or lawful court orders.
        </div>
      </section>

      {/* 7. CONTACT */}
      <section id="contact">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          7. Submitting Deletion Requests &amp; Inquiries
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          To submit an account closure notice, data deletion inquiry, or request confirmation of purged records, please contact our privacy compliance desk:
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-1.5 text-slate-700">
          <p><strong>Legal Entity:</strong> Skill Matrix (Sole Proprietorship)</p>
          <p><strong>Designated Officer:</strong> [Designated Grievance Officer Name]</p>
          <p><strong>Email:</strong> <a href="mailto:support@biztrix.in" className="text-blue-600 underline font-semibold">support@biztrix.in</a></p>
          <p><strong>Physical Address:</strong> Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code], India.</p>
          <p><strong>Tracking:</strong> All requests receive written acknowledgment within 24 to 48 hours and final disposition within 30 days.</p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
