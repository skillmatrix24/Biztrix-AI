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
  Inbox,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  UserCheck,
  UserX,
  FileCode,
  AlertTriangle,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  COMPLIANCE_CONSTANTS,
  GRIEVANCE_CATEGORY_LABELS,
  GRIEVANCE_STATUSES,
  GrievanceStatus,
  DATA_RIGHTS_TYPE_LABELS,
  DATA_RIGHTS_STATUSES,
  DataRightsStatus,
  STATUTORY_RETENTION_RULES,
  IntermediaryApplicability,
} from "@/lib/compliance-constants";
import { getConsentAuditHistoryAction } from "@/app/actions/consent-actions";
import {
  adminGetComplianceDashboardDataAction,
  adminUpdateGrievanceAction,
  adminAcknowledgeGrievanceAction,
  adminProcessDataRightsAction,
  addGrievanceClarificationAction,
  GrievanceRecord,
  DataRightsRecord,
  ComplianceAuditLog,
} from "@/app/actions/compliance-actions";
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
  const [activeSection, setActiveSection] = useState<
    "governance" | "grievances" | "data_rights" | "consent_trail" | "audit_log"
  >("governance");

  // Consent Audit Trail State
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loadingConsentLogs, setLoadingConsentLogs] = useState(false);

  // Compliance Dashboard Data
  const [grievances, setGrievances] = useState<GrievanceRecord[]>([]);
  const [dataRightsRequests, setDataRightsRequests] = useState<DataRightsRecord[]>([]);
  const [complianceAudits, setComplianceAudits] = useState<ComplianceAuditLog[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardRole, setDashboardRole] = useState<string>("none");

  // Dialog States
  const [selectedGrievance, setSelectedGrievance] = useState<GrievanceRecord | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<DataRightsRecord | null>(null);

  // Reviewer Form States
  const [reviewStatus, setReviewStatus] = useState<GrievanceStatus>(GRIEVANCE_STATUSES.IN_REVIEW);
  const [assignedOfficer, setAssignedOfficer] = useState("");
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [newInternalNote, setNewInternalNote] = useState("");
  const [officerClarification, setOfficerClarification] = useState("");
  const [savingGrievance, setSavingGrievance] = useState(false);
  const [acknowledgingGrievance, setAcknowledgingGrievance] = useState(false);
  const [reviewApplicability, setReviewApplicability] = useState<IntermediaryApplicability>("pending_legal_review");

  // Data Rights Decision State
  const [drrDecision, setDrrDecision] = useState<"approve" | "reject" | "under_review">("approve");
  const [drrResolutionNotes, setDrrResolutionNotes] = useState("");
  const [drrInternalNote, setDrrInternalNote] = useState("");
  const [drrApplyCorrection, setDrrApplyCorrection] = useState(true);
  const [savingDrr, setSavingDrr] = useState(false);

  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Load Consent Audit History
  useEffect(() => {
    async function loadAuditHistory() {
      if (!isAdmin || !business?.id || !auth?.currentUser) return;
      setLoadingConsentLogs(true);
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
        setLoadingConsentLogs(false);
      }
    }
    loadAuditHistory();
  }, [isAdmin, business?.id, auth?.currentUser]);

  // Load Grievance & Data Rights Reviewer Data
  const loadComplianceData = async () => {
    if (!isAdmin || !auth?.currentUser) return;
    setLoadingDashboard(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await adminGetComplianceDashboardDataAction({
        idToken,
        businessId: business?.id,
      });
      if (res.success) {
        if (res.grievances) setGrievances(res.grievances);
        if (res.dataRightsRequests) setDataRightsRequests(res.dataRightsRequests);
        if (res.auditLogs) setComplianceAudits(res.auditLogs);
        if (res.role) setDashboardRole(res.role);
      }
    } catch (err) {
      console.warn("Could not load compliance dashboard data:", err);
    } finally {
      setLoadingDashboard(false);
    }
  };

  useEffect(() => {
    loadComplianceData();
  }, [isAdmin, business?.id, auth?.currentUser]);

  // Handle Explicit Grievance Acknowledgment Action
  const handleAcknowledgeGrievance = async () => {
    if (!auth?.currentUser || !selectedGrievance) return;
    setAcknowledgingGrievance(true);
    setStatusMessage(null);

    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await adminAcknowledgeGrievanceAction({
        idToken,
        grievanceId: selectedGrievance.id,
        officerNote: "Official acknowledgement recorded by designated compliance desk.",
      });

      if (res.success) {
        setStatusMessage({ type: "success", text: res.message || "Grievance ticket acknowledged." });
        setSelectedGrievance({
          ...selectedGrievance,
          isAcknowledged: true,
          acknowledgedAt: res.acknowledgedAt,
          status: GRIEVANCE_STATUSES.ACKNOWLEDGED,
        });
        await loadComplianceData();
      } else {
        setStatusMessage({ type: "error", text: res.error || "Failed to acknowledge ticket." });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Acknowledgement failed." });
    } finally {
      setAcknowledgingGrievance(false);
    }
  };

  // Handle Grievance Review Submit
  const handleUpdateGrievance = async () => {
    if (!auth?.currentUser || !selectedGrievance) return;
    setSavingGrievance(true);
    setStatusMessage(null);

    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await adminUpdateGrievanceAction({
        idToken,
        grievanceId: selectedGrievance.id,
        status: reviewStatus,
        assignedOfficer: assignedOfficer || undefined,
        resolutionSummary: resolutionSummary || undefined,
        newInternalNote: newInternalNote || undefined,
        intermediaryApplicability: reviewApplicability,
      });

      if (res.success) {
        setStatusMessage({ type: "success", text: res.message || "Grievance ticket updated." });
        setNewInternalNote("");
        await loadComplianceData();
        setSelectedGrievance(null);
      } else {
        setStatusMessage({ type: "error", text: res.error || "Failed to update grievance ticket." });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Update failed." });
    } finally {
      setSavingGrievance(false);
    }
  };

  // Handle Officer Clarification Send
  const handleSendOfficerClarification = async () => {
    if (!auth?.currentUser || !selectedGrievance || !officerClarification.trim()) return;
    setSavingGrievance(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await addGrievanceClarificationAction({
        idToken,
        grievanceId: selectedGrievance.id,
        message: officerClarification.trim(),
      });
      if (res.success && res.thread) {
        setSelectedGrievance({
          ...selectedGrievance,
          clarificationThread: res.thread,
        });
        setOfficerClarification("");
        await loadComplianceData();
      }
    } catch (err: any) {
      console.error("Clarification error:", err);
    } finally {
      setSavingGrievance(false);
    }
  };

  // Handle Data Rights Review Submit
  const handleProcessDataRights = async () => {
    if (!auth?.currentUser || !selectedRequest) return;
    setSavingDrr(true);
    setStatusMessage(null);

    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await adminProcessDataRightsAction({
        idToken,
        requestId: selectedRequest.id,
        decision: drrDecision,
        resolutionNotes: drrResolutionNotes || undefined,
        newInternalNote: drrInternalNote || undefined,
        applyCorrection: drrApplyCorrection,
      });

      if (res.success) {
        setStatusMessage({ type: "success", text: res.message || "Request processed successfully." });
        setDrrInternalNote("");
        setDrrResolutionNotes("");
        await loadComplianceData();
        setSelectedRequest(null);
      } else {
        setStatusMessage({ type: "error", text: res.error || "Failed to process request." });
      }
    } catch (err: any) {
      setStatusMessage({ type: "error", text: err.message || "Processing failed." });
    } finally {
      setSavingDrr(false);
    }
  };

  const termsAcceptedAt = userProfile?.termsAcceptedAt || userProfile?.createdAt;
  const termsVersion = userProfile?.termsVersion || COMPLIANCE_CONSTANTS.TERMS_VERSION;
  const privacyVersion = userProfile?.privacyPolicyVersion || COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION;

  const getGrievanceBadge = (status: GrievanceStatus) => {
    switch (status) {
      case "submitted":
        return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">Submitted</Badge>;
      case "acknowledged":
        return <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200">Acknowledged</Badge>;
      case "in_review":
        return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">In Review</Badge>;
      case "clarification_requested":
        return <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">Clarification Needed</Badge>;
      case "resolved":
        return <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">Resolved</Badge>;
      case "closed":
        return <Badge variant="secondary" className="bg-slate-100 text-slate-700">Closed</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getAckSlaBadge = (g: GrievanceRecord) => {
    if (g.isAcknowledged) {
      return (
        <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px] gap-1">
          <CheckCircle2 className="h-3 w-3" /> Acknowledged
        </Badge>
      );
    }
    if (g.slaStatus?.isAckOverdue) {
      return (
        <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 text-[10px] gap-1">
          <AlertTriangle className="h-3 w-3" /> Overdue (&gt;24h)
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px] gap-1">
        <Clock className="h-3 w-3" /> Pending ({g.slaStatus?.ackRemainingHours ?? 24}h)
      </Badge>
    );
  };

  return (
    <div className="space-y-6 text-left">
      {/* Sub-Navigation for Compliance Sections */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <Button
          variant={activeSection === "governance" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveSection("governance")}
          className="text-xs h-8 gap-1.5"
        >
          <Scale className="h-3.5 w-3.5" /> Legal &amp; Governance
        </Button>
        <Button
          variant={activeSection === "grievances" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveSection("grievances")}
          className="text-xs h-8 gap-1.5"
        >
          <Inbox className="h-3.5 w-3.5" /> Grievance Desk ({grievances.length})
        </Button>
        <Button
          variant={activeSection === "data_rights" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveSection("data_rights")}
          className="text-xs h-8 gap-1.5"
        >
          <ShieldCheck className="h-3.5 w-3.5" /> Data Rights ({dataRightsRequests.length})
        </Button>
        <Button
          variant={activeSection === "consent_trail" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveSection("consent_trail")}
          className="text-xs h-8 gap-1.5"
        >
          <History className="h-3.5 w-3.5" /> Consent Audit Trail ({auditLogs.length})
        </Button>
        {dashboardRole === "platform_owner" && (
          <Button
            variant={activeSection === "audit_log" ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveSection("audit_log")}
            className="text-xs h-8 gap-1.5"
          >
            <FileCode className="h-3.5 w-3.5" /> Compliance Audit ({complianceAudits.length})
          </Button>
        )}
      </div>

      {statusMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            statusMessage.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {statusMessage.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SECTION 1: LEGAL & GOVERNANCE OVERVIEW */}
      {/* ========================================================================= */}
      {activeSection === "governance" && (
        <div className="space-y-6">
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

              {/* Statutory Lawful Basis Notice */}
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
        </div>
      )}

      {/* ========================================================================= */}
      {/* SECTION 2: GRIEVANCE REDRESSAL DESK (ADMIN REVIEW) */}
      {/* ========================================================================= */}
      {activeSection === "grievances" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100 flex flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle className="text-base font-bold text-slate-900">
                Grievance Redressal Desk
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Manage user complaints, record actual 24-hour acknowledgements, track 7-day resolution targets for Rule 3(2) intermediary content, and record private notes.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={loadComplianceData}
              disabled={loadingDashboard}
              className="text-xs gap-1.5"
            >
              <RefreshCw className={`h-3 w-3 ${loadingDashboard ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </CardHeader>

          <CardContent className="p-6">
            {loadingDashboard ? (
              <p className="text-xs text-slate-400 py-6 text-center font-mono">Loading grievance records...</p>
            ) : grievances.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <Inbox className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-600">No grievances registered.</p>
                <p className="text-[11px] text-slate-400">All consumer and merchant tickets will appear here for review.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="pb-2.5">Ticket #</th>
                      <th className="pb-2.5">Requester</th>
                      <th className="pb-2.5">Category</th>
                      <th className="pb-2.5">Framework</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5">24h Ack SLA</th>
                      <th className="pb-2.5">Submitted</th>
                      <th className="pb-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {grievances.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50">
                        <td className="py-3 font-bold text-blue-700">{g.ticketNumber}</td>
                        <td className="py-3 text-slate-600 font-sans truncate max-w-[140px]">
                          {g.userEmail}
                        </td>
                        <td className="py-3 text-slate-700 font-sans">
                          {GRIEVANCE_CATEGORY_LABELS[g.category] || g.category}
                        </td>
                        <td className="py-3 font-sans">
                          {g.intermediaryApplicability === "applicable" || g.isIntermediary ? (
                            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[10px]">
                              IT Rule 3(2) (Statutory)
                            </Badge>
                          ) : g.intermediaryApplicability === "pending_legal_review" ? (
                            <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                              Pending Review
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="bg-slate-100 text-slate-700 text-[10px]">
                              Commercial B2B
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 font-sans">{getGrievanceBadge(g.status)}</td>
                        <td className="py-3 font-sans">{getAckSlaBadge(g)}</td>
                        <td className="py-3 text-slate-500 tabular-nums">
                          {format(parseISO(g.createdAt), "dd MMM, HH:mm")}
                        </td>
                        <td className="py-3 text-right font-sans">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedGrievance(g);
                              setReviewStatus(g.status);
                              setAssignedOfficer(g.assignedOfficer || "");
                              setResolutionSummary(g.resolutionSummary || "");
                              setReviewApplicability(g.intermediaryApplicability || (g.isIntermediary ? "applicable" : "inapplicable"));
                            }}
                            className="h-7 text-xs text-slate-800"
                          >
                            Review &amp; Resolve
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

      {/* ========================================================================= */}
      {/* SECTION 3: DATA RIGHTS REQUESTS (ADMIN REVIEW) */}
      {/* ========================================================================= */}
      {activeSection === "data_rights" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100 flex flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle className="text-base font-bold text-slate-900">
                Data Rights &amp; Privacy Requests
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Review personal data access inquiries, correction requests, controlled erasure, and consent withdrawals under DPDP Act &amp; Meta Developer policies.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={loadComplianceData}
              disabled={loadingDashboard}
              className="text-xs gap-1.5"
            >
              <RefreshCw className={`h-3 w-3 ${loadingDashboard ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </CardHeader>

          <CardContent className="p-6">
            {loadingDashboard ? (
              <p className="text-xs text-slate-400 py-6 text-center font-mono">Loading data rights requests...</p>
            ) : dataRightsRequests.length === 0 ? (
              <div className="text-center py-8 space-y-2">
                <ShieldCheck className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-600">No data rights requests pending.</p>
                <p className="text-[11px] text-slate-400">Customer profile correction and erasure requests will appear here.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="pb-2.5">Ticket #</th>
                      <th className="pb-2.5">Requester</th>
                      <th className="pb-2.5">Type</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5">Verification</th>
                      <th className="pb-2.5">Date</th>
                      <th className="pb-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {dataRightsRequests.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-3 font-bold text-indigo-700">{r.ticketNumber}</td>
                        <td className="py-3 font-sans text-slate-600 max-w-[140px] truncate">{r.userEmail}</td>
                        <td className="py-3 font-sans text-slate-800">
                          {DATA_RIGHTS_TYPE_LABELS[r.requestType] || r.requestType}
                        </td>
                        <td className="py-3 font-sans">
                          <Badge variant="outline" className="capitalize text-[10px]">
                            {r.status.replace("_", " ")}
                          </Badge>
                        </td>
                        <td className="py-3 font-sans">
                          <Badge variant="secondary" className="bg-emerald-50 text-emerald-800 text-[10px] gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Token Auth
                          </Badge>
                        </td>
                        <td className="py-3 text-slate-500 tabular-nums">
                          {format(parseISO(r.createdAt), "dd MMM, HH:mm")}
                        </td>
                        <td className="py-3 text-right font-sans">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedRequest(r);
                              setDrrDecision(r.status === "completed" ? "approve" : "under_review");
                              setDrrResolutionNotes(r.userFacingResponse || "");
                            }}
                            className="h-7 text-xs text-slate-800"
                          >
                            Review &amp; Process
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

      {/* ========================================================================= */}
      {/* SECTION 4: TENANT CONSENT AUDIT TRAIL */}
      {/* ========================================================================= */}
      {activeSection === "consent_trail" && (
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
            {loadingConsentLogs ? (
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

      {/* ========================================================================= */}
      {/* SECTION 5: PLATFORM OWNER COMPLIANCE AUDIT TRAIL */}
      {/* ========================================================================= */}
      {activeSection === "audit_log" && dashboardRole === "platform_owner" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Platform Compliance Audit Ledger
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Application-enforced append-only ledger tracking grievance reviews, data export requests, and rights decisions.
                </CardDescription>
              </div>
              <Badge variant="secondary" className="font-mono text-xs">
                {complianceAudits.length} events
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="pb-2">Timestamp</th>
                    <th className="pb-2">Action</th>
                    <th className="pb-2">Target ID</th>
                    <th className="pb-2">Actor</th>
                    <th className="pb-2">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {complianceAudits.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-2.5 text-slate-500 tabular-nums">
                        {format(parseISO(a.timestamp), "dd MMM, HH:mm:ss")}
                      </td>
                      <td className="py-2.5 font-bold text-slate-800">{a.action}</td>
                      <td className="py-2.5 text-blue-600">{a.targetId}</td>
                      <td className="py-2.5 text-slate-600">{a.actorEmail}</td>
                      <td className="py-2.5 text-slate-500 uppercase text-[10px]">{a.actorRole}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ========================================================================= */}
      {/* DIALOG: REVIEW & RESOLVE GRIEVANCE */}
      {/* ========================================================================= */}
      {selectedGrievance && (
        <Dialog open={!!selectedGrievance} onOpenChange={(open) => !open && setSelectedGrievance(null)}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center justify-between gap-3">
                <DialogTitle className="text-base font-bold font-mono">
                  Review Ticket: {selectedGrievance.ticketNumber}
                </DialogTitle>
                <div className="flex items-center gap-2">
                  {getGrievanceBadge(selectedGrievance.status)}
                  {getAckSlaBadge(selectedGrievance)}
                </div>
              </div>
              <DialogDescription className="text-xs text-slate-500">
                {selectedGrievance.intermediaryApplicability === "applicable" || selectedGrievance.isIntermediary
                  ? "Rule 3(2) IT Intermediary Grievance: 24h statutory acknowledgment & 7-day statutory resolution target."
                  : selectedGrievance.intermediaryApplicability === "pending_legal_review"
                  ? "Pending Legal Review: 24h statutory acknowledgment & 7–10 business days internal review target (Rule 3(2) statutory deadline does not apply unless active storefront hosting is established)."
                  : "Commercial B2B Dispute: 24h operational acknowledgement & internal commercial review target (7–10 business days, not a statutory deadline)."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 text-xs py-2">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between text-slate-500 font-mono text-[11px]">
                  <span>Requester: {selectedGrievance.userEmail}</span>
                  <span>{format(parseISO(selectedGrievance.createdAt), "PPpp")}</span>
                </div>
                <h4 className="font-bold text-slate-900 text-sm">{selectedGrievance.subject}</h4>
                <p className="text-slate-700 whitespace-pre-wrap">{selectedGrievance.description}</p>
                {selectedGrievance.referenceId && (
                  <p className="text-slate-500 font-mono text-[11px]">Reference ID: {selectedGrievance.referenceId}</p>
                )}
                {selectedGrievance.supportingInfo && (
                  <p className="text-slate-500 text-[11px]">Supporting Info: {selectedGrievance.supportingInfo}</p>
                )}
              </div>

              {/* Intermediary Legal Status Assessment */}
              <div className="p-3 rounded-xl border border-blue-100 bg-blue-50/40 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-semibold text-slate-800 text-xs flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5 text-blue-600" />
                    Intermediary Legal Status &amp; SLA Classification
                  </label>
                  <Badge variant="outline" className="text-[10px] bg-white font-mono">
                    Current: {selectedGrievance.governingFramework}
                  </Badge>
                </div>
                <Select
                  value={reviewApplicability}
                  onValueChange={(val: any) => setReviewApplicability(val as IntermediaryApplicability)}
                >
                  <SelectTrigger className="text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="applicable" className="text-xs">
                      Confirmed Intermediary: Rule 3(2) Statutory SLA (7-day resolution)
                    </SelectItem>
                    <SelectItem value="pending_legal_review" className="text-xs">
                      Pending Legal Review: Internal Review Target (7–10 business days)
                    </SelectItem>
                    <SelectItem value="inapplicable" className="text-xs">
                      Inapplicable / Commercial Dispute: Internal Target (7–10 business days)
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-slate-500 leading-tight">
                  Rule 3(2) statutory resolution targets attach only when Biztrix is verified as an intermediary hosting active digital storefront content under IT Act Section 2(1)(w). Commercial grievances and unverified complaints follow internal operational targets.
                </p>
              </div>

              {/* Explicit Acknowledgement Control */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="font-semibold text-slate-800 block">24-Hour Officer Acknowledgement SLA</span>
                  <p className="text-[11px] text-slate-500">
                    {selectedGrievance.isAcknowledged
                      ? `Acknowledged on ${format(parseISO(selectedGrievance.acknowledgedAt || selectedGrievance.createdAt), "PPpp")} by ${selectedGrievance.acknowledgedBy || "Officer"}`
                      : "Pending official acknowledgement. Rule 3(2) mandates acknowledgement within 24 hours of receipt."}
                  </p>
                </div>
                {!selectedGrievance.isAcknowledged && (
                  <Button
                    size="sm"
                    onClick={handleAcknowledgeGrievance}
                    disabled={acknowledgingGrievance}
                    className="text-xs bg-purple-700 hover:bg-purple-800 text-white gap-1.5 self-start sm:self-auto"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {acknowledgingGrievance ? "Acknowledging..." : "Acknowledge Grievance (24h SLA)"}
                  </Button>
                )}
              </div>

              {/* Status & Assignment Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Update Status</label>
                  <Select value={reviewStatus} onValueChange={(val: any) => setReviewStatus(val)}>
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={GRIEVANCE_STATUSES.SUBMITTED}>Submitted</SelectItem>
                      <SelectItem value={GRIEVANCE_STATUSES.ACKNOWLEDGED}>Acknowledged</SelectItem>
                      <SelectItem value={GRIEVANCE_STATUSES.IN_REVIEW}>In Review</SelectItem>
                      <SelectItem value={GRIEVANCE_STATUSES.CLARIFICATION_REQUESTED}>Clarification Needed</SelectItem>
                      <SelectItem value={GRIEVANCE_STATUSES.RESOLVED}>Resolved</SelectItem>
                      <SelectItem value={GRIEVANCE_STATUSES.CLOSED}>Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assigned Grievance Officer</label>
                  <Input
                    value={assignedOfficer}
                    onChange={(e) => setAssignedOfficer(e.target.value)}
                    placeholder="Officer name or email"
                    className="text-xs"
                  />
                </div>
              </div>

              {/* Resolution Summary (User Visible) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  User-Facing Resolution Summary
                </label>
                <Textarea
                  value={resolutionSummary}
                  onChange={(e) => setResolutionSummary(e.target.value)}
                  placeholder="Official finding and relief provided to complainant (visible to user)"
                  rows={3}
                  className="text-xs"
                />
              </div>

              {/* Private Internal Notes (Strictly Hidden From End User) */}
              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-amber-900">
                  <Lock className="h-3.5 w-3.5" /> Private Reviewer Notes (Staff Only)
                </div>
                {selectedGrievance.internalReviewNotes && selectedGrievance.internalReviewNotes.length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {selectedGrievance.internalReviewNotes.map((note) => (
                      <div key={note.id} className="p-2 bg-white rounded border border-amber-200 text-[11px] space-y-0.5">
                        <div className="flex justify-between text-slate-400 font-mono text-[10px]">
                          <span>{note.authorEmail}</span>
                          <span>{format(parseISO(note.timestamp), "dd MMM, HH:mm")}</span>
                        </div>
                        <p className="text-slate-700">{note.note}</p>
                      </div>
                    ))}
                  </div>
                )}
                <Input
                  value={newInternalNote}
                  onChange={(e) => setNewInternalNote(e.target.value)}
                  placeholder="Add confidential internal observation (never visible to user)..."
                  className="text-xs bg-white"
                />
              </div>

              {/* Clarification Thread View & Officer Response */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" /> Clarification Thread with Complainant
                </h4>
                {selectedGrievance.clarificationThread && selectedGrievance.clarificationThread.length > 0 ? (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {selectedGrievance.clarificationThread.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-2.5 rounded-lg text-[11px] ${
                          msg.senderRole === "officer"
                            ? "bg-blue-50 border border-blue-200 text-blue-950 ml-4"
                            : "bg-slate-100 text-slate-900 mr-4"
                        }`}
                      >
                        <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                          <span className="font-semibold text-slate-700">
                            {msg.senderRole === "officer" ? "Officer" : "User"}
                          </span>
                          <span>{format(parseISO(msg.timestamp), "dd MMM, HH:mm")}</span>
                        </div>
                        <p>{msg.text}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400 text-xs italic">No messages in clarification thread.</p>
                )}

                <div className="flex gap-2 pt-1">
                  <Input
                    value={officerClarification}
                    onChange={(e) => setOfficerClarification(e.target.value)}
                    placeholder="Send official clarification or question to user..."
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={handleSendOfficerClarification}
                    disabled={savingGrievance || !officerClarification.trim()}
                    className="text-xs"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelectedGrievance(null)} className="text-xs">
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleUpdateGrievance}
                disabled={savingGrievance}
                className="text-xs bg-slate-900 text-white"
              >
                {savingGrievance ? "Saving..." : "Save Grievance Review"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================================================= */}
      {/* DIALOG: REVIEW & PROCESS DATA RIGHTS REQUEST */}
      {/* ========================================================================= */}
      {selectedRequest && (
        <Dialog open={!!selectedRequest} onOpenChange={(open) => !open && setSelectedRequest(null)}>
          <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center justify-between gap-3">
                <DialogTitle className="text-base font-bold font-mono">
                  {selectedRequest.ticketNumber}
                </DialogTitle>
                <Badge variant="outline" className="capitalize text-xs">
                  {selectedRequest.status.replace("_", " ")}
                </Badge>
              </div>
              <DialogDescription className="text-xs text-slate-500">
                Type: {DATA_RIGHTS_TYPE_LABELS[selectedRequest.requestType] || selectedRequest.requestType}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3.5 text-xs py-2">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between text-slate-400 font-mono text-[11px]">
                  <span>Requester: {selectedRequest.userEmail}</span>
                  <span>{format(parseISO(selectedRequest.createdAt), "PPpp")}</span>
                </div>
                <p className="text-slate-700 whitespace-pre-wrap">{selectedRequest.description}</p>
              </div>

              {/* Correction Details */}
              {selectedRequest.requestedCorrections && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                  <span className="font-semibold text-amber-900 block">Requested Profile Fields:</span>
                  <pre className="text-[11px] font-mono bg-white p-2 rounded border border-amber-200">
                    {JSON.stringify(selectedRequest.requestedCorrections, null, 2)}
                  </pre>
                  {selectedRequest.status !== "completed" && (
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="applyCorr"
                        checked={drrApplyCorrection}
                        onChange={(e) => setDrrApplyCorrection(e.target.checked)}
                        className="rounded border-slate-300 text-slate-900"
                      />
                      <label htmlFor="applyCorr" className="text-xs text-amber-950 font-medium cursor-pointer">
                        Apply these validated fields automatically to user profile on approval
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Erasure Statutory Retention Notice */}
              {selectedRequest.requestType === "DATA_ERASURE" && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 space-y-1">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Scale className="h-3.5 w-3.5" /> Statutory Retention Scope
                  </span>
                  <p className="text-[11px] leading-relaxed">
                    Under Section 36 of the CGST Act, 2017, subscription tax invoices, credit notes, and books of account are retained for 72 months from the annual return due date (Section 44) for the relevant financial year (extended where subject to Chapter XVIII proceedings or Chapter XIX investigation). Under CERT-In Direction No. 20(3)/2022-CERT-In, system authentication logs are retained within Indian jurisdiction for 180 days. Non-accounting CRM marketing preferences and leads are permanently deleted.
                  </p>
                </div>
              )}

              {/* Decision Selector */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Decision</label>
                <Select value={drrDecision} onValueChange={(val: any) => setDrrDecision(val)}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="approve">Approve &amp; Complete</SelectItem>
                    <SelectItem value="under_review">Mark Under Review</SelectItem>
                    <SelectItem value="reject">Reject Request</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  User-Facing Disposition Message
                </label>
                <Textarea
                  value={drrResolutionNotes}
                  onChange={(e) => setDrrResolutionNotes(e.target.value)}
                  placeholder="Explanation of decision provided to user..."
                  rows={3}
                  className="text-xs"
                />
              </div>

              {/* Private Internal Note */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <span className="font-semibold text-slate-800 block">Private Internal Note (Staff Only)</span>
                <Input
                  value={drrInternalNote}
                  onChange={(e) => setDrrInternalNote(e.target.value)}
                  placeholder="Record verification check, ticket cross-reference, etc."
                  className="text-xs bg-white"
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelectedRequest(null)} className="text-xs">
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleProcessDataRights}
                disabled={savingDrr}
                className="text-xs bg-indigo-900 text-white"
              >
                {savingDrr ? "Processing..." : "Submit Decision"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
