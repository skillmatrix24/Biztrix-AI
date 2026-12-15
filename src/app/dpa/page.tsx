import React from 'react';
import { LegalPageLayout } from '@/components/legal/LegalPageLayout';
import Link from 'next/link';

export const metadata = {
  title: 'Data Processing Agreement (DPA) | Biztrix by Skill Matrix',
  description: 'B2B Data Processing Agreement establishing contractual data protection safeguards and forward-looking alignment with Section 8 of the Digital Personal Data Protection Act, 2023 between Skill Matrix and Subscribed Merchants.',
};

const dpaSections = [
  { id: 'preamble', title: '1. Preamble & Contractual Framework' },
  { id: 'definitions', title: '2. Definitions' },
  { id: 'roles', title: '3. Scope & Distinct Legal Roles' },
  { id: 'instructions', title: '4. Processing Instructions' },
  { id: 'sub-processors', title: '5. Authorized Sub-Processors' },
  { id: 'security', title: '6. Technical & Organizational Safeguards' },
  { id: 'breach', title: '7. Security Incident & Breach Notification' },
  { id: 'data-principal-rights', title: '8. Assisting Data Fiduciaries' },
  { id: 'deletion-return', title: '9. Data Return & Deletion' },
  { id: 'audits', title: '10. Compliance Verification' },
  { id: 'term-termination', title: '11. Term & Jurisdiction' },
];

