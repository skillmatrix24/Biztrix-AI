import React from "react";
import { LegalPageLayout } from "@/components/legal/LegalPageLayout";
import { ShieldCheck, Info, AlertCircle, Database, Server, Lock, Mail, Building2 } from "lucide-react";

export const metadata = {
  title: "Privacy Policy | Biztrix AI (Skill Matrix)",
  description:
    "Privacy Policy of Skill Matrix detailing data collection, processing, third-party integrations, and data protection practices for the Biztrix SaaS platform under Indian law.",
};

export default function PrivacyPolicyPage() {
  const toc = [
    { id: "entity-scope", title: "1. Entity & Scope of this Policy" },
    { id: "roles-fiduciary-processor", title: "2. Dual Legal Roles (Fiduciary vs. Processor)" },
    { id: "data-collected", title: "3. Categories of Data Collected" },
    { id: "purpose-processing", title: "4. Purposes of Processing" },
    { id: "third-party-processors", title: "5. Verified Third-Party Sub-Processors" },
    { id: "security-safeguards", title: "6. Security & Multi-Tenant Isolation" },
    { id: "retention-deletion", title: "7. Data Retention & Storage Lifecycle" },
    { id: "data-principal-rights", title: "8. Data Principal Rights & Phased Enforceability" },
    { id: "statutory-governing-law", title: "9. Applicable Indian Privacy Laws" },
    { id: "contact-grievance", title: "10. Grievance Contact & Inquiries" },
  ];

  return (
    <LegalPageLayout
      title="Privacy Policy"
      subtitle="How Skill Matrix collects, processes, stores, and safeguards information across the Biztrix AI business operating system."
      badge="IT Act 2000 & DPDP Act 2023 Readiness · Skill Matrix"
      lastUpdated="December 10, 2026"
      tableOfContents={toc}
    >
      {/* 1. Entity & Scope */}
      <section id="entity-scope" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Building2 className="h-5 w-5 text-slate-700" />
          1. Entity &amp; Scope of this Policy
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          This Privacy Policy (&quot;Policy&quot;) governs the collection, processing, storage, and transfer of personal and operational information by <strong>Skill Matrix</strong>, a sole proprietorship established in India (&quot;Skill Matrix&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;), through the <strong>Biztrix AI</strong> multi-tenant software-as-a-service application (&quot;Biztrix&quot; or the &quot;Platform&quot;).
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 space-y-1.5 font-mono">
          <p><strong>Business / Trade Name:</strong> Skill Matrix</p>
          <p><strong>Legal Structure:</strong> Proprietorship / Sole Proprietor</p>
          <p><strong>Proprietor Name:</strong> [Designated Proprietor Name]</p>
          <p><strong>Principal Place of Business:</strong> Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code]</p>
          <p><strong>Statutory Registration:</strong> [Statutory Registration / GSTIN / Udyam Number, if applicable]</p>
          <p><strong>Official Contact Email:</strong> support@biztrix.in</p>
        </div>
      </section>

      {/* 2. Roles: Fiduciary vs Processor */}
      <section id="roles-fiduciary-processor" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Server className="h-5 w-5 text-slate-700" />
          2. Dual Legal Roles (Data Fiduciary vs. Data Processor)
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          In alignment with current Indian data-protection norms and forward-looking principles of the <em>Digital Personal Data Protection Act, 2023 (DPDP Act)</em>, Skill Matrix delineates its legal roles based on the actual purpose and origin of data processing. Personal data relates to natural persons (Data Principals) and is subject to statutory fiduciary duties rather than common law property ownership:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="border border-slate-200 bg-slate-50/50 rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Skill Matrix as Data Fiduciary
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Skill Matrix acts as an independent <strong>Data Fiduciary</strong> regarding the personal data of registered business owners, workspace administrators, and account holders collected for account registration, identity authentication, subscription payments processed via Razorpay, tax compliance, and platform security telemetry.
            </p>
          </div>

          <div className="border border-slate-200 bg-slate-50/50 rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
              <Database className="h-4 w-4 text-blue-600" /> Skill Matrix as Data Processor
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Regarding all customer contacts, POS bills, invoices, CRM leads, loyalty memberships, and WhatsApp messages uploaded or generated by business tenants within their workspaces, the <strong>subscribing merchant acts as the Data Fiduciary</strong> determining the purposes and means of processing. Skill Matrix acts strictly as a <strong>Data Processor</strong> hosting and processing this data solely under the merchant&apos;s lawful instructions.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Data Collected */}
      <section id="data-collected" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Database className="h-5 w-5 text-slate-700" />
          3. Categories of Personal Data Actually Collected
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Based on the actual operational features implemented within the Biztrix application, the following categories of data are collected and processed:
        </p>

        <div className="space-y-3 text-xs text-slate-700">
          <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
            <p className="font-bold text-slate-900">A. Account &amp; Identity Data (Platform Users)</p>
            <p className="text-slate-600">Full Name, Email Address, Mobile Phone Number, Login Password (hashed by Firebase Auth), Google Account UID &amp; Display Name (when using Google Sign-In), Business Trade Name, Assigned Workspace Role.</p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
            <p className="font-bold text-slate-900">B. Customer &amp; CRM Records (Tenant Data)</p>
            <p className="text-slate-600">Customer Names, Mobile Numbers, Postal Addresses, City, Pincode, GSTIN (optional), CRM Lead details, Public Grievance descriptions, and Customer Feedback ratings and comments.</p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
            <p className="font-bold text-slate-900">C. Commercial &amp; Financial Operations Data</p>
            <p className="text-slate-600">Itemized POS invoices, HSN codes, product pricing, tax slabs (CGST, SGST, IGST), cashbook credit/debit logs, payment modes (Cash, UPI, Card, Udhaar credit balances), vendor bank account details, and staff attendance/daily wages.</p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
            <p className="font-bold text-slate-900">D. Marketing &amp; WhatsApp Communications Data</p>
            <p className="text-slate-600">Recipient mobile numbers, affirmative marketing consent status (<code className="bg-slate-100 px-1 py-0.5 rounded">whatsappOptIn</code>), consent timestamps, consent source markers, WhatsApp message thread content, and Meta delivery receipt timestamps.</p>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1">
            <p className="font-bold text-slate-900">E. Technical &amp; Operational Security Telemetry</p>
            <p className="text-slate-600">Client IP addresses processed ephemerally in volatile memory (retained for up to 5 minutes solely for sliding-window anti-abuse rate-limiting on public forms; not persisted to database) and essential browser storage tokens for authentication session persistence.</p>
          </div>
        </div>
      </section>

      {/* 4. Purpose of Processing */}
      <section id="purpose-processing" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          4. Purposes of Processing
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
          <li>To provision, authenticate, and maintain merchant workspaces and multi-user access permissions.</li>
          <li>To generate GST-compliant retail and tax invoices, bills of supply, and computerized cashbooks.</li>
          <li>To execute merchant-initiated transactional communications (e.g., POS bill dispatch, member verification OTPs, support ticket updates).</li>
          <li>To process subscription billing and platform fees through our authorized payment aggregator (Razorpay).</li>
          <li>To prevent automated denial-of-service, brute-force form flooding, and credential abuse through server-side rate limits.</li>
          <li>To comply with mandatory statutory obligations under Indian tax, corporate, and electronic recordkeeping laws.</li>
        </ul>
      </section>

      {/* 5. Third-Party Processors */}
      <section id="third-party-processors" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Server className="h-5 w-5 text-slate-700" />
          5. Verified Third-Party Service Providers (Sub-Processors)
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Skill Matrix transfers data only to the following verified third-party technical providers strictly necessary for operating the Biztrix platform:
        </p>

        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Provider</th>
                <th className="py-2.5 px-3">Purpose</th>
                <th className="py-2.5 px-3">Data Processed</th>
                <th className="py-2.5 px-3">Jurisdiction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-600">
              <tr>
                <td className="py-2 px-3 font-semibold text-slate-900">Google Cloud / Firebase</td>
                <td className="py-2 px-3">Cloud database, authentication &amp; hosting</td>
                <td className="py-2 px-3">User credentials, database documents</td>
                <td className="py-2 px-3">India (asia-south1) / Global redundancy</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-semibold text-slate-900">Razorpay Software Pvt. Ltd.</td>
                <td className="py-2 px-3">Subscription &amp; online payment processing</td>
                <td className="py-2 px-3">Order amounts, transaction IDs, customer contact</td>
                <td className="py-2 px-3">India</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-semibold text-slate-900">Meta Platforms, Inc.</td>
                <td className="py-2 px-3">WhatsApp Business Cloud API messaging</td>
                <td className="py-2 px-3">Recipient phone, customer name, template text</td>
                <td className="py-2 px-3">Global / Meta enterprise infrastructure</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-semibold text-slate-900">Google Gemini AI (Genkit)</td>
                <td className="py-2 px-3">Automated receipt OCR &amp; catalog assistance (opt-in)</td>
                <td className="py-2 px-3">Receipt text, operational prompts, catalog text</td>
                <td className="py-2 px-3">Subject to Google developer API data terms; no independent proprietary model training</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-semibold text-slate-900">ClearTax / MasterGST / NIC</td>
                <td className="py-2 px-3">GST E-Way Bill generation (optional per tenant)</td>
                <td className="py-2 px-3">Consignor/consignee GSTIN, vehicle number, HSN</td>
                <td className="py-2 px-3">India (NIC verified servers)</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs text-slate-600 space-y-1">
          <p><strong>Note on Facebook &amp; Instagram:</strong> The social page linking settings in the application are currently in developer simulation/preview mode. No live personal data is transferred to Facebook Lead Ads or Instagram DM APIs at this time.</p>
          <p><strong>Note on Web Tracking:</strong> Biztrix first-party application pages do not deploy third-party advertising cookies, cross-domain behavioral tracking pixels, or data broker beacons in the source code; however, third-party payment aggregators (e.g. Razorpay) or external service authentication redirects may set their own essential session/security cookies when invoked during checkout or account linking.</p>
        </div>
      </section>

      {/* 6. Security Safeguards */}
      <section id="security-safeguards" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Lock className="h-5 w-5 text-slate-700" />
          6. Technical Security &amp; Multi-Tenant Isolation
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Skill Matrix enforces strict technical safeguards across the Biztrix platform codebase:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
          <li><strong>Deny-by-Default Firestore Security Rules:</strong> Every collection requires cryptographic tenant match (<code className="bg-slate-100 px-1 py-0.5 rounded">request.auth.uid in business.users</code>). Cross-tenant queries are blocked at the database engine level.</li>
          <li><strong>Server-Side Private Vault:</strong> Meta WhatsApp system tokens and GSP credentials are stored in isolated <code className="bg-slate-100 px-1 py-0.5 rounded">privateConfig</code> subcollections, completely blocked from direct browser SDK reads and accessible only through privileged server-side Admin SDK operations.</li>
          <li><strong>Affirmative Marketing Consent Enforcement:</strong> Promotional WhatsApp campaigns mandate server-verified consent (<code className="bg-slate-100 px-1 py-0.5 rounded">whatsappOptIn === true</code>). Client-supplied override flags are discarded.</li>
          <li><strong>Encrypted Transport:</strong> Communications between client browsers and the application are encrypted in transit via HTTPS / TLS as supported and managed by the platform hosting infrastructure.</li>
          <li><strong>Datastore Encryption at Rest:</strong> Customer data stored within cloud databases utilizes provider-managed encryption at rest as provided by Google Cloud standard managed infrastructure.</li>
        </ul>
      </section>

      {/* 7. Retention & Deletion */}
      <section id="retention-deletion" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          7. Data Retention &amp; Storage Lifecycle
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Personal data is retained only for the duration necessary to fulfill the purposes set out in this Policy or to comply with mandatory statutory obligations:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
          <li><strong>Active Tenant Workspaces:</strong> Data is retained for the active lifecycle of the merchant&apos;s subscription.</li>
          <li><strong>Statutory Tax &amp; Accounting Records:</strong> B2B subscription invoices, payment ledgers, and cashbooks must be retained for 72 months from the due date of furnishing the annual return (Section 44) under Section 36 of the <em>Central Goods and Services Tax Act, 2017</em> (extended where subject to proceedings under Chapter XVIII or an investigation for an offence under Chapter XIX) and Indian commercial laws. Non-accounting operational customer data and marketing leads are permanently purged upon workspace closure.</li>
          <li><strong>Cybersecurity Logs:</strong> ICT system logs and access records are maintained for 180 days pursuant to CERT-In Direction No. 20(3)/2022-CERT-In under Section 70B of the IT Act.</li>
          <li><strong>Stale Trial Workspaces:</strong> Inactive trial accounts are subject to administrative cleanup following a 30-day soft retention window, preceded by automated re-engagement warnings.</li>
        </ul>
      </section>

      {/* 8. Data Principal Rights */}
      <section id="data-principal-rights" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          8. Data Principal Rights &amp; Phased Statutory Enforceability
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          The substantive operational provisions of the <em>Digital Personal Data Protection Act, 2023</em> (Sections 3–17, including Sections 11, 12, and 13 governing Data Principal rights) are scheduled for commencement on <strong>13 May 2027</strong>. In readiness for full statutory enforceability, Skill Matrix currently provides user mechanisms to exercise the following core rights by writing to <a href="mailto:support@biztrix.in" className="text-primary font-mono hover:underline">support@biztrix.in</a>:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
            <strong>Right to Access &amp; Summary:</strong> Request confirmation and an accessible summary of personal data being processed.
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
            <strong>Right to Correction &amp; Updating:</strong> Request correction of inaccurate, misleading, or outdated personal data.
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
            <strong>Right to Erasure:</strong> Request deletion of personal data no longer necessary for the purpose or statutory compliance.
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
            <strong>Right of Grievance Redressal:</strong> Submit grievances directly to our designated Grievance Officer for timely review.
          </div>
        </div>
        <p className="text-xs text-slate-500 italic">
          *Note for Merchant Retail Customers: If your personal data was entered into Biztrix by an independent merchant (such as a local shop or contractor), that merchant is your primary Data Fiduciary. Please direct correction and erasure requests to the merchant directly. Skill Matrix will assist the merchant in fulfilling your request.
        </p>
      </section>

      {/* 9. Statutory Governing Law */}
      <section id="statutory-governing-law" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          9. Applicable Indian Privacy Laws &amp; Phased Commencement
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          This Policy is governed by the laws of India, including:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
          <li>The <em>Information Technology Act, 2000</em> (as amended).</li>
          <li>The <em>Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011</em> (SPDI Rules), to the extent sensitive personal data or information is processed within their statutory scope.</li>
          <li>CERT-In Direction No. 20(3)/2022-CERT-In under Section 70B of the IT Act regarding cybersecurity incident reporting and 180-day ICT system log preservation.</li>
          <li>The <em>Digital Personal Data Protection Act, 2023 (DPDP Act)</em>, acknowledging that substantive provisions (Sections 3–17) are scheduled for commencement on <strong>13 May 2027</strong> pursuant to central government notifications.</li>
        </ul>
      </section>

      {/* 10. Contact & Grievance */}
      <section id="contact-grievance" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Mail className="h-5 w-5 text-slate-700" />
          10. Grievance Contact &amp; Inquiries
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          For any questions, concerns, or requests regarding this Privacy Policy or your personal data, please contact our designated grievance channel:
        </p>
        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 text-xs text-slate-800 space-y-1 font-mono">
          <p><strong>Entity:</strong> Skill Matrix (Sole Proprietor)</p>
          <p><strong>Designated Grievance Officer:</strong> [Designated Grievance Officer Name]</p>
          <p><strong>Official Email:</strong> support@biztrix.in</p>
          <p><strong>Physical Address:</strong> Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code]</p>
          <p><strong>Acknowledgement Window:</strong> Within 24 hours for intermediary grievances / 48 hours for general support inquiries</p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
