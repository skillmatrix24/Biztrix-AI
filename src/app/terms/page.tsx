import React from "react";
import { LegalPageLayout } from "@/components/legal/LegalPageLayout";
import { ShieldCheck, FileText, AlertCircle, Building2, Scale, Lock, RefreshCcw, CreditCard } from "lucide-react";

export const metadata = {
  title: "Terms & Conditions | Biztrix AI (Skill Matrix)",
  description:
    "Terms and Conditions governing the use of the Biztrix AI business operating system provided by Skill Matrix.",
};

export default function TermsAndConditionsPage() {
  const toc = [
    { id: "acceptance-terms", title: "1. Acceptance & Contractual Relationship" },
    { id: "account-registration", title: "2. Account Registration & Team Security" },
    { id: "subscriptions-billing", title: "3. Subscriptions, Free Trials & Billing" },
    { id: "acceptable-use", title: "4. Acceptable Use & Prohibited Activities" },
    { id: "third-party-integrations", title: "5. Third-Party Services & API Limits" },
    { id: "intellectual-property", title: "6. Intellectual Property Rights" },
    { id: "suspension-termination", title: "7. Suspension, Termination & Stale Purge" },
    { id: "disclaimers-liability", title: "8. Disclaimers & Limitation of Liability" },
    { id: "governing-law", title: "9. Governing Law & Dispute Resolution" },
    { id: "contact-information", title: "10. Contact Information" },
  ];

  return (
    <LegalPageLayout
      title="Terms &amp; Conditions"
      subtitle="Standard B2B Software-as-a-Service Terms governing workspace access, commercial operations, and platform usage."
      badge="B2B Master Service Terms · Skill Matrix"
      lastUpdated="December 10, 2026"
      tableOfContents={toc}
    >
      {/* 1. Acceptance */}
      <section id="acceptance-terms" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Scale className="h-5 w-5 text-slate-700" />
          1. Acceptance &amp; Contractual Relationship
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          These Terms and Conditions (&quot;Terms&quot;) constitute a legally binding agreement between <strong>Skill Matrix</strong>, a sole proprietorship established in Chhattisgarh, India (&quot;Skill Matrix&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;), and the individual or business entity registering for, accessing, or subscribing to the <strong>Biztrix AI</strong> business operating system (&quot;Biztrix&quot;, &quot;Customer&quot;, &quot;Merchant&quot;, or &quot;User&quot;).
        </p>
        <p className="text-sm text-slate-600 leading-relaxed">
          By creating a workspace, signing in with Google or Phone OTP, or accessing any Biztrix module, you represent that you have the legal authority to bind yourself or the business organization you represent to these Terms. If you do not agree to these Terms, you must immediately refrain from accessing or using the Platform.
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 font-mono space-y-1">
          <p><strong>Service Provider:</strong> Skill Matrix (Sole Proprietorship: [Designated Proprietor Name])</p>
          <p><strong>Business Address:</strong> Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code]</p>
          <p><strong>Official Inquiries:</strong> support@biztrix.in</p>
        </div>
      </section>

      {/* 2. Account Registration & Team Security */}
      <section id="account-registration" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Lock className="h-5 w-5 text-slate-700" />
          2. Account Registration &amp; Team Security
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
          <li><strong>Accurate Information:</strong> You agree to provide true, accurate, and current business details during registration and to maintain them up to date.</li>
          <li><strong>Credential Confidentiality:</strong> You are responsible for maintaining the confidentiality of your account credentials, passwords, Phone OTP codes, and private API tokens. All actions performed under your workspace are deemed authorized by you.</li>
          <li><strong>Role-Based Access Control (RBAC):</strong> The platform provides distinct workspace roles (<code className="bg-slate-100 px-1 py-0.5 rounded">Owner</code>, <code className="bg-slate-100 px-1 py-0.5 rounded">Admin</code>, <code className="bg-slate-100 px-1 py-0.5 rounded">Manager</code>, <code className="bg-slate-100 px-1 py-0.5 rounded">Staff</code>, <code className="bg-slate-100 px-1 py-0.5 rounded">Cashier</code>, <code className="bg-slate-100 px-1 py-0.5 rounded">Agent</code>). You are responsible for assigning appropriate permissions to staff and immediately revoking access for departing personnel.</li>
          <li><strong>Notification of Breach:</strong> You must immediately notify Skill Matrix at <a href="mailto:support@biztrix.in" className="text-primary font-mono hover:underline">support@biztrix.in</a> upon becoming aware of any unauthorized access or security breach involving your workspace.</li>
        </ul>
      </section>

      {/* 3. Subscriptions, Trials & Billing */}
      <section id="subscriptions-billing" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <CreditCard className="h-5 w-5 text-slate-700" />
          3. Subscriptions, Free Trials &amp; Payment Terms
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
          <li><strong>Free Core OS &amp; Free Trial:</strong> Biztrix offers free core POS billing features alongside an initial 14-day free trial on modular growth suites. No credit card is required to initiate a free trial.</li>
          <li><strong>Modular Paid Suites:</strong> Access to advanced capabilities (such as Online Storefronts, WhatsApp Marketing Automation, Loyalty CRM, and Solar EPC Management) requires an active paid subscription or modular add-on activation.</li>
          <li><strong>Payment Gateway:</strong> All subscription charges and platform fees are processed securely through our authorized payment aggregator, Razorpay Software Private Limited. All charges are denominated in Indian Rupees (INR) and are exclusive of applicable Goods and Services Tax (GST) unless expressly indicated otherwise.</li>
          <li><strong>Non-Refundable Policy:</strong> As detailed in our separate <a href="/refund" className="text-primary font-semibold hover:underline">Refund &amp; Cancellation Policy</a>, all subscription fees paid are non-refundable, subject strictly to mandatory statutory consumer protections under Indian law.</li>
        </ul>
      </section>

      {/* 4. Acceptable Use */}
      <section id="acceptable-use" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-slate-700" />
          4. Acceptable Use &amp; Prohibited Activities
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          You agree to use Biztrix strictly for lawful commercial purposes. You agree that you shall NOT:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
          <li>Send unsolicited bulk promotional messages (spam) or contact individuals via WhatsApp without verified affirmative marketing consent (<code className="bg-slate-100 px-1 py-0.5 rounded">whatsappOptIn === true</code>) complying with Meta Business Messaging Policies, the <em>Information Technology Act, 2000</em>, and forward-looking alignment with the <em>Digital Personal Data Protection Act, 2023</em> (scheduled for commencement on 13 May 2027).</li>
          <li>Reverse engineer, decompile, disassemble, or extract source code, blueprints, or algorithms from the Platform.</li>
          <li>Interfere with, flood, bypass, or circumvent platform rate-limiters, Firestore security rules, or token vaults.</li>
          <li>Store, transmit, or distribute fraudulent invoices, defamatory content, infringing intellectual property, or materials prohibited under the <em>Information Technology Act, 2000</em>.</li>
          <li>Upload customer lists obtained illicitly or without proper data fiduciary consent.</li>
        </ul>
      </section>

      {/* 5. Third-Party Services */}
      <section id="third-party-integrations" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          5. Third-Party Integrations &amp; Service Availability
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Biztrix connects with external third-party services, including Google Cloud/Firebase, Razorpay, Meta WhatsApp Cloud API, and GST Suvidha Provider (GSP) networks. You acknowledge that:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
          <li>Skill Matrix does not control third-party networks and is not liable for service outages, rate limiting, template rejection, or policy enforcement actions enacted by third parties (e.g. Meta WABA account suspension or government GST portal downtime).</li>
          <li>Your use of third-party features is subject to the respective third party&apos;s terms of service and acceptable use policies.</li>
        </ul>
      </section>

      {/* 6. Intellectual Property */}
      <section id="intellectual-property" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-slate-700" />
          6. Intellectual Property Rights
        </h2>
        <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
          <p>
            <strong>Skill Matrix Ownership:</strong> Skill Matrix exclusively owns all right, title, and interest in and to the Biztrix platform, codebase, user interfaces, branding, domain names, logos, database blueprints, and AI prompt workflows. No intellectual property rights are transferred to you other than a limited, non-exclusive, revocable license to access the Platform during your active subscription.
          </p>
          <p>
            <strong>Customer Materials &amp; Personal Data Governance:</strong> You retain all proprietary rights in your commercial business records, trade secrets, logos, catalog pricing, and custom invoice templates uploaded to your workspace. Regarding any digital personal data of living individuals (Data Principals) contained within customer ledgers or contact books, the parties govern such processing under their respective statutory roles as Data Fiduciary (the Merchant) and Data Processor (Skill Matrix) as set forth in the <a href="/dpa" className="text-primary font-semibold hover:underline">Data Processing Agreement (DPA)</a>, rather than by ordinary property ownership. You grant Skill Matrix a limited operational license to host, process, and transmit Customer Data solely to deliver the requested SaaS services to you.
          </p>
        </div>
      </section>

      {/* 7. Suspension & Termination */}
      <section id="suspension-termination" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          7. Suspension, Termination &amp; Stale Workspace Purge
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
          <li><strong>Termination by Customer:</strong> You may cancel your subscription at any time through workspace settings or by writing to support@biztrix.in. Access continues through the end of the current paid billing cycle.</li>
          <li><strong>Suspension by Skill Matrix:</strong> Skill Matrix may suspend or terminate your workspace immediately if you violate these Terms, engage in unsolicited marketing spam, default on payments, or compromise platform security.</li>
          <li><strong>Stale Trial Cleanup:</strong> Workspaces whose trial has expired and remain inactive for more than 30 days are subject to administrative cleanup following automated email/WhatsApp re-engagement notices.</li>
        </ul>
      </section>

      {/* 8. Disclaimers & Liability */}
      <section id="disclaimers-liability" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          8. Disclaimers &amp; Limitation of Liability
        </h2>
        <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
          <p>
            <strong>&quot;AS-IS&quot; PROVISION:</strong> TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE INDIAN LAW, BIZTRIX IS PROVIDED &quot;AS IS&quot; AND &quot;AS AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS, IMPLIED, STATUTORY, OR OTHERWISE, INCLUDING WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR UNINTERRUPTED AVAILABILITY.
          </p>
          <p>
            <strong>LIABILITY CAP:</strong> TO THE MAXIMUM EXTENT PERMITTED UNDER APPLICABLE INDIAN LAW AND EXCEPT FOR LIABILITIES THAT CANNOT BE LAWFULLY LIMITED OR EXCLUDED (SUCH AS FRAUD, WILLFUL MISCONDUCT, OR MANDATORY STATUTORY CONSUMER RIGHTS WHERE APPLICABLE), THE AGGREGATE LIABILITY OF SKILL MATRIX FOR ANY AND ALL CLAIMS ARISING OUT OF OR RELATING TO THESE TERMS OR BIZTRIX SHALL BE STRICTLY LIMITED TO THE TOTAL FEES ACTUALLY PAID BY YOU TO SKILL MATRIX IN THE THREE (3) MONTHS IMMEDIATELY PRECEDING THE EVENT GIVING RISE TO LIABILITY.
          </p>
          <p>
            <strong>EXCLUSION OF CONSEQUENTIAL DAMAGES:</strong> TO THE MAXIMUM EXTENT PERMITTED BY LAW, IN NO EVENT SHALL SKILL MATRIX BE LIABLE FOR ANY INDIRECT, SPECIAL, INCIDENTAL, CONSEQUENTIAL, PUNITIVE, OR EXEMPLARY DAMAGES, INCLUDING LOSS OF PROFITS, LOSS OF REVENUE, LOSS OF DATA, REPUTATIONAL HARM, OR BUSINESS INTERRUPTION.
          </p>
        </div>
      </section>

      {/* 9. Governing Law */}
      <section id="governing-law" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          9. Governing Law &amp; Dispute Resolution
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          These Terms shall be governed by, interpreted, and construed in accordance with the substantive laws of the Republic of India, without regard to conflict of law principles.
        </p>
        <p className="text-sm text-slate-600 leading-relaxed">
          Any dispute, controversy, or claim arising out of or in connection with these Terms shall first be attempted to be resolved amicably through mutual discussion within thirty (30) days of written notice. If unresolved, the dispute shall be subject to the exclusive jurisdiction of the competent courts located in <strong>[Designated Court Jurisdiction, e.g., Dhamtari / Raipur, Chhattisgarh]</strong>, India.
        </p>
      </section>

      {/* 10. Contact */}
      <section id="contact-information" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          10. Contact Information
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          For commercial agreements, inquiries, or notices under these Terms, please contact:
        </p>
        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 text-xs text-slate-800 space-y-1 font-mono">
          <p><strong>Entity:</strong> Skill Matrix (Sole Proprietor: [Designated Proprietor Name])</p>
          <p><strong>Principal Place of Business:</strong> Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code]</p>
          <p><strong>Official Inquiries Email:</strong> support@biztrix.in</p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