export default function DpaPage() {
  return (
    <LegalPageLayout
      title="Data Processing Agreement"
      subtitle="B2B contractual agreement governing the processing of Customer Personal Data, establishing contractual safeguards and forward-looking alignment with Section 8 of the Digital Personal Data Protection Act, 2023."
      lastUpdated="December 10, 2026"
      badge="B2B Contractual Safeguard · Skill Matrix"
      tableOfContents={dpaSections}
    >
      {/* 1. PREAMBLE */}
      <section id="preamble">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          1. Preamble &amp; Contractual Framework
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          This Data Processing Agreement (&ldquo;<strong>DPA</strong>&rdquo; or &ldquo;<strong>Agreement</strong>&rdquo;) supplements the 
          <Link href="/terms" className="text-blue-600 underline mx-1">Biztrix Terms of Service</Link> 
          entered into by and between <strong>Skill Matrix</strong>, a sole proprietorship established under the laws of India, having its principal place of business at 
          <em> Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code], India (&ldquo;<strong>Skill Matrix</strong>&rdquo;, &ldquo;<strong>Processor</strong>&rdquo;, &ldquo;<strong>we</strong>&rdquo;, or &ldquo;<strong>us</strong>&rdquo;)</em>, 
          and the business entity or subscriber utilizing the Biztrix platform (&ldquo;<strong>Merchant</strong>&rdquo;, &ldquo;<strong>Customer</strong>&rdquo;, or &ldquo;<strong>Data Fiduciary</strong>&rdquo;).
        </p>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          <strong>Statutory Context &amp; Phased Commencement:</strong> The Parliament of India has enacted the <em>Digital Personal Data Protection Act, 2023 (DPDP Act)</em>. The substantive operational provisions in Sections 3–17 (including Section 8 governing data processor obligations) are scheduled for commencement on <strong>13 May 2027</strong>. In the interim, this DPA serves as a binding commercial contract and proactive voluntary safeguard, formalizing privacy controls under the <em>Information Technology Act, 2000</em> and the <em>SPDI Rules, 2011</em> while ensuring seamless compliance upon full DPDP Act commencement.
        </p>
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-xs text-blue-900">
          <strong>Binding Relationship:</strong> By registering a Biztrix business account, accessing workspace administration, or ingesting customer data into the software, the Merchant agrees to be bound by this DPA on behalf of itself and its authorized business entities.
        </div>
      </section>

      {/* 2. DEFINITIONS */}
      <section id="definitions">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          2. Definitions
        </h2>
        <div className="space-y-3 text-sm text-slate-700">
          <p>
            <strong>&ldquo;Customer Personal Data&rdquo;</strong> means any digital personal data relating to an identified or identifiable natural person uploaded, synchronized, inputted, or transmitted into the Biztrix platform by the Merchant, its staff, or its customers.
          </p>
          <p>
            <strong>&ldquo;Data Fiduciary&rdquo;</strong> refers to the entity that determines the purpose and means of the processing of personal data (corresponding to the Merchant for its retail customer records, and Skill Matrix for its direct platform subscriber accounts).
          </p>
          <p>
            <strong>&ldquo;Data Processor&rdquo;</strong> refers to the entity that processes Customer Personal Data on behalf of and under the documented instructions of the Data Fiduciary (Skill Matrix, in respect of Merchant workspace data).
          </p>
          <p>
            <strong>&ldquo;Data Principal&rdquo;</strong> means the individual to whom the personal data relates, including the Merchant&rsquo;s retail shoppers, CRM leads, solar project clients, and staff members.
          </p>
          <p>
            <strong>&ldquo;Personal Data Breach&rdquo;</strong> means any unauthorized processing of personal data or accidental disclosure, acquisition, sharing, use, alteration, destruction of, or loss of access to personal data that compromises the confidentiality, integrity, or availability of personal data.
          </p>
          <p>
            <strong>&ldquo;Sub-Processor&rdquo;</strong> means any third-party infrastructure or service provider appointed by Skill Matrix to process Customer Personal Data in connection with the Platform.
          </p>
        </div>
      </section>

      {/* 3. ROLES OF PARTIES */}
      <section id="roles">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          3. Scope &amp; Distinct Legal Roles
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-4">
          The parties recognize and agree to the following operational distinction of data roles based on actual processing activities:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50">
            <h3 className="font-semibold text-slate-900 text-sm mb-2 flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              Merchant as Data Fiduciary (Tenant Data)
            </h3>
            <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
              <li>Determines the purposes and lawful means of processing Customer Personal Data uploaded to its workspace.</li>
              <li>Controls customer outreach, POS billing, CRM lead tracking, and marketing automation.</li>
              <li>Is solely responsible for procuring valid affirmative consent or establishing lawful grounds before inputting personal data into Biztrix.</li>
              <li>Must display its own customer privacy notices and honor consumer opt-out requests.</li>
            </ul>
          </div>
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50">
            <h3 className="font-semibold text-slate-900 text-sm mb-2 flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
              Skill Matrix as Data Processor
            </h3>
            <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
              <li>Processes Customer Personal Data strictly upon the documented instructions of the Merchant.</li>
              <li>Does not sell, rent, commercialize, or cross-profile Merchant data across independent tenants.</li>
              <li>Maintains logical multi-tenant database isolation preventing cross-tenant access.</li>
              <li>Engages infrastructure Sub-Processors under contractual terms consistent with this Agreement.</li>
            </ul>
          </div>
        </div>

        <div className="bg-slate-100 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 mb-2 space-y-1.5">
          <p>
            <strong>Personal Data vs. Commercial Property:</strong> The parties acknowledge that personal data relates to natural persons (Data Principals) and is governed by statutory data-protection duties rather than common law property ownership. The Merchant retains all proprietary rights in its business documents, commercial spreadsheets, trade secrets, logos, and invoices.
          </p>
          <p>
            <strong>Skill Matrix Independent Data Fiduciary Role:</strong> For the avoidance of doubt, Skill Matrix acts as an independent Data Fiduciary (not a processor) solely regarding the direct business contact details, billing credentials, and system telemetry of the subscribing business owner or workspace administrator, as detailed in our <Link href="/privacy" className="text-blue-600 underline">Privacy Policy</Link>.
          </p>
        </div>
      </section>

      {/* 4. PROCESSING INSTRUCTIONS */}
      <section id="instructions">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          4. Documented Processing Instructions
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Skill Matrix shall process Customer Personal Data only on documented instructions from the Merchant, which comprise:
        </p>
        <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700 mb-4">
          <li>The standard performance and delivery of Biztrix software modules enabled by the Merchant (e.g., POS checkout, catalog generation, invoice issuance, WhatsApp campaign execution, attendance logging).</li>
          <li>System configuration commands, API invocations, and manual data entries initiated by the Merchant&rsquo;s authorized administrative users.</li>
          <li>Compliance with applicable statutory requirements under Indian law (e.g., furnishing accounting data to judicial or law enforcement authorities upon receipt of lawful orders under Section 91 of the Code of Criminal Procedure, 1973 / Section 94 of Bharatiya Nagarik Suraksha Sanhita, 2023).</li>
        </ol>
        <p className="text-xs text-slate-600">
          If Skill Matrix believes an instruction given by the Merchant infringes applicable Indian data protection laws, Skill Matrix will promptly inform the Merchant.
        </p>
      </section>

      {/* 5. SUB-PROCESSORS */}
      <section id="sub-processors">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          5. Authorized Sub-Processors
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          The Merchant hereby grants Skill Matrix general written authorization to engage the following sub-processors to assist in delivering platform capabilities:
        </p>
        <div className="overflow-x-auto border border-slate-200 rounded-lg mb-4">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Sub-Processor</th>
                <th className="py-2.5 px-3">Purpose &amp; Scope</th>
                <th className="py-2.5 px-3">Hosting / Operations Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-600">
              <tr>
                <td className="py-2 px-3 font-medium text-slate-900">Google Cloud / Firebase</td>
                <td className="py-2 px-3">Cloud database (Firestore), authentication engine, and application hosting.</td>
                <td className="py-2 px-3">India Region (asia-south1) / Global redundancy</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-medium text-slate-900">Razorpay Software Pvt. Ltd.</td>
                <td className="py-2 px-3">Subscription billing, UPI/card checkout tokenization, and recurring mandates.</td>
                <td className="py-2 px-3">India (RBI localized payment storage)</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-medium text-slate-900">Meta Platforms, Inc. (WhatsApp Cloud API)</td>
                <td className="py-2 px-3">Transmission of template-based transactional bills and affirmative promotional messages.</td>
                <td className="py-2 px-3">Global / Meta enterprise infrastructure</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-medium text-slate-900">Google Gemini AI (via Genkit SDK)</td>
                <td className="py-2 px-3">Opt-in automated receipt OCR, business summarization, and catalog tagging.</td>
                <td className="py-2 px-3">Google enterprise cloud infrastructure</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-medium text-slate-900">Licensed GSP / GST Suvidha Providers</td>
                <td className="py-2 px-3">Government NIC E-Way Bill and E-Invoice API generation (when enabled by Merchant).</td>
                <td className="py-2 px-3">India (NIC verified servers)</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Skill Matrix imposes contractual obligations on each sub-processor no less protective than those contained in this DPA, and remains accountable to the Merchant for the performance of its sub-processors&rsquo; obligations.
        </p>
      </section>

      {/* 6. SECURITY SAFEGUARDS */}
      <section id="security">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          6. Technical &amp; Organizational Safeguards
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Pursuant to Rule 8 of the Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011 (to the extent sensitive personal data or information is processed within its statutory scope), Skill Matrix maintains the following technical and operational measures:
        </p>
        <ul className="list-disc pl-5 space-y-2 text-xs text-slate-700 mb-4">
          <li><strong>Logical Multi-Tenant Isolation:</strong> Separation of tenant records within Firestore enforced through server-side verification and security rules ensuring only authenticated members of a specific business workspace can query its data.</li>
          <li><strong>Encrypted Transport:</strong> External web communications are encrypted in transit via HTTPS / TLS as supported and managed by the platform hosting infrastructure.</li>
          <li><strong>Datastore Encryption at Rest:</strong> Customer data stored within cloud databases utilizes provider-managed encryption at rest as provided by Google Cloud standard managed infrastructure.</li>
          <li><strong>Role-Based Access Control (RBAC):</strong> Granular permissions restrict access to sensitive customer contacts, transaction ledgers, and API tokens based on staff roles.</li>
          <li><strong>AI Assistance &amp; Data Usage:</strong> Opt-in AI assistance features (e.g. automated receipt OCR and text drafting) are processed using Google Gemini models via Google&rsquo;s Genkit SDK, subject to Google Cloud and Google AI developer API data processing terms and policies. Skill Matrix does not independently train proprietary foundation models on customer data.</li>
          <li><strong>Access Audit Logging:</strong> Maintenance of server-side audit trails recording administrative access, customer exports, and campaign dispatches.</li>
        </ul>
      </section>

      {/* 7. DATA BREACH NOTIFICATION */}
      <section id="breach">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          7. Security Incident &amp; Breach Notification
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Skill Matrix distinguishes contractual merchant notifications from mandatory statutory cybersecurity reporting under Indian law:
        </p>
        <div className="space-y-3 text-xs text-slate-700 mb-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong className="text-slate-900">Contractual Merchant Notification:</strong> In the event Skill Matrix confirms a Personal Data Breach directly impacting the Merchant&rsquo;s Customer Personal Data, Skill Matrix shall notify the affected Merchant <strong>without undue delay</strong>, providing available information regarding the nature of the incident, affected data categories, and mitigation steps taken.
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong className="text-slate-900">CERT-In Statutory Reporting:</strong> In accordance with CERT-In Direction No. 20(3)/2022-CERT-In under Section 70B of the Information Technology Act, 2000, Skill Matrix independently reports specified cybersecurity incidents to the Indian Computer Emergency Response Team (CERT-In) within mandatory statutory timelines (such as within 6 hours of noticing the incident, where applicable).
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong className="text-slate-900">Data Protection Board Notification (Future Statutory Obligation):</strong> Following the commencement of Section 8(6) of the DPDP Act (scheduled for 13 May 2027), Skill Matrix will further assist the Merchant in fulfilling statutory personal data breach reporting to the Data Protection Board of India in accordance with rules notified thereunder.
          </div>
        </div>
      </section>

      {/* 8. ASSISTING DATA FIDUCIARIES */}
      <section id="data-principal-rights">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          8. Assisting the Data Fiduciary (Data Principal Rights)
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Taking into account the nature of the processing, Skill Matrix provides the Merchant with functional software controls to facilitate fulfillment of consumer requests:
        </p>
        <div className="space-y-2 text-xs text-slate-700">
          <p><strong>Access &amp; Summary:</strong> Merchants may export customer profile summaries, invoice histories, and quotation ledgers directly from the Biztrix administration portal in CSV or PDF format.</p>
          <p><strong>Correction &amp; Updating:</strong> Merchants possess editing capabilities to update phone numbers, addresses, GSTIN numbers, or marketing consent statuses.</p>
          <p><strong>Erasure &amp; Opt-Out:</strong> Merchants may remove customer profiles or update affirmative marketing opt-in statuses to prevent automated campaign outreach.</p>
          <p><strong>Grievance Redressal Support:</strong> Where an end-consumer submits a privacy grievance directly to Skill Matrix regarding a Merchant&rsquo;s operations, Skill Matrix will promptly redirect the consumer to the respective Merchant Fiduciary.</p>
        </div>
      </section>

      {/* 9. RETURN & DELETION */}
      <section id="deletion-return">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          9. Return and Deletion of Personal Data
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Upon termination or expiry of the Merchant&rsquo;s subscription agreement:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-700 mb-3">
          <li>The Merchant may export workspace data prior to account closure via standard export tools.</li>
          <li>Following closure verification, Skill Matrix deactivates the workspace and queues customer data for permanent purge in accordance with our <Link href="/data-deletion" className="text-blue-600 underline">Data Deletion Policy</Link>.</li>
          <li><strong>Statutory Retention Carve-out:</strong> As required by Section 36 of the Central Goods and Services Tax Act, 2017 and Indian accounting statutes, Skill Matrix retains platform subscription tax invoices and financial audit logs for statutory limitation periods (72 months from the relevant annual return due date). Non-accounting operational data is not retained beyond necessity.</li>
        </ul>
      </section>

      {/* 10. COMPLIANCE VERIFICATION */}
      <section id="audits">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          10. Compliance Verification
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Skill Matrix shall make available to the Merchant reasonable information necessary to demonstrate compliance with the obligations laid down in this DPA. Due to multi-tenant security architecture and confidential cloud infrastructure, on-site physical audits are not permissible; compliance is demonstrated through third-party security certifications of cloud sub-processors (such as ISO/IEC 27001 and SOC 2 Type II certificates of Google Cloud) and technical documentation provided upon written request.
        </p>
      </section>

      {/* 11. TERM & JURISDICTION */}
      <section id="term-termination">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          11. Term, Governing Law &amp; Dispute Resolution
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          This DPA enters into force simultaneously with the Merchant&rsquo;s acceptance of the Terms of Service and continues until all Customer Personal Data processed on behalf of the Merchant is deleted or returned.
        </p>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          This Agreement is governed exclusively by the laws of India. Any legal dispute, arbitration, or statutory enforcement action arising under or in connection with this DPA shall be submitted to the exclusive jurisdiction of the competent civil courts at 
          <strong> [Designated Court Jurisdiction, e.g., Dhamtari / Raipur, Chhattisgarh]</strong>.
        </p>
        <div className="border-t border-slate-200 pt-4 mt-6 text-xs text-slate-500">
          <p>For questions or DPA inquiries, contact Skill Matrix at <a href="mailto:support@biztrix.in" className="text-blue-600 underline">support@biztrix.in</a>.</p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
