"use client";

import React, { useState, useEffect } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  HelpCircle,
  Lock,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAuth } from "@/firebase";
import {
  DATA_RIGHTS_TYPES,
  DATA_RIGHTS_TYPE_LABELS,
  DATA_RIGHTS_STATUSES,
  DataRightsType,
  DataRightsStatus,
  STATUTORY_RETENTION_RULES,
} from "@/lib/compliance-constants";
import {
  submitDataRightsRequestAction,
  getUserDataRightsRequestsAction,
  generateUserDataExportAction,
  DataRightsRecord,
} from "@/app/actions/compliance-actions";
import { format, parseISO } from "date-fns";
import Link from "next/link";

export function DataRightsPortal() {
  const auth = useAuth();
  const user = auth?.currentUser;

  const [activeTab, setActiveTab] = useState<
    "overview" | "export" | "correction" | "erasure" | "withdrawal" | "my_requests"
  >("overview");
  const [requests, setRequests] = useState<DataRightsRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Export State
  const [exporting, setExporting] = useState(false);
  const [downloadPayload, setDownloadPayload] = useState<any | null>(null);

  // Correction Form State
  const [corrDisplayName, setCorrDisplayName] = useState("");
  const [corrPhone, setCorrPhone] = useState("");
  const [corrReason, setCorrReason] = useState("");
  const [submittingCorr, setSubmittingCorr] = useState(false);

  // Erasure Form State
  const [erasureReason, setErasureReason] = useState("");
  const [erasureConfirmAck, setErasureConfirmAck] = useState(false);
  const [submittingErasure, setSubmittingErasure] = useState(false);

  // Withdrawal State
  const [withdrawingConsent, setWithdrawingConsent] = useState(false);

  // Selected Request Dialog
  const [selectedRequest, setSelectedRequest] = useState<DataRightsRecord | null>(null);

  useEffect(() => {
    async function loadRequests() {
      if (!user) return;
      setLoading(true);
      try {
        const idToken = await user.getIdToken();
        const res = await getUserDataRightsRequestsAction({ idToken });
        if (res.success && res.requests) {
          setRequests(res.requests);
        }
      } catch (err) {
        console.warn("Could not load data rights requests:", err);
      } finally {
        setLoading(false);
      }
    }
    loadRequests();
  }, [user]);

  // Handle Export Generation (Voluntary Data Access Feature under Section 11)
  const handleGenerateExport = async () => {
    if (!user) {
      setErrorMsg("Please sign in to generate your data access archive.");
      return;
    }
    setExporting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const idToken = await user.getIdToken();
      const res = await generateUserDataExportAction({ idToken });
      if (res.success && res.exportData) {
        setDownloadPayload(res.exportData);
        setSuccessMsg(
          "Personal data access archive generated in-memory. Click 'Download Scoped JSON' to save locally."
        );
      } else {
        setErrorMsg(res.error || "Failed to generate personal data access archive.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to generate data access archive.");
    } finally {
      setExporting(false);
    }
  };

  const downloadJsonFile = () => {
    if (!downloadPayload) return;
    const blob = new Blob([JSON.stringify(downloadPayload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `biztrix-data-access-${user?.uid || "archive"}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Handle Correction Submission
  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmittingCorr(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const corrections: Record<string, string> = {};
      if (corrDisplayName.trim()) corrections.displayName = corrDisplayName.trim();
      if (corrPhone.trim()) corrections.phone = corrPhone.trim();

      if (Object.keys(corrections).length === 0) {
        setErrorMsg("Please provide at least one field value to correct.");
        setSubmittingCorr(false);
        return;
      }

      const idToken = await user.getIdToken();
      const res = await submitDataRightsRequestAction({
        idToken,
        requestType: DATA_RIGHTS_TYPES.DATA_CORRECTION,
        description: corrReason.trim() || "Customer submitted personal data correction request.",
        requestedCorrections: corrections,
      });

      if (res.success) {
        setSuccessMsg(`Correction request ${res.ticketNumber} lodged successfully for review.`);
        setCorrDisplayName("");
        setCorrPhone("");
        setCorrReason("");
        setActiveTab("my_requests");
        const refreshed = await getUserDataRightsRequestsAction({ idToken });
        if (refreshed.success && refreshed.requests) setRequests(refreshed.requests);
      } else {
        setErrorMsg(res.error || "Failed to lodge correction request.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to lodge correction request.");
    } finally {
      setSubmittingCorr(false);
    }
  };

  // Handle Erasure Submission
  const handleSubmitErasure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!erasureConfirmAck) {
      setErrorMsg("Please acknowledge the statutory tax invoice and ICT log retention disclosure.");
      return;
    }

    setSubmittingErasure(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const idToken = await user.getIdToken();
      const res = await submitDataRightsRequestAction({
        idToken,
        requestType: DATA_RIGHTS_TYPES.DATA_ERASURE,
        description: erasureReason.trim() || "User requested account deactivation and personal data erasure.",
        erasureScope: { target: "account", reason: erasureReason.trim() },
      });

      if (res.success) {
        setSuccessMsg(
          `Erasure request ${res.ticketNumber} registered under review. Note statutory retention for GST platform fee invoices.`
        );
        setErasureReason("");
        setErasureConfirmAck(false);
        setActiveTab("my_requests");
        const refreshed = await getUserDataRightsRequestsAction({ idToken });
        if (refreshed.success && refreshed.requests) setRequests(refreshed.requests);
      } else {
        setErrorMsg(res.error || "Failed to submit erasure request.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to submit erasure request.");
    } finally {
      setSubmittingErasure(false);
    }
  };

  // Handle Instant Consent Withdrawal (Calls trusted server action, no lockout)
  const handleWithdrawConsent = async () => {
    if (!user) return;
    setWithdrawingConsent(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const idToken = await user.getIdToken();
      const res = await submitDataRightsRequestAction({
        idToken,
        requestType: DATA_RIGHTS_TYPES.CONSENT_WITHDRAWAL,
        description: "User withdrew promotional WhatsApp marketing consent via Data Rights Portal.",
      });

      if (res.success) {
        setSuccessMsg(
          "WhatsApp marketing consent has been immediately revoked via trusted audit action. Your core SaaS account and workspaces remain fully active."
        );
        const refreshed = await getUserDataRightsRequestsAction({ idToken });
        if (refreshed.success && refreshed.requests) setRequests(refreshed.requests);
      } else {
        setErrorMsg(res.error || "Failed to withdraw consent.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to withdraw consent.");
    } finally {
      setWithdrawingConsent(false);
    }
  };

  const getStatusBadge = (status: DataRightsStatus) => {
    switch (status) {
      case "submitted":
        return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">Submitted</Badge>;
      case "under_review":
        return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">Under Review</Badge>;
      case "approved":
        return <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">Approved</Badge>;
      case "completed":
        return <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-300">Completed</Badge>;
      case "rejected":
        return <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">Rejected</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6 text-left my-8">
      {/* Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-semibold mb-2">
              <Scale className="h-3.5 w-3.5" />
              DPDP Act, 2023 · Sections 11 &amp; 12 Readiness (Phased Commencement: 13 May 2027)
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Data Rights &amp; Privacy Desk</h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
              Exercise your rights under Indian data protection norms: access information about personal data, request profile corrections, revoke marketing consent, or submit controlled erasure notices.
            </p>
          </div>
          {!user && (
            <Button asChild variant="secondary" size="sm" className="bg-white text-slate-900 hover:bg-slate-100">
              <Link href="/login">Sign In to Exercise Rights</Link>
            </Button>
          )}
        </div>

        {/* Tab Buttons */}
        <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4 mt-6 text-xs">
          <button
            onClick={() => setActiveTab("overview")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "overview" ? "bg-white/10 text-white font-semibold" : "text-slate-400 hover:text-white"
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab("export")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "export" ? "bg-white/10 text-white font-semibold" : "text-slate-400 hover:text-white"
            }`}
          >
            Access Information &amp; Export
          </button>
          <button
            onClick={() => setActiveTab("correction")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "correction" ? "bg-white/10 text-white font-semibold" : "text-slate-400 hover:text-white"
            }`}
          >
            Data Correction
          </button>
          <button
            onClick={() => setActiveTab("withdrawal")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "withdrawal" ? "bg-white/10 text-white font-semibold" : "text-slate-400 hover:text-white"
            }`}
          >
            Marketing Consent Withdrawal
          </button>
          <button
            onClick={() => setActiveTab("erasure")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "erasure" ? "bg-white/10 text-white font-semibold" : "text-slate-400 hover:text-white"
            }`}
          >
            Erasure &amp; Closure
          </button>
          <button
            onClick={() => setActiveTab("my_requests")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "my_requests" ? "bg-white/10 text-white font-semibold" : "text-slate-400 hover:text-white"
            }`}
          >
            My Requests ({requests.length})
          </button>
        </div>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="rounded-2xl border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Right to Access Information About Personal Data
                </h3>
                <p className="text-xs text-slate-500">DPDP Act Section 11 &amp; Meta Developer Terms</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Obtain confirmation and a summary of your personal data processed by Biztrix. As a voluntary data-access response feature, Biztrix provides an on-demand, machine-readable scoped JSON copy. This voluntary response tool does not constitute a generalized statutory data portability entitlement.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab("export")}
              className="w-full text-xs"
            >
              Access Information &amp; Export JSON
            </Button>
          </Card>

          <Card className="rounded-2xl border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <RefreshCw className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Right to Correction &amp; Rectification</h3>
                <p className="text-xs text-slate-500">DPDP Act Section 12</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Submit verified rectification requests to update your registered display name, contact phone number, or business details in our authoritative records.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab("correction")}
              className="w-full text-xs"
            >
              Request Data Correction
            </Button>
          </Card>

          <Card className="rounded-2xl border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Marketing Consent Withdrawal</h3>
                <p className="text-xs text-slate-500">DPDP Act Section 6(4) · Frictionless Opt-Out</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Instantly revoke promotional WhatsApp messaging permission via the authoritative server-side consent action without forfeiting account login credentials or active subscription features.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab("withdrawal")}
              className="w-full text-xs text-emerald-700 hover:text-emerald-800"
            >
              Withdraw Promotional Consent
            </Button>
          </Card>

          <Card className="rounded-2xl border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Right to Erasure &amp; Account Closure</h3>
                <p className="text-xs text-slate-500">Controlled Deletion &amp; CGST Act s.36 Exception</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Request workspace account closure and marketing profile deletion. Operational data is purged while subscription tax invoice ledgers are retained pursuant to Indian accounting statutes.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab("erasure")}
              className="w-full text-xs text-rose-700 hover:text-rose-800"
            >
              Request Account Closure / Erasure
            </Button>
          </Card>
        </div>
      )}

      {/* TAB 2: DATA ACCESS & EXPORT (VOLUNTARY ACCESS FEATURE) */}
      {activeTab === "export" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-900">
              Right to Access Information About Personal Data (DPDP Act Section 11)
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Generates an in-memory, scoped JSON archive containing your registered profile, legal agreement timestamps, and consent history.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 space-y-2">
              <div className="font-bold flex items-center gap-2">
                <Lock className="h-4 w-4 text-blue-700 shrink-0" />
                Privacy &amp; Security Boundary Guarantee
              </div>
              <p className="text-[11px] leading-relaxed">
                This scoped archive is generated strictly in-memory by our trusted server runtime for the authenticated caller. Passwords, password hashes, webhook secrets, payment provider API keys, and internal officer notes are strictly scrubbed. To safeguard privacy, the full export is never stored permanently in Firestore documents or public storage URLs.
              </p>
              <p className="text-[11px] font-semibold text-blue-950">
                Statutory Note: This voluntary scoped export is provided under Section 11 (Right to access information about personal data) and Meta developer terms, and does not constitute a generalized statutory data portability entitlement.
              </p>
            </div>

            {!user ? (
              <p className="text-xs text-slate-500">Sign in to generate your personal data access archive.</p>
            ) : (
              <div className="space-y-4 pt-2">
                <div className="flex flex-wrap gap-3">
                  <Button
                    onClick={handleGenerateExport}
                    disabled={exporting}
                    className="text-xs gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${exporting ? "animate-spin" : ""}`} />
                    {exporting ? "Generating Scoped Archive..." : "Generate Personal Data Access Archive"}
                  </Button>
                  {downloadPayload && (
                    <Button
                      onClick={downloadJsonFile}
                      variant="outline"
                      className="text-xs gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Scoped JSON ({JSON.stringify(downloadPayload).length} bytes)
                    </Button>
                  )}
                </div>

                {downloadPayload && (
                  <div className="mt-4 p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                    <span className="text-xs font-bold text-slate-800 block">Archive Preview:</span>
                    <pre className="text-[11px] font-mono text-slate-700 bg-white p-3 rounded-lg border border-slate-200 overflow-x-auto max-h-60">
                      {JSON.stringify(downloadPayload, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: DATA CORRECTION */}
      {activeTab === "correction" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-900">Request Data Correction</CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Submit rectifications to your personal profile under Section 12 of the DPDP Act, 2023.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            {!user ? (
              <p className="text-xs text-slate-500">Sign in to submit a data correction request.</p>
            ) : (
              <form onSubmit={handleSubmitCorrection} className="space-y-4 max-w-xl">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Corrected Display / Contact Name
                  </label>
                  <Input
                    placeholder="Enter your corrected full name"
                    value={corrDisplayName}
                    onChange={(e) => setCorrDisplayName(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Corrected Contact Phone Number
                  </label>
                  <Input
                    placeholder="Enter 10-digit mobile number"
                    value={corrPhone}
                    onChange={(e) => setCorrPhone(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reason for Correction &amp; Context <span className="text-rose-500">*</span>
                  </label>
                  <Textarea
                    placeholder="Explain why the current record is inaccurate (min 10 characters)"
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    rows={4}
                    required
                    className="text-xs"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submittingCorr || (!corrDisplayName && !corrPhone)}
                  className="text-xs bg-slate-900 text-white"
                >
                  {submittingCorr ? "Submitting Request..." : "Submit Correction Request"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: MARKETING CONSENT WITHDRAWAL */}
      {activeTab === "withdrawal" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-900">
              Revoke Promotional WhatsApp Messaging Consent
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Withdraw marketing consent easily and frictionlessly without affecting your subscription or platform access.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 space-y-2">
              <div className="font-bold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                Anti-Misleading Guarantee: No Account Lock-Out
              </div>
              <p className="text-[11px] leading-relaxed">
                Withdrawing marketing promotional consent only stops promotional broadcasts and marketing templates. It routes through our authoritative server-side consent action (`recordWhatsAppConsentEventAction`), updating your consent audit ledger. You will continue to receive critical operational messages (such as tax invoices, POS receipts, OTP verification codes, and security updates) and retain full access to your Biztrix business workspace.
              </p>
            </div>

            {!user ? (
              <p className="text-xs text-slate-500">Sign in to manage your consent preferences.</p>
            ) : (
              <div className="pt-2">
                <Button
                  onClick={handleWithdrawConsent}
                  disabled={withdrawingConsent}
                  variant="outline"
                  className="text-xs gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50"
                >
                  <UserX className="h-3.5 w-3.5" />
                  {withdrawingConsent ? "Revoking Consent..." : "Revoke WhatsApp Marketing Consent Now"}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 5: ERASURE & CLOSURE */}
      {activeTab === "erasure" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-900">
              Account Closure &amp; Data Erasure Request
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Formal deactivation and controlled erasure under Section 12 of the DPDP Act, 2023 and Meta developer policies.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            {/* Statutory Exception Banner */}
            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-950 space-y-2">
              <div className="font-bold flex items-center gap-2">
                <Scale className="h-4 w-4 text-amber-800 shrink-0" />
                Statutory Retention Scope &amp; Exceptions under Indian Law
              </div>
              <p className="text-[11px] leading-relaxed">
                <strong>1. Goods and Services Tax (GST) Accounting Records:</strong> Pursuant to <strong>Section 36 of the Central Goods and Services Tax Act, 2017</strong>, platform fee subscription tax invoices, credit notes, and payment vouchers paid to Skill Matrix are retained for <strong>72 months from the due date of furnishing the annual return (Section 44) for the relevant financial year</strong>. Where records are subject to an appeal, revision, or other proceedings under Chapter XVIII or an investigation for an offence under Chapter XIX, retention continues until 1 year after final disposal of such proceedings or investigation, or 72 months from the annual return due date, whichever is later. General CRM customer leads and marketing prospect lists are permanently deleted upon workspace closure.
              </p>
              <p className="text-[11px] leading-relaxed">
                <strong>2. Cybersecurity Log Preservation:</strong> Pursuant to <strong>CERT-In Direction No. 20(3)/2022-CERT-In</strong> under Section 70B of the IT Act, ICT system logs, server authentication records, and network logs must be maintained securely <strong>within Indian jurisdiction for a rolling period of 180 days</strong>. This ICT log retention does not mandate preserving ordinary customer profile records.
              </p>
              <p className="text-[11px] font-semibold text-amber-900">
                Marketing preferences, profile contact lists, and active storefront sessions will be permanently purged upon completion.
              </p>
            </div>

            {!user ? (
              <p className="text-xs text-slate-500">Sign in to request account erasure.</p>
            ) : (
              <form onSubmit={handleSubmitErasure} className="space-y-4 max-w-xl pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reason for Deletion / Feedback (Optional)
                  </label>
                  <Textarea
                    placeholder="Provide context for account closure or specific deletion scope"
                    value={erasureReason}
                    onChange={(e) => setErasureReason(e.target.value)}
                    rows={3}
                    className="text-xs"
                  />
                </div>

                <div className="flex items-start gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="ackRetention"
                    checked={erasureConfirmAck}
                    onChange={(e) => setErasureConfirmAck(e.target.checked)}
                    className="mt-1 rounded border-slate-300 text-slate-900"
                  />
                  <label htmlFor="ackRetention" className="text-[11px] text-slate-600 leading-snug cursor-pointer">
                    I understand that operational marketing data will be purged, but accounting tax invoices and ICT security logs are retained strictly pursuant to Section 36 of the CGST Act, 2017 (calculated from annual return due date + proceedings extension) and CERT-In directions.
                  </label>
                </div>

                <Button
                  type="submit"
                  size="sm"
                  disabled={submittingErasure || !erasureConfirmAck}
                  className="text-xs bg-rose-600 text-white hover:bg-rose-700"
                >
                  {submittingErasure ? "Lodging Erasure Request..." : "Submit Controlled Erasure Request"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 6: MY REQUESTS */}
      {activeTab === "my_requests" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-900">Your Data Rights Requests</CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Audit log of data access, correction, erasure, and consent withdrawal requests.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            {!user ? (
              <p className="text-xs text-slate-500">Sign in to view your requests.</p>
            ) : loading ? (
              <p className="text-xs text-slate-400 py-6 text-center font-mono">Loading requests...</p>
            ) : requests.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <FileText className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-600">No data rights requests lodged.</p>
                <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                  You have not submitted any personal data access, correction, or erasure requests.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="pb-2.5">Ticket #</th>
                      <th className="pb-2.5">Type</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5">Date</th>
                      <th className="pb-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {requests.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-3 font-bold text-indigo-700">{r.ticketNumber}</td>
                        <td className="py-3 font-sans text-slate-800">
                          {DATA_RIGHTS_TYPE_LABELS[r.requestType] || r.requestType}
                        </td>
                        <td className="py-3 font-sans">{getStatusBadge(r.status)}</td>
                        <td className="py-3 text-slate-500 tabular-nums">
                          {format(parseISO(r.createdAt), "dd MMM yyyy")}
                        </td>
                        <td className="py-3 text-right font-sans">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedRequest(r)}
                            className="h-7 text-xs text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50"
                          >
                            View
                          </Button>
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

      {/* DETAIL DIALOG */}
      {selectedRequest && (
        <Dialog open={!!selectedRequest} onOpenChange={(open) => !open && setSelectedRequest(null)}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <div className="flex items-center justify-between gap-3">
                <DialogTitle className="text-base font-bold font-mono text-slate-900">
                  {selectedRequest.ticketNumber}
                </DialogTitle>
                {getStatusBadge(selectedRequest.status)}
              </div>
              <DialogDescription className="text-xs text-slate-500">
                {DATA_RIGHTS_TYPE_LABELS[selectedRequest.requestType] || selectedRequest.requestType}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 text-xs py-2">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <span className="font-semibold text-slate-800 block">Description:</span>
                <p className="text-slate-600">{selectedRequest.description}</p>
                <div className="text-[11px] text-slate-400 font-mono pt-1 border-t border-slate-200">
                  Lodged: {format(parseISO(selectedRequest.createdAt), "PPpp")}
                </div>
              </div>

              {selectedRequest.requestedCorrections && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
                  <span className="font-semibold block">Requested Profile Corrections:</span>
                  <pre className="text-[11px] font-mono bg-white p-2 rounded border border-amber-200">
                    {JSON.stringify(selectedRequest.requestedCorrections, null, 2)}
                  </pre>
                </div>
              )}

              {selectedRequest.retentionNotice && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 space-y-1">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5" /> Statutory Retention Exception Notice
                  </span>
                  <p className="text-[11px] leading-relaxed">{selectedRequest.retentionNotice}</p>
                </div>
              )}

              {selectedRequest.userFacingResponse && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                  <span className="font-semibold">Compliance Review Disposition:</span>
                  <p className="text-xs leading-relaxed">{selectedRequest.userFacingResponse}</p>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedRequest(null)}
                className="text-xs"
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
