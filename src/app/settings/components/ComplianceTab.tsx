"use client";

import { useEffect, useState } from "react";
import {
  ShieldCheck,
  Scale,
  FileText,
  ExternalLink,
  History,
  CheckCircle2,
  Clock,
  Building2,
  AlertCircle,
  HelpCircle,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { COMPLIANCE_CONSTANTS } from "@/lib/compliance-constants";
import { getConsentAuditHistoryAction } from "@/app/actions/consent-actions";
import { useAuth } from "@/firebase";
import Link from "next/link";
import { format, parseISO } from "date-fns";

interface ComplianceTabProps {
  userProfile: any;
  business: any;
  isAdmin: boolean;
}

export function ComplianceTab({ userProfile, business, isAdmin }: ComplianceTabProps) {
  const auth = useAuth();
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    async function loadAuditHistory() {
      if (!isAdmin || !business?.id || !auth?.currentUser) return;
      setLoadingLogs(true);
      try {
        const idToken = await auth.currentUser.getIdToken();
        const res = await getConsentAuditHistoryAction({
          idToken,
          businessId: business.id,
          limit: 20,
        });
        if (res.success && res.records) {
          setAuditLogs(res.records);
        }
      } catch (err) {
        console.warn("Could not load consent audit history:", err);
      } finally {
        setLoadingLogs(false);
      }
    }

    loadAuditHistory();
  }, [isAdmin, business?.id, auth?.currentUser]);

  const termsAcceptedAt = userProfile?.termsAcceptedAt || userProfile?.createdAt;
  const termsVersion = userProfile?.termsVersion || COMPLIANCE_CONSTANTS.TERMS_VERSION;
  const privacyVersion = userProfile?.privacyPolicyVersion || COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION;

  return (
    <div className="space-y-6 text-left">
      {/* Platform Terms & Privacy Notice Status Card */}
      <Card className="rounded-2xl border-slate-200 bg-white">
        <CardHeader className="p-6 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-slate-900 flex items-center justify-center text-white shrink-0">
                <Scale className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Legal &amp; Privacy Governance
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 mt-0.5">
                  Platform Terms of Service, Privacy Notice, and statutory DPDP Act compliance status.
                </CardDescription>
              </div>
            </div>
            <Badge variant="outline" className="h-7 px-3 bg-emerald-50 text-emerald-800 border-emerald-200 text-xs font-semibold gap-1.5 self-start sm:self-auto">
              <CheckCircle2 className="h-3.5 w-3.5" /> Active Agreement
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Terms of Service Box */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-slate-700" />
                  <span className="text-sm font-bold text-slate-900">Terms &amp; Conditions</span>
                </div>
                <Badge variant="secondary" className="font-mono text-[11px] bg-white border border-slate-200 text-slate-700">
                  v{termsVersion}
                </Badge>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Legally binding Master B2B SaaS Agreement governing workspace access, billing, and platform availability.
              </p>
              <div className="text-[11px] text-slate-500 space-y-1 font-mono pt-1 border-t border-slate-200">
                <p>Status: <span className="font-semibold text-emerald-700">Accepted</span></p>
                {termsAcceptedAt && (
                  <p>
                    Recorded: {format(parseISO(typeof termsAcceptedAt === 'string' ? termsAcceptedAt : new Date().toISOString()), "PPpp")}
                  </p>
                )}
                {userProfile?.termsAcceptedSource && (
                  <p>Source: <span className="capitalize">{userProfile.termsAcceptedSource.replace('_', ' ')}</span></p>
                )}
              </div>
              <Button asChild variant="outline" size="sm" className="w-full h-8 text-xs rounded-lg mt-2 bg-white">
                <Link href="/terms" target="_blank" rel="noopener noreferrer">
                  Review Published Terms <ExternalLink className="ml-1.5 h-3 w-3" />
                </Link>
              </Button>
            </div>

            {/* Privacy Notice Box */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-slate-700" />
                  <span className="text-sm font-bold text-slate-900">Privacy Policy Notice</span>
                </div>
                <Badge variant="secondary" className="font-mono text-[11px] bg-white border border-slate-200 text-slate-700">
                  v{privacyVersion}
                </Badge>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Discloses data collection, storage boundaries, multi-tenant isolation, and third-party sub-processors.
              </p>
              <div className="text-[11px] text-slate-500 space-y-1 font-mono pt-1 border-t border-slate-200">
                <p>Status: <span className="font-semibold text-emerald-700">Acknowledged</span></p>
                <p>Legal Roles: <span className="font-semibold text-slate-800">Merchant (Fiduciary) · Skill Matrix (Processor)</span></p>
                <p>Enforceability: Forward-Looking DPDP 2023 Readiness</p>
              </div>
              <Button asChild variant="outline" size="sm" className="w-full h-8 text-xs rounded-lg mt-2 bg-white">
                <Link href="/privacy" target="_blank" rel="noopener noreferrer">
                  Review Published Privacy Policy <ExternalLink className="ml-1.5 h-3 w-3" />
                </Link>
              </Button>
            </div>
          </div>

          {/* Published Legal Documentation Directory */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Published Statutory Policies &amp; Agreements
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {[
                { title: "Data Processing (DPA)", href: "/dpa" },
                { title: "Refund Policy", href: "/refund" },
                { title: "Grievance Redressal", href: "/grievance" },
                { title: "Cookie Policy", href: "/cookies" },
                { title: "Data Deletion", href: "/data-deletion" },
              ].map((doc) => (
                <Link
                  key={doc.href}
                  href={doc.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition-colors flex flex-col justify-between group"
                >
                  <span className="text-xs font-semibold text-slate-900 group-hover:text-primary transition-colors">
                    {doc.title}
                  </span>
                  <span className="text-[10px] text-slate-400 flex items-center gap-1 mt-2">
                    Open document <ExternalLink className="h-2.5 w-2.5" />
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {/* Statutory Lawful Basis Notice (Anti-Misleading Withdrawal Clarification) */}
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 space-y-1.5">
            <div className="flex items-center gap-2 font-bold">
              <Building2 className="h-4 w-4 text-blue-700 shrink-0" />
              Statutory Lawful Basis for Core SaaS Processing
            </div>
            <p className="text-[11px] text-blue-800 leading-relaxed">
              Processing of merchant identity, billing records, and tax invoices is executed under contractual performance and statutory tax obligations (Section 36 of the CGST Act, 2017). Core operational data is not subject to arbitrary revocation while an active workspace subscription exists. For account cancellation or formal business data deletion upon workspace closure, follow the instructions in the{" "}
              <Link href="/data-deletion" target="_blank" className="underline font-semibold hover:text-blue-950">
                Data Deletion Policy
              </Link>
              .
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Tenant Consent Audit Trail (Admin Only) */}
      {isAdmin && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                  <History className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-bold text-slate-900">
                    Consent Audit Trail
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500">
                    Append-only ledger of customer WhatsApp marketing opt-ins, opt-outs, and webhook events.
                  </CardDescription>
                </div>
              </div>
              <Badge variant="outline" className="font-mono text-xs text-slate-600 bg-slate-50">
                {auditLogs.length} events logged
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-6">
            {loadingLogs ? (
              <p className="text-xs text-slate-400 py-4 text-center font-mono">Loading audit events...</p>
            ) : auditLogs.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <Clock className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-600">No consent events recorded yet in this workspace.</p>
                <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                  Consent events will appear automatically when customers opt in via POS, CRM, or submit inbound STOP keywords on WhatsApp.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="pb-2.5">Timestamp</th>
                      <th className="pb-2.5">Phone / Target</th>
                      <th className="pb-2.5">Purpose</th>
                      <th className="pb-2.5">Action</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 text-slate-500 tabular-nums">
                          {log.createdAt ? format(parseISO(log.createdAt), "dd MMM yyyy, HH:mm") : "N/A"}
                        </td>
                        <td className="py-2.5 font-bold text-slate-900">
                          {log.phone || log.targetId}
                        </td>
                        <td className="py-2.5 text-slate-600 font-sans">
                          {log.purpose === COMPLIANCE_CONSTANTS.PURPOSES.WHATSAPP_MARKETING
                            ? "WhatsApp Marketing"
                            : log.purpose}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              log.actionType === "granted"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {log.actionType}
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-600 capitalize">
                          {log.status?.replace("_", " ")}
                        </td>
                        <td className="py-2.5 text-slate-400 text-[11px] font-sans">
                          {log.source}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
