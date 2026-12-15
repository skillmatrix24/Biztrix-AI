import React from "react";
import { LegalPageLayout } from "@/components/legal/LegalPageLayout";
import { CreditCard, AlertCircle, RefreshCcw, CheckCircle2, ShieldCheck, Mail, HelpCircle } from "lucide-react";

export const metadata = {
  title: "Refund & Cancellation Policy | Biztrix AI (Skill Matrix)",
  description:
    "Refund and Cancellation Policy of Skill Matrix for the Biztrix AI SaaS platform subscriptions and modular add-on suites.",
};

export default function RefundPolicyPage() {
  const toc = [
    { id: "general-refund-policy", title: "1. Commercial Policy (Non-Refundable)" },
    { id: "statutory-rights", title: "2. Statutory Consumer Protections & Indian Law" },
    { id: "subscription-cancellation", title: "3. Subscription Cancellation & Continued Access" },
    { id: "duplicate-charges", title: "4. Duplicate & Erroneous Transactions" },
    { id: "failed-transactions", title: "5. Failed Bank Debits & Reconciliation" },
    { id: "unauthorized-transactions", title: "6. Unauthorized Payment Inquiries" },
    { id: "dispute-process", title: "7. Claims & Resolution Procedure" },
    { id: "contact-support", title: "8. Billing Support Contact" },
  ];

  return (
    <LegalPageLayout
      title="Refund &amp; Cancellation Policy"
      subtitle="Commercial terms regarding subscription cancellations, modular add-on charges, payment reconciliation, and statutory consumer protections."
      badge="Commercial &amp; Statutory Policy · Skill Matrix"
      lastUpdated="December 10, 2026"
      tableOfContents={toc}
    >
      {/* 1. General Refund Policy */}
      <section id="general-refund-policy" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <CreditCard className="h-5 w-5 text-slate-700" />
          1. Commercial Policy: Non-Refundable Subscriptions
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          At <strong>Skill Matrix</strong>, we provide businesses with full access to the Biztrix Core OS and a <strong>14-day free trial</strong> across our modular growth suites so you can thoroughly evaluate features, POS billing, inventory workflows, and WhatsApp integration before making any financial commitment.
        </p>
        <div className="border border-amber-200 bg-amber-50/60 rounded-xl p-4 text-xs text-amber-950 space-y-2">
          <p className="font-bold flex items-center gap-1.5 text-amber-900">
            <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
            General Commercial Rule:
          </p>
          <p className="leading-relaxed">
            All subscription fees, modular suite charges, and add-on activation payments made to Skill Matrix for Biztrix are <strong>generally non-refundable</strong> once processed, subject to mandatory statutory exceptions provided under applicable Indian laws. Skill Matrix does not provide pro-rated refunds or credit balances for partially used monthly or annual subscription periods.
          </p>
        </div>
      </section>

      {/* 2. Statutory Consumer Rights */}
      <section id="statutory-rights" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-slate-700" />
          2. Mandatory Statutory Consumer Protections &amp; Indian Law
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Nothing in this Policy is intended to exclude, restrict, or modify any statutory consumer guarantees, warranties, or remedies that cannot be lawfully excluded under applicable Indian laws, including the <em>Consumer Protection Act, 2019</em> and the <em>Consumer Protection (E-Commerce) Rules, 2020</em>.
        </p>
        <p className="text-xs text-slate-600 leading-relaxed">
          Where mandatory Indian law implies a non-waivable statutory right or requires a remedy for a verified, proven total failure of service delivery attributable solely to Skill Matrix that cannot be cured within a reasonable period, our liability shall be evaluated and resolved strictly in accordance with such statutory requirements.
        </p>
      </section>

      {/* 3. Subscription Cancellation */}
      <section id="subscription-cancellation" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <RefreshCcw className="h-5 w-5 text-slate-700" />
          3. Subscription Cancellation &amp; Continued Access
        </h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
          <li><strong>Cancel Anytime:</strong> You may cancel your active subscription at any time directly through your workspace Settings under the &quot;Subscription&quot; tab or by emailing <a href="mailto:support@biztrix.in" className="text-primary font-mono hover:underline">support@biztrix.in</a>.</li>
          <li><strong>Access Until Cycle End:</strong> Upon cancellation, your workspace retains active access to paid modular suites through the end of the current prepaid billing period. Your subscription will not automatically renew for subsequent billing cycles.</li>
          <li><strong>Retention of Free Features:</strong> Canceling a paid add-on suite does not delete your workspace. Your account reverts smoothly to the free Core OS, allowing ongoing access to POS billing and existing customer ledgers.</li>
        </ul>
      </section>

      {/* 4. Duplicate Charges */}
      <section id="duplicate-charges" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          4. Duplicate &amp; Erroneous Technical Transactions
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          If you believe you were charged multiple times for the same subscription or modular add-on due to a technical glitch, network timeout, or payment gateway double-debit:
        </p>
        <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
          <li>Contact our billing desk immediately at <a href="mailto:support@biztrix.in" className="text-primary font-mono hover:underline">support@biztrix.in</a> with your registered email, Workspace ID, and the Razorpay Payment ID(s).</li>
          <li>Once confirmed with Razorpay that a duplicate debit occurred for a single subscription period, the duplicate payment will be refunded in full to the original payment source within <strong>[Standard Internal Review Window, e.g., 7-10 Business Days]</strong>.</li>
        </ul>
      </section>

      {/* 5. Failed Bank Debits */}
      <section id="failed-transactions" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          5. Failed Transactions &amp; Interrupted Payments
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          If funds are debited from your bank account or UPI application but the transaction fails to complete or the workspace is not upgraded:
        </p>
        <p className="text-xs text-slate-600 leading-relaxed">
          Such transactions are reconciled automatically between your bank and Razorpay. In most instances, the banking switch automatically reverses the charge back to your original source account within <strong>[Standard Banking Reversal Window, typically 5-7 business days]</strong>. If the funds do not reflect within that window, provide your transaction reference to <a href="mailto:support@biztrix.in" className="text-primary font-mono hover:underline">support@biztrix.in</a> for escalation with the payment aggregator.
        </p>
      </section>

      {/* 6. Unauthorized Charges */}
      <section id="unauthorized-transactions" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          6. Unauthorized Payment Inquiries
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          If you identify a charge on your statement referencing Skill Matrix or Biztrix that was not authorized by you or any authorized member of your workspace:
        </p>
        <p className="text-xs text-slate-600 leading-relaxed">
          Please notify us promptly upon discovery at <a href="mailto:support@biztrix.in" className="text-primary font-mono hover:underline">support@biztrix.in</a>. We will freeze the affected workspace, verify authentication logs, and assist your card-issuing bank in tracing the transaction.
        </p>
      </section>

      {/* 7. Dispute Process */}
      <section id="dispute-process" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          7. Claims &amp; Resolution Procedure
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          To initiate a billing review, submit an email to <a href="mailto:support@biztrix.in" className="text-primary font-mono hover:underline">support@biztrix.in</a> with:
        </p>
        <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-600 leading-relaxed">
          <li>Your registered business account email and Workspace ID.</li>
          <li>Date, amount, and Razorpay Order/Payment ID.</li>
          <li>A clear explanation of the duplicate charge or technical failure.</li>
          <li>Bank proof or transaction screenshot showing the debit.</li>
        </ol>
        <p className="text-xs text-slate-500 pt-1">
          Our billing team aims to acknowledge your inquiry within 24 to 48 hours and provide a resolution within <strong>[Standard Internal Review Window, e.g., 7-10 Business Days]</strong>.
        </p>
      </section>

      {/* 8. Contact Support */}
      <section id="contact-support" className="space-y-4">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          8. Billing Support Contact
        </h2>
        <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 text-xs text-slate-800 space-y-1 font-mono">
          <p><strong>Entity:</strong> Skill Matrix (Sole Proprietor)</p>
          <p><strong>Support &amp; Billing Email:</strong> support@biztrix.in</p>
          <p><strong>Business Address:</strong> Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code]</p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
