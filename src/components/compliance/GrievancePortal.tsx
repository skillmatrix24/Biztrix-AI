"use client";

import React, { useState, useEffect } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  MessageSquare,
  PlusCircle,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  User,
  AlertTriangle,
  Scale,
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
import { useAuth } from "@/firebase";
import {
  GRIEVANCE_CATEGORIES,
  GRIEVANCE_CATEGORY_LABELS,
  GrievanceCategory,
  GrievanceStatus,
  isIntermediaryGrievanceCategory,
} from "@/lib/compliance-constants";
import {
  submitGrievanceAction,
  getUserGrievancesAction,
  getGrievanceByTicketNumberAction,
  addGrievanceClarificationAction,
  GrievanceRecord,
} from "@/app/actions/compliance-actions";
import { format, parseISO } from "date-fns";
import Link from "next/link";

export function GrievancePortal() {
  const auth = useAuth();
  const user = auth?.currentUser;

  const [activeTab, setActiveTab] = useState<"my_tickets" | "submit" | "lookup">("my_tickets");
  const [grievances, setGrievances] = useState<GrievanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Submit Form State
  const [category, setCategory] = useState<GrievanceCategory>(GRIEVANCE_CATEGORIES.INTERMEDIARY_CONTENT_ABUSE);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [supportingInfo, setSupportingInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Lookup State
  const [searchTicket, setSearchTicket] = useState("");
  const [lookedUpTicket, setLookedUpTicket] = useState<GrievanceRecord | null>(null);
  const [searching, setSearching] = useState(false);

  // Selected Ticket Dialog State
  const [selectedTicket, setSelectedTicket] = useState<GrievanceRecord | null>(null);
  const [clarificationText, setClarificationText] = useState("");
  const [sendingClarification, setSendingClarification] = useState(false);

  // Load caller's grievances on mount if signed in
  useEffect(() => {
    async function loadTickets() {
      if (!user) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const idToken = await user.getIdToken();
        const res = await getUserGrievancesAction({ idToken });
        if (res.success && res.grievances) {
          setGrievances(res.grievances);
        } else if (res.error) {
          setErrorMsg(res.error);
        }
      } catch (err: any) {
        console.warn("Could not load user grievances:", err);
      } finally {
        setLoading(false);
      }
    }
    loadTickets();
  }, [user]);

  // Handle Submit Grievance
  const handleSubmitGrievance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setErrorMsg("Please sign in to lodge an official grievance ticket.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const idToken = await user.getIdToken();
      const res = await submitGrievanceAction({
        idToken,
        category,
        subject,
        description,
        referenceId: referenceId || undefined,
        supportingInfo: supportingInfo || undefined,
      });

      if (res.success) {
        setSuccessMsg(res.message || `Grievance ticket ${res.ticketNumber} registered successfully.`);
        // Reset form
        setSubject("");
        setDescription("");
        setReferenceId("");
        setSupportingInfo("");
        // Refresh ticket list
        const refreshed = await getUserGrievancesAction({ idToken });
        if (refreshed.success && refreshed.grievances) {
          setGrievances(refreshed.grievances);
        }
        setActiveTab("my_tickets");
      } else {
        setErrorMsg(res.error || "Failed to lodge grievance.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to lodge grievance.");
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Ticket Lookup
  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setErrorMsg("Please sign in to track grievance tickets.");
      return;
    }
    if (!searchTicket.trim()) return;

    setSearching(true);
    setErrorMsg(null);
    try {
      const idToken = await user.getIdToken();
      const res = await getGrievanceByTicketNumberAction({
        idToken,
        ticketNumber: searchTicket.trim(),
      });
      if (res.success && res.grievance) {
        setLookedUpTicket(res.grievance);
      } else {
        setLookedUpTicket(null);
        setErrorMsg(res.error || "Grievance ticket not found.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Grievance ticket lookup failed.");
    } finally {
      setSearching(false);
    }
  };

  // Handle Add Clarification
  const handleSendClarification = async () => {
    if (!user || !selectedTicket || !clarificationText.trim()) return;
    setSendingClarification(true);
    setErrorMsg(null);

    try {
      const idToken = await user.getIdToken();
      const res = await addGrievanceClarificationAction({
        idToken,
        grievanceId: selectedTicket.id,
        message: clarificationText.trim(),
      });

      if (res.success && res.thread) {
        setSelectedTicket({
          ...selectedTicket,
          clarificationThread: res.thread,
        });
        setClarificationText("");
        // Update list
        setGrievances((prev) =>
          prev.map((g) => (g.id === selectedTicket.id ? { ...g, clarificationThread: res.thread } : g))
        );
      } else {
        setErrorMsg(res.error || "Failed to send clarification.");
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to send clarification.");
    } finally {
      setSendingClarification(false);
    }
  };

  const getStatusBadge = (status: GrievanceStatus) => {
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
          <AlertTriangle className="h-3 w-3" /> Ack Overdue (&gt;24h)
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px] gap-1">
        <Clock className="h-3 w-3" /> Ack Pending ({g.slaStatus?.ackRemainingHours ?? 24}h)
      </Badge>
    );
  };

  const getResolutionSlaBadge = (g: GrievanceRecord) => {
    const isResolved = g.status === "resolved" || g.status === "closed";
    if (isResolved) {
      return (
        <Badge variant="outline" className="bg-slate-50 text-slate-700 border-slate-200 text-[10px]">
          Resolved
        </Badge>
      );
    }
    if (g.isIntermediary || g.intermediaryApplicability === "applicable") {
      if (g.slaStatus?.isResolutionOverdue) {
        return (
          <Badge variant="outline" className="bg-rose-50 text-rose-800 border-rose-300 text-[10px] gap-1">
            <AlertTriangle className="h-3 w-3" /> Rule 3(2) Overdue (&gt;7d)
          </Badge>
        );
      }
      return (
        <Badge variant="outline" className="bg-blue-50 text-blue-800 border-blue-200 text-[10px] gap-1">
          <Scale className="h-3 w-3" /> Rule 3(2) Statutory ({g.slaStatus?.resolutionRemainingDays ?? 7}d left)
        </Badge>
      );
    }
    if (g.intermediaryApplicability === "pending_legal_review") {
      return (
        <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-[10px] gap-1">
          <Clock className="h-3 w-3" /> Pending Legal Review (Internal Target 7–10d)
        </Badge>
      );
    }
    return (
      <Badge variant="secondary" className="bg-slate-100 text-slate-700 text-[10px]">
        Commercial Review (Internal Target 7–10d)
      </Badge>
    );
  };

  return (
    <div className="space-y-6 text-left my-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-blue-950 text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold mb-2">
              <ShieldCheck className="h-3.5 w-3.5" />
              IT Intermediary Rules, 2021 · Rule 3(2) &amp; Commercial Grievance Redressal
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Electronic Grievance Portal</h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
              Lodge formal grievances, submit documentary evidence, and track investigation milestones. Mandatory statutory acknowledgement is issued within 24 hours of receipt, with 7-day resolution target for covered intermediary content.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!user ? (
              <Button asChild variant="secondary" size="sm" className="bg-white text-slate-900 hover:bg-slate-100">
                <Link href="/login">Sign In to Lodge Grievance</Link>
              </Button>
            ) : (
              <Button
                variant={activeTab === "submit" ? "secondary" : "outline"}
                size="sm"
                onClick={() => setActiveTab("submit")}
                className="gap-1.5"
              >
                <PlusCircle className="h-4 w-4" /> Lodge New Ticket
              </Button>
            )}
          </div>
        </div>

        {/* Quick Navigation Tabs */}
        <div className="flex gap-2 border-t border-slate-800 pt-4 mt-6 text-xs">
          <button
            onClick={() => setActiveTab("my_tickets")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "my_tickets"
                ? "bg-white/10 text-white font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            My Grievance Tickets ({grievances.length})
          </button>
          <button
            onClick={() => setActiveTab("submit")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "submit"
                ? "bg-white/10 text-white font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Submit Grievance
          </button>
          <button
            onClick={() => setActiveTab("lookup")}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === "lookup"
                ? "bg-white/10 text-white font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Track by Reference ID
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

      {/* TAB 1: MY TICKETS */}
      {activeTab === "my_tickets" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">Your Registered Grievances</CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-0.5">
                Official records of submitted grievances, actual acknowledgement status, and resolution progress.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActiveTab("submit")}
              className="text-xs gap-1.5"
            >
              <PlusCircle className="h-3.5 w-3.5" /> New Ticket
            </Button>
          </CardHeader>
          <CardContent className="p-6">
            {!user ? (
              <div className="text-center py-8 space-y-3">
                <ShieldAlert className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">Authentication Required</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Sign in with your registered account to lodge formal grievances, track actual officer acknowledgement, and interact with the Grievance Officer.
                </p>
                <Button asChild size="sm" className="mt-2">
                  <Link href="/login">Sign In Now</Link>
                </Button>
              </div>
            ) : loading ? (
              <p className="text-xs text-slate-400 py-6 text-center font-mono">Loading your tickets...</p>
            ) : grievances.length === 0 ? (
              <div className="text-center py-8 space-y-3">
                <FileText className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">No grievances lodged</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  You have not submitted any grievance or complaint tickets under this account.
                </p>
                <Button size="sm" onClick={() => setActiveTab("submit")} className="mt-2">
                  Lodge Your First Grievance
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="pb-2.5">Ticket #</th>
                      <th className="pb-2.5">Category</th>
                      <th className="pb-2.5">Subject</th>
                      <th className="pb-2.5">Status</th>
                      <th className="pb-2.5">24h Ack SLA</th>
                      <th className="pb-2.5">Resolution SLA</th>
                      <th className="pb-2.5">Submitted</th>
                      <th className="pb-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {grievances.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50">
                        <td className="py-3 font-bold text-blue-700">{g.ticketNumber}</td>
                        <td className="py-3 font-sans text-slate-700">
                          {GRIEVANCE_CATEGORY_LABELS[g.category] || g.category}
                        </td>
                        <td className="py-3 font-sans font-medium text-slate-900 max-w-xs truncate">
                          {g.subject}
                        </td>
                        <td className="py-3 font-sans">{getStatusBadge(g.status)}</td>
                        <td className="py-3 font-sans">{getAckSlaBadge(g)}</td>
                        <td className="py-3 font-sans">{getResolutionSlaBadge(g)}</td>
                        <td className="py-3 text-slate-500 tabular-nums">
                          {format(parseISO(g.createdAt), "dd MMM yyyy")}
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedTicket(g)}
                            className="h-7 text-xs font-sans text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                          >
                            View &amp; Clarify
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

      {/* TAB 2: SUBMIT GRIEVANCE */}
      {activeTab === "submit" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-900">Lodge Formal Grievance</CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Submit your complaint directly to the Skill Matrix Designated Grievance Officer. Submissions receive an immutable timestamp and unique reference number.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            {!user ? (
              <div className="text-center py-8 space-y-3">
                <AlertCircle className="h-8 w-8 text-amber-500 mx-auto" />
                <p className="text-sm font-medium text-slate-700">Sign in required</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  To ensure lawful identity verification and prevent spam submissions, please sign in with your Biztrix account.
                </p>
                <Button asChild size="sm">
                  <Link href="/login">Sign In</Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmitGrievance} className="space-y-4 max-w-2xl">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Grievance Category <span className="text-rose-500">*</span>
                  </label>
                  <Select value={category} onValueChange={(val: any) => setCategory(val)}>
                    <SelectTrigger className="w-full text-xs">
                      <SelectValue placeholder="Select Category" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(GRIEVANCE_CATEGORY_LABELS).map(([catKey, label]) => (
                        <SelectItem key={catKey} value={catKey} className="text-xs">
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    {isIntermediaryGrievanceCategory(category)
                      ? "Subject to statutory intermediary assessment: Rule 3(2) (7-day statutory resolution) applies where Biztrix hosts active digital storefront content; otherwise subject to pending legal review."
                      : "Governed by commercial contract terms: standard internal review target (7–10 business days)."}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subject Line <span className="text-rose-500">*</span>
                  </label>
                  <Input
                    placeholder="Brief summary of the issue (1–200 characters)"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    maxLength={200}
                    required
                    className="text-xs"
                  />
                  <span className="text-[10px] text-slate-400 block text-right mt-0.5">
                    {subject.length}/200 characters
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Detailed Statement of Grievance <span className="text-rose-500">*</span>
                  </label>
                  <Textarea
                    placeholder="Describe the complaint in detail, including affected accounts, timelines, and relief requested (10–3000 characters)"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={5}
                    maxLength={3000}
                    required
                    className="text-xs"
                  />
                  <span className="text-[10px] text-slate-400 block text-right mt-0.5">
                    {description.length}/3000 characters
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Reference ID (Optional)
                    </label>
                    <Input
                      placeholder="e.g. Order ID, Payment Ref, Invoice #"
                      value={referenceId}
                      onChange={(e) => setReferenceId(e.target.value)}
                      maxLength={64}
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Supporting URL or Details (Optional)
                    </label>
                    <Input
                      placeholder="e.g. Storefront link or message ID"
                      value={supportingInfo}
                      onChange={(e) => setSupportingInfo(e.target.value)}
                      maxLength={3000}
                      className="text-xs"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-800">SLA &amp; Statutory Notice:</p>
                  <p className="text-[11px] leading-relaxed">
                    By submitting this grievance, an immediate ticket reference number (`GRV-YYYY-XXXX`) is issued. Under Rule 3(2) of the IT Intermediary Rules, an officer will review and issue official acknowledgement within twenty-four (24) hours.
                  </p>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setActiveTab("my_tickets")}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={submitting || !subject.trim() || description.trim().length < 10}
                    className="text-xs bg-slate-900 text-white hover:bg-slate-800"
                  >
                    {submitting ? "Lodging Grievance..." : "Submit Grievance Ticket"}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: LOOKUP */}
      {activeTab === "lookup" && (
        <Card className="rounded-2xl border-slate-200 bg-white">
          <CardHeader className="p-6 border-b border-slate-100">
            <CardTitle className="text-base font-bold text-slate-900">Track Grievance by Ticket ID</CardTitle>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Enter your grievance ticket number (e.g. GRV-2026-123456) to review status and officer updates.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            <form onSubmit={handleLookup} className="flex gap-2 max-w-md">
              <Input
                placeholder="GRV-2026-XXXXXX"
                value={searchTicket}
                onChange={(e) => setSearchTicket(e.target.value)}
                className="text-xs font-mono uppercase"
              />
              <Button type="submit" size="sm" disabled={searching} className="text-xs gap-1">
                <Search className="h-3.5 w-3.5" /> {searching ? "Searching..." : "Track"}
              </Button>
            </form>

            {lookedUpTicket && (
              <div className="p-5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3 mt-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-blue-700 text-sm">
                    {lookedUpTicket.ticketNumber}
                  </span>
                  <div className="flex items-center gap-2">
                    {getStatusBadge(lookedUpTicket.status)}
                    {getAckSlaBadge(lookedUpTicket)}
                  </div>
                </div>
                <h4 className="text-xs font-bold text-slate-900">{lookedUpTicket.subject}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">{lookedUpTicket.description}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-200 font-mono">
                  <span>Category: {GRIEVANCE_CATEGORY_LABELS[lookedUpTicket.category] || lookedUpTicket.category}</span>
                  <span>Framework: {lookedUpTicket.governingFramework}</span>
                  <span>Lodged: {format(parseISO(lookedUpTicket.createdAt), "dd MMM yyyy, HH:mm")}</span>
                  <span>
                    Ack: {lookedUpTicket.isAcknowledged ? `Yes (${lookedUpTicket.acknowledgedBy})` : "Pending"}
                  </span>
                </div>
                {lookedUpTicket.resolutionSummary && (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    <strong>Official Resolution:</strong> {lookedUpTicket.resolutionSummary}
                  </div>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedTicket(lookedUpTicket)}
                  className="w-full text-xs mt-2"
                >
                  Open Ticket Thread &amp; Clarifications
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TICKET DETAILS & CLARIFICATION DIALOG */}
      {selectedTicket && (
        <Dialog open={!!selectedTicket} onOpenChange={(open) => !open && setSelectedTicket(null)}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center justify-between gap-3">
                <DialogTitle className="text-base font-bold text-slate-900 font-mono">
                  {selectedTicket.ticketNumber}
                </DialogTitle>
                <div className="flex items-center gap-2">
                  {getStatusBadge(selectedTicket.status)}
                  {getAckSlaBadge(selectedTicket)}
                </div>
              </div>
              <DialogDescription className="text-xs text-slate-500">
                {selectedTicket.resolutionTarget}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 text-xs py-2">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between text-slate-500 font-mono text-[11px]">
                  <span>Category: {GRIEVANCE_CATEGORY_LABELS[selectedTicket.category] || selectedTicket.category}</span>
                  <span>{format(parseISO(selectedTicket.createdAt), "PPpp")}</span>
                </div>
                <h4 className="font-bold text-slate-900 text-sm">{selectedTicket.subject}</h4>
                <p className="text-slate-700 whitespace-pre-wrap">{selectedTicket.description}</p>
                {selectedTicket.referenceId && (
                  <p className="text-slate-500 text-[11px] font-mono">
                    Ref ID: {selectedTicket.referenceId}
                  </p>
                )}
                {selectedTicket.supportingInfo && (
                  <p className="text-slate-500 text-[11px]">
                    Supporting Info: {selectedTicket.supportingInfo}
                  </p>
                )}
              </div>

              {/* Acknowledgement Status Callout */}
              <div className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">24-Hour Officer Acknowledgement SLA:</span>
                  {getAckSlaBadge(selectedTicket)}
                </div>
                {selectedTicket.isAcknowledged ? (
                  <p className="text-[11px] text-slate-500 font-mono">
                    Acknowledged on: {selectedTicket.acknowledgedAt ? format(parseISO(selectedTicket.acknowledgedAt), "PPpp") : "N/A"}
                    {selectedTicket.acknowledgedBy ? ` by ${selectedTicket.acknowledgedBy}` : ""}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Acknowledgement target: within 24 hours of receipt pursuant to Rule 3(2) of the Information Technology Intermediary Rules, 2021.
                  </p>
                )}
              </div>

              {/* Resolution SLA Callout */}
              <div className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Resolution SLA:</span>
                  {getResolutionSlaBadge(selectedTicket)}
                </div>
                <p className="text-[11px] text-slate-500 font-mono">
                  Framework: {selectedTicket.governingFramework === "it_rules_rule_3_2"
                    ? "IT Intermediary Rules, 2021 (Rule 3(2) Statutory 7-day Target)"
                    : selectedTicket.governingFramework === "pending_legal_review"
                    ? "Pending Legal Review (Internal Target 7–10 Business Days)"
                    : "Commercial Contract (Internal Target 7–10 Business Days)"}
                </p>
              </div>

              {/* Resolution Banner if resolved */}
              {selectedTicket.resolutionSummary && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Officer Resolution Summary
                  </div>
                  <p className="text-xs leading-relaxed">{selectedTicket.resolutionSummary}</p>
                  {selectedTicket.resolvedAt && (
                    <span className="text-[10px] text-emerald-700 font-mono block">
                      Resolved on: {format(parseISO(selectedTicket.resolvedAt), "PPpp")}
                    </span>
                  )}
                </div>
              )}

              {/* Clarification Thread */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" /> Investigation Clarification Thread
                </h4>

                {(!selectedTicket.clarificationThread || selectedTicket.clarificationThread.length === 0) ? (
                  <p className="text-slate-400 text-xs py-2 italic font-mono">
                    No clarification messages logged yet. You can submit supplementary evidence or questions below.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                    {selectedTicket.clarificationThread.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-3 rounded-xl text-xs space-y-1 ${
                          msg.senderRole === "officer"
                            ? "bg-blue-50 border border-blue-200 text-blue-950 ml-4"
                            : "bg-slate-100 text-slate-900 mr-4"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-semibold">
                          <span className="uppercase tracking-wider">
                            {msg.senderRole === "officer" ? "🛡️ Grievance Officer" : "👤 Requester (You)"}
                          </span>
                          <span className="text-slate-400 font-mono">
                            {format(parseISO(msg.timestamp), "dd MMM, HH:mm")}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Add Clarification Box */}
                {selectedTicket.status !== "closed" && (
                  <div className="pt-2 flex gap-2">
                    <Input
                      placeholder="Type clarification message or response to officer..."
                      value={clarificationText}
                      onChange={(e) => setClarificationText(e.target.value)}
                      className="text-xs"
                      maxLength={3000}
                    />
                    <Button
                      size="sm"
                      onClick={handleSendClarification}
                      disabled={sendingClarification || !clarificationText.trim()}
                      className="text-xs gap-1"
                    >
                      <Send className="h-3.5 w-3.5" /> Send
                    </Button>
                  </div>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedTicket(null)}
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
