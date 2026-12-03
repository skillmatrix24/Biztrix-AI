"use client";

import { useState, useMemo, useRef } from "react";
import { 
  Handshake, 
  Plus, 
  Search, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Wallet, 
  Building2, 
  Users, 
  Truck, 
  ShoppingBag,
  ArrowRight,
  Loader2,
  AlertCircle,
  History,
  MoreVertical,
  Edit2,
  Trash2,
  Check,
  Coins,
  Receipt,
  Download,
  Paperclip,
  Eye,
  ExternalLink,
  Printer,
  QrCode,
  AlertTriangle,
  ShieldCheck,
  Tag,
  FileText,
  X,
  ArrowUpRight,
  Split,
  ChevronRight,
  SlidersHorizontal,
  Landmark
} from "lucide-react";
import { PageHeader, KpiStatCard, SectionCard, EmptyStatePanel } from "@/components/ui/editorial";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger 
} from "@/components/ui/dialog";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { format } from "date-fns";
import { 
  useFirestore, 
  useCollection, 
  useMemoFirebase, 
  useUser, 
  addDocumentNonBlocking, 
  updateDocumentNonBlocking, 
  deleteDocumentNonBlocking,
  useDoc 
} from "@/firebase";
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle 
} from "@/components/ui/alert-dialog";
import { collection, query, orderBy, doc, serverTimestamp, where, increment, addDoc } from "firebase/firestore";
import { toast } from "@/hooks/use-toast";
import { cn, getCurrencySymbol } from "@/lib/utils";
import { isPendingStaffMember, isStaffAdminRole, parseNonNegativeNumber } from "@/lib/staff-payroll";
import { mirrorStaffPaymentIfPublic } from "@/lib/public-staff-sync";
import {
  PAYMENT_MODES,
  DEFAULT_DISBURSEMENT_ACCOUNTS,
  EXPENSE_DEPARTMENTS,
  STAFF_REQUEST_CATEGORIES,
  getRequestCategoryLabel,
  generateVoucherNumber,
  buildUpiDeepLink,
  validateDisbursementInput,
  computePaymentRequestAnalytics,
  buildPaymentRequestsCsv,
  isStaffSelfRequest,
  filterRequestsForUser,
  canUserManagePaymentRequest,
  type PaymentRequestPriority,
  type PaymentMode,
  type PaymentRequestStatus,
  type StaffRequestCategory
} from "@/lib/payment-requests";

const RECIPIENT_TYPES = [
  { id: 'staff', label: 'Staff Member', icon: Users, color: 'text-blue-600' },
  { id: 'vendor', label: 'Registered Vendor', icon: Truck, color: 'text-orange-600' },
  { id: 'direct_purchase', label: 'Direct Purchase', icon: ShoppingBag, color: 'text-green-600' },
];

function RequestCategoryBadge({ category }: { category?: StaffRequestCategory | string }) {
  if (!category) return null;
  const label = getRequestCategoryLabel(category);
  const colorClass =
    category === "salary_advance"
      ? "bg-purple-50 text-purple-700 border-purple-200"
      : category === "reimbursement"
      ? "bg-blue-50 text-blue-700 border-blue-200"
      : category === "operational"
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <span className={cn("inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full border", colorClass)}>
      {label}
    </span>
  );
}

export default function PaymentRequestsPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Context Resolution
  const userProfileRef = useMemoFirebase(() => 
    user?.uid ? doc(firestore, 'users', user.uid) : null
  , [firestore, user?.uid]);
  const { data: profile } = useDoc<any>(userProfileRef);
  const businessId = profile?.businessId;

  const businessRef = useMemoFirebase(() => 
    businessId ? doc(firestore, 'businesses', businessId) : null
  , [firestore, businessId]);
  const { data: business } = useDoc<any>(businessRef);

  const isAdmin = useMemo(
    () =>
      Boolean(
        (user?.uid && business?.ownerId === user.uid) ||
          isStaffAdminRole(profile?.role, user?.email)
      ),
    [user?.uid, user?.email, business?.ownerId, profile?.role]
  );

  // Data Fetching
  const requestsQuery = useMemoFirebase(() => 
    businessId ? query(collection(firestore, 'businesses', businessId, 'paymentRequests'), orderBy('createdAt', 'desc')) : null
  , [firestore, businessId]);
  const { data: requestsData, isLoading } = useCollection<any>(requestsQuery);
  const requests = requestsData || [];

  const staffQuery = useMemoFirebase(() => 
    businessId ? query(collection(firestore, 'users'), where('businessId', '==', businessId)) : null
  , [firestore, businessId]);
  const { data: staffListData } = useCollection<any>(staffQuery);
  const staffList = useMemo(
    () => (staffListData || []).filter((s: any) => !isPendingStaffMember(s)),
    [staffListData]
  );

  const vendorsQuery = useMemoFirebase(() => 
    businessId ? collection(firestore, 'businesses', businessId, 'vendors') : null
  , [firestore, businessId]);
  const { data: vendorListData } = useCollection<any>(vendorsQuery);
  const vendorList = vendorListData || [];

  // UI State
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<string>("all");
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>("all");
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Form State: New Request
  const [requestCategory, setRequestCategory] = useState<StaffRequestCategory>("salary_advance");
  const [recipientType, setRecipientType] = useState<string>("staff");
  const [recipientId, setRecipientId] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [department, setDepartment] = useState(EXPENSE_DEPARTMENTS[0]);
  const [priority, setPriority] = useState<PaymentRequestPriority>("normal");
  const [preferredMode, setPreferredMode] = useState<PaymentMode>("UPI / QR");
  const [recipientUpiId, setRecipientUpiId] = useState("");
  const [recipientBankDetails, setRecipientBankDetails] = useState("");
  const [directPurchaseLabel, setDirectPurchaseName] = useState("");
  const [attachmentBase64, setAttachmentBase64] = useState<string | null>(null);
  const [attachmentFileName, setAttachmentFileName] = useState<string | null>(null);

  // Dialog State: Approve & Disburse Modal
  const [approvingRequest, setApprovingRequest] = useState<any | null>(null);
  const [disbursementType, setDisbursementType] = useState<"full" | "partial">("full");
  const [customApproveAmount, setCustomApproveAmount] = useState("");
  const [disbursementAccount, setDisbursementAccount] = useState(DEFAULT_DISBURSEMENT_ACCOUNTS[0]);
  const [actualPaymentMode, setActualPaymentMode] = useState<PaymentMode>("UPI / QR");
  const [utrNumber, setUtrNumber] = useState("");
  const [approvalNote, setApprovalNote] = useState("");

  // Dialog State: Reject Modal
  const [rejectingRequest, setRejectingRequest] = useState<any | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  // Dialog State: Delete Modal (Admin only)
  const [deletingRequest, setDeletingRequest] = useState<any | null>(null);

  // Dialog State: Cancel Modal (Staff on pending self-request)
  const [cancellingRequest, setCancellingRequest] = useState<any | null>(null);

  // Dialog State: View & Print Voucher Modal
  const [viewingVoucher, setViewingVoucher] = useState<any | null>(null);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const currencySymbol = getCurrencySymbol(business?.currency);

  // Row-level data isolation: Admin sees all, Staff/Members see ONLY their own requests
  const visibleRequests = useMemo(
    () => filterRequestsForUser(requests, isAdmin, user?.uid),
    [requests, isAdmin, user?.uid]
  );

  // Dynamic Analytics KPIs computed on user's visible requests
  const stats = useMemo(() => computePaymentRequestAnalytics(visibleRequests), [visibleRequests]);

  // Filtered requests
  const filteredRequests = useMemo(() => {
    return visibleRequests.filter((r: any) => {
      const q = searchTerm.toLowerCase().trim();
      const voucherNo = generateVoucherNumber(r.id, r.createdAt?.toDate?.()?.toISOString()).toLowerCase();
      const matchesSearch =
        !q ||
        r.recipientName?.toLowerCase().includes(q) ||
        r.purpose?.toLowerCase().includes(q) ||
        r.requesterName?.toLowerCase().includes(q) ||
        voucherNo.includes(q) ||
        (r.utrNumber && r.utrNumber.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      // Status tab filter
      if (activeTab === "pending" && r.status !== "pending") return false;
      if (activeTab === "approved" && r.status !== "approved") return false;
      if (activeTab === "partial" && r.status !== "partially_approved") return false;
      if (activeTab === "rejected" && r.status !== "rejected") return false;
      if (activeTab === "cancelled" && r.status !== "cancelled") return false;

      // Department filter
      if (selectedDeptFilter !== "all" && r.department !== selectedDeptFilter) return false;

      return true;
    });
  }, [visibleRequests, searchTerm, activeTab, selectedDeptFilter]);

  // Handle Bill Receipt file upload
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      toast({
        title: "File Too Large",
        description: "Please upload an image or invoice bill under 3MB.",
        variant: "destructive",
      });
      return;
    }

    setAttachmentFileName(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      setAttachmentBase64(event.target?.result as string);
      toast({
        title: "Bill Voucher Attached",
        description: `${file.name} attached to this payment request.`,
      });
    };
    reader.readAsDataURL(file);
  };

  // Reset form
  const resetForm = () => {
    setAmount("");
    setPurpose("");
    setRecipientId("");
    setDirectPurchaseName("");
    setRequestCategory("salary_advance");
    setDepartment(EXPENSE_DEPARTMENTS[0]);
    setPriority("normal");
    setPreferredMode("UPI / QR");
    setRecipientUpiId("");
    setRecipientBankDetails("");
    setAttachmentBase64(null);
    setAttachmentFileName(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Create Request Handler
  const handleCreateRequest = () => {
    const cleanAmount = parseNonNegativeNumber(amount);
    if (!businessId || !user?.uid || cleanAmount <= 0 || !purpose.trim()) {
      toast({
        title: "Incomplete Details",
        description: "Please specify valid payment amount and detailed reason.",
        variant: "destructive",
      });
      return;
    }

    let actualRecipientType: "staff" | "vendor" | "direct_purchase" = "staff";
    let actualRecipientId = "";
    let rName = "";
    let autoUpi = recipientUpiId.trim();
    let autoBank = recipientBankDetails.trim();

    if (!isAdmin) {
      // Non-admin staff or member is strictly locked to self-request
      actualRecipientType = "staff";
      actualRecipientId = user.uid;
      rName = profile?.name || user.email || "Staff Member";
      if (!autoUpi && profile?.upiId) autoUpi = profile.upiId;
      if (!autoBank && profile?.bankDetails) autoBank = profile.bankDetails;
    } else {
      actualRecipientType = recipientType as any;
      if ((actualRecipientType === "staff" || actualRecipientType === "vendor") && !recipientId) {
        toast({
          title: "Recipient Required",
          description: "Please choose a staff member or registered vendor.",
          variant: "destructive",
        });
        return;
      }

      if (actualRecipientType === "staff") {
        actualRecipientId = recipientId;
        const target = staffList.find((s) => s.id === recipientId);
        rName = target?.name || "Staff Member";
        if (!autoUpi && target?.upiId) autoUpi = target.upiId;
        if (!autoBank && target?.bankDetails) autoBank = target.bankDetails;
      } else if (actualRecipientType === "vendor") {
        actualRecipientId = recipientId;
        const target = vendorList.find((v) => v.id === recipientId);
        rName = target?.name || "Registered Vendor";
        if (!autoUpi && target?.upiId) autoUpi = target.upiId;
        if (!autoBank && target?.bankDetails) autoBank = target.bankDetails;
      } else {
        actualRecipientId = "";
        rName = directPurchaseLabel.trim() || "Direct Purchase";
      }
    }

    const requestData = {
      businessId,
      requesterId: user.uid,
      requesterName: profile?.name || user.email || "Team Member",
      recipientType: actualRecipientType,
      recipientId: actualRecipientId,
      recipientName: rName,
      recipientUpiId: autoUpi || null,
      recipientBankDetails: autoBank || null,
      requestCategory,
      amount: cleanAmount,
      purpose: purpose.trim(),
      department,
      priority,
      preferredPaymentMode: preferredMode,
      attachmentUrl: attachmentBase64 || null,
      attachmentName: attachmentFileName || null,
      status: "pending",
      createdAt: serverTimestamp(),
      auditTrail: [
        {
          action: "created",
          byName: profile?.name || "Requester",
          byUid: user.uid,
          timestamp: new Date().toISOString(),
          amount: cleanAmount,
          note: `[${getRequestCategoryLabel(requestCategory)}] ${purpose.trim()}`,
        },
      ],
    };

    addDocumentNonBlocking(collection(firestore, "businesses", businessId, "paymentRequests"), requestData);

    // Notify Business Admin
    if (business?.ownerId) {
      addDocumentNonBlocking(collection(firestore, "businesses", businessId, "notifications"), {
        businessId,
        recipientId: business.ownerId,
        title: priority === "urgent" ? "🚨 Urgent Payment Request" : "New Payment Request",
        message: `${profile?.name || "Team member"} requested ${currencySymbol}${cleanAmount.toLocaleString("en-IN")} (${getRequestCategoryLabel(requestCategory)}) for ${rName}`,
        type: "payment",
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    setIsAddOpen(false);
    resetForm();
    toast({
      title: "Payment Request Initiated",
      description: "Submitted for admin audit and ledger approval.",
    });
  };

  // Staff Cancel Handler
  const handleCancelRequest = () => {
    if (!businessId || !user?.uid || !cancellingRequest) return;
    const requestRef = doc(firestore, "businesses", businessId, "paymentRequests", cancellingRequest.id);
    const auditTrail = Array.isArray(cancellingRequest.auditTrail) ? [...cancellingRequest.auditTrail] : [];
    auditTrail.push({
      action: "cancelled",
      byName: profile?.name || "Requester",
      byUid: user.uid,
      timestamp: new Date().toISOString(),
      note: "Cancelled and withdrawn by requester",
    });

    updateDocumentNonBlocking(requestRef, {
      status: "cancelled",
      auditTrail,
    });

    setCancellingRequest(null);
    toast({
      title: "Request Cancelled",
      description: "Your payment request has been withdrawn.",
    });
  };

  // Admin Delete Handler
  const handleDeleteRequest = () => {
    if (!businessId || !isAdmin || !deletingRequest) return;
    deleteDocumentNonBlocking(doc(firestore, "businesses", businessId, "paymentRequests", deletingRequest.id));
    setDeletingRequest(null);
    toast({
      title: "Request Deleted",
      description: "Payment request record has been permanently removed.",
    });
  };

  // Open Approval Modal
  const openApproveModal = (req: any) => {
    setApprovingRequest(req);
    setDisbursementType("full");
    setCustomApproveAmount(String(req.amount || 0));
    setDisbursementAccount(DEFAULT_DISBURSEMENT_ACCOUNTS[0]);
    setActualPaymentMode(req.preferredPaymentMode || "UPI / QR");
    setUtrNumber("");
    setApprovalNote("");
  };

  // Submit Approval & Settle Payout
  const submitApprovalAndDisburse = async () => {
    if (!businessId || !isAdmin || !approvingRequest) return;

    const requestedAmt = Number(approvingRequest.amount || 0);
    const toPay = disbursementType === "full" ? requestedAmt : Number(customApproveAmount || 0);

    const validation = validateDisbursementInput({
      requestedAmount: requestedAmt,
      approveAmount: toPay,
    });

    if (!validation.valid) {
      toast({
        title: "Disbursement Error",
        description: validation.error || "Invalid disbursement amount.",
        variant: "destructive",
      });
      return;
    }

    const todayLocal = format(new Date(), "yyyy-MM-dd");
    const voucherNo = generateVoucherNumber(approvingRequest.id);
    const requestRef = doc(firestore, "businesses", businessId, "paymentRequests", approvingRequest.id);
    const cashbookRef = collection(firestore, "businesses", businessId, "cashbook");

    const auditTrail = Array.isArray(approvingRequest.auditTrail) ? [...approvingRequest.auditTrail] : [];
    auditTrail.push({
      action: validation.status,
      byName: profile?.name || "Admin",
      byUid: user?.uid || "",
      timestamp: new Date().toISOString(),
      amount: validation.approvedAmount,
      utr: utrNumber.trim() || undefined,
      note: approvalNote.trim() || undefined,
    });

    // 1. Update Payment Request Document
    updateDocumentNonBlocking(requestRef, {
      status: validation.status,
      approvedAmount: validation.approvedAmount,
      remainingAmount: validation.remainingAmount,
      disbursementAccount,
      actualPaymentMode,
      utrNumber: utrNumber.trim() || null,
      approvalNote: approvalNote.trim() || null,
      processedBy: user?.uid,
      processedByName: profile?.name || "Admin",
      processedAt: serverTimestamp(),
      auditTrail,
    });

    // 2. Sync to Cashbook Ledger
    const particularsText = `Voucher ${voucherNo}: Paid to ${approvingRequest.recipientName} (${approvingRequest.purpose})${utrNumber.trim() ? ` [UTR: ${utrNumber.trim()}]` : ""}`;
    const cashbookCategory =
      approvingRequest.recipientType === "staff"
        ? "Salary"
        : approvingRequest.recipientType === "vendor"
        ? "Purchase"
        : approvingRequest.department || "Other";

    addDocumentNonBlocking(cashbookRef, {
      businessId,
      type: "debit",
      amount: validation.approvedAmount,
      particulars: particularsText,
      category: cashbookCategory,
      account: disbursementAccount,
      paymentMode: actualPaymentMode,
      referenceNo: utrNumber.trim() || voucherNo,
      entryBy: profile?.name || "Admin",
      date: todayLocal,
      createdAt: serverTimestamp(),
    });

    // 3. Sync to Staff Advance Ledger (if staff)
    if (approvingRequest.recipientType === "staff" && approvingRequest.recipientId && validation.approvedAmount > 0) {
      const paymentPayload = {
        staffId: approvingRequest.recipientId,
        businessId,
        date: todayLocal,
        amount: validation.approvedAmount,
        type: "advance",
        mode: actualPaymentMode === "Cash" ? "Cash" : "Bank",
        note: `Payment Request ${voucherNo}: ${approvingRequest.purpose}`,
        referenceNo: utrNumber.trim() || null,
        recordedBy: user?.uid || "",
        createdAt: serverTimestamp(),
      };
      try {
        const createdRef = await addDoc(
          collection(firestore, "businesses", businessId, "staffPayments"),
          paymentPayload
        );
        const targetStaff = staffList.find((s: any) => s.id === approvingRequest.recipientId);
        await mirrorStaffPaymentIfPublic({
          firestore,
          businessId,
          staff: targetStaff,
          paymentId: createdRef.id,
          payload: {
            date: todayLocal,
            amount: validation.approvedAmount,
            type: "advance",
            mode: actualPaymentMode === "Cash" ? "Cash" : "Bank",
            note: `Payment Request ${voucherNo}: ${approvingRequest.purpose}`,
          },
        });
      } catch (err) {
        console.error("Failed to sync staff advance:", err);
      }
    }

    // 4. Sync to Vendor Balance (if vendor)
    else if (approvingRequest.recipientType === "vendor" && approvingRequest.recipientId) {
      const vendorRef = doc(firestore, "businesses", businessId, "vendors", approvingRequest.recipientId);
      updateDocumentNonBlocking(vendorRef, {
        paidAmount: increment(validation.approvedAmount),
        pendingBalance: increment(-validation.approvedAmount),
      });
    }

    // 5. Notify Requester
    addDocumentNonBlocking(collection(firestore, "businesses", businessId, "notifications"), {
      businessId,
      recipientId: approvingRequest.requesterId,
      title: validation.status === "approved" ? "Payment Released & Settled" : "Partial Payment Approved",
      message: `Payment of ${currencySymbol}${validation.approvedAmount.toLocaleString("en-IN")} released to ${approvingRequest.recipientName}. Remaining due: ${currencySymbol}${validation.remainingAmount.toLocaleString("en-IN")}.`,
      type: "payment",
      isRead: false,
      createdAt: serverTimestamp(),
    });

    setApprovingRequest(null);
    toast({
      title: validation.status === "approved" ? "Payment Settled & Synced" : "Partial Payment Released",
      description: `${currencySymbol}${validation.approvedAmount.toLocaleString("en-IN")} disbursed from ${disbursementAccount}.`,
    });
  };

  // Reject Request Handler
  const submitRejection = () => {
    if (!businessId || !isAdmin || !rejectingRequest) return;

    const requestRef = doc(firestore, "businesses", businessId, "paymentRequests", rejectingRequest.id);
    const auditTrail = Array.isArray(rejectingRequest.auditTrail) ? [...rejectingRequest.auditTrail] : [];
    auditTrail.push({
      action: "rejected",
      byName: profile?.name || "Admin",
      byUid: user?.uid || "",
      timestamp: new Date().toISOString(),
      note: rejectionReason.trim() || "Declined by Administrator",
    });

    updateDocumentNonBlocking(requestRef, {
      status: "rejected",
      rejectionReason: rejectionReason.trim() || "Declined by Administrator",
      processedBy: user?.uid,
      processedByName: profile?.name || "Admin",
      processedAt: serverTimestamp(),
      auditTrail,
    });

    // Notify Requester
    addDocumentNonBlocking(collection(firestore, "businesses", businessId, "notifications"), {
      businessId,
      recipientId: rejectingRequest.requesterId,
      title: "Payment Request Declined",
      message: `Your request of ${currencySymbol}${Number(rejectingRequest.amount || 0).toLocaleString("en-IN")} for ${rejectingRequest.recipientName} was declined. Reason: ${rejectionReason.trim() || "Policy check"}.`,
      type: "payment",
      isRead: false,
      createdAt: serverTimestamp(),
    });

    setRejectingRequest(null);
    setRejectionReason("");
    toast({
      title: "Request Declined",
      description: "Requester has been notified of the decision.",
      variant: "destructive",
    });
  };

  // Export CSV
  const handleExportCsv = () => {
    const csvContent = buildPaymentRequestsCsv(requests, currencySymbol);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Payment_Requests_Ledger_${format(new Date(), "yyyy-MM-dd")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast({
      title: "Ledger Exported",
      description: "Payment Requests audit ledger downloaded as CSV.",
    });
  };

  // Dynamic UPI Deep Link
  const upiPayLink = useMemo(() => {
    if (!approvingRequest?.recipientUpiId) return "";
    const toPay = disbursementType === "full" ? approvingRequest.amount : Number(customApproveAmount || 0);
    return buildUpiDeepLink({
      upiId: approvingRequest.recipientUpiId,
      payeeName: approvingRequest.recipientName,
      amount: toPay,
      note: `Payment for ${approvingRequest.purpose || "Invoice"}`,
    });
  }, [approvingRequest, disbursementType, customApproveAmount]);

  return (
    <div className="space-y-6 pb-12 text-left">
      <PageHeader
        breadcrumb="Back Office / Financial Approvals"
        title="Payment Requests & Disbursements"
        description="Multi-tier fund approvals, bill verification, 1-click UPI payouts, and cashbook ledger reconciliation."
        icon={Handshake}
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            {isAdmin ? (
              <Badge className="bg-slate-900 text-white text-[11px] font-semibold gap-1 py-1 px-3 h-10 rounded-xl justify-center shadow-xs">
                <ShieldCheck className="h-3.5 w-3.5" /> Admin Executive View
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[11px] font-semibold gap-1 py-1 px-3 h-10 rounded-xl justify-center">
                <Users className="h-3.5 w-3.5" /> My Requests Only
              </Badge>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-10 px-4 rounded-xl border-slate-200 text-xs font-semibold hover:bg-slate-50 gap-2 w-full sm:w-auto justify-center"
            >
              <Download className="h-4 w-4 text-slate-500" /> Export Ledger CSV
            </Button>

            <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
              <DialogTrigger asChild>
                <Button className="bg-slate-900 hover:bg-slate-800 h-10 px-5 font-semibold text-xs rounded-xl text-white shadow-sm gap-2 w-full sm:w-auto justify-center">
                  <Plus className="h-4 w-4" /> New Payment Request
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[560px] rounded-2xl border border-slate-200 p-0 overflow-hidden w-[95vw] max-h-[90dvh] flex flex-col">
                <DialogHeader className="p-4 sm:p-6 bg-slate-900 text-white text-left shrink-0">
                  <div className="flex items-center gap-3.5">
                    <div className="h-10 w-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                      <Handshake className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <DialogTitle className="text-base sm:text-lg font-bold">
                        {isAdmin ? "Initiate Fund Request" : "Submit Payment / Advance Request"}
                      </DialogTitle>
                      <DialogDescription className="text-slate-300 text-xs mt-0.5">
                        {isAdmin
                          ? "Submit a payout request with bill proof for admin approval and ledger sync"
                          : "Request salary advance, reimbursement, or urgent operational expense directly from admin"}
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>

                <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 bg-white text-left">
                  {/* Non-Admin Staff Lock Banner */}
                  {!isAdmin ? (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0">
                            {profile?.name?.charAt(0) || "S"}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {profile?.name || user?.email} (You)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Payee: Staff Self-Service Request • {profile?.role || "Staff"}
                            </p>
                          </div>
                        </div>
                        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[10px] font-semibold shrink-0">
                          Self Payee
                        </Badge>
                      </div>
                      <p className="text-[11px] text-slate-600 bg-white p-2 rounded-lg border border-slate-100">
                        🔒 Payee details are locked to your profile. This request will be routed directly to company admin for review and disbursement.
                      </p>
                    </div>
                  ) : (
                    /* Admin Payee Type Selection */
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-slate-700">Payment Payee Type</Label>
                      <div className="grid grid-cols-3 gap-2">
                        {RECIPIENT_TYPES.map((type) => (
                          <button
                            type="button"
                            key={type.id}
                            onClick={() => {
                              setRecipientType(type.id);
                              setRecipientId("");
                            }}
                            className={cn(
                              "p-2.5 rounded-xl border flex flex-col items-center gap-1.5 transition-all text-center",
                              recipientType === type.id
                                ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            )}
                          >
                            <type.icon className={cn("h-4 w-4", recipientType === type.id ? "text-white" : "text-slate-500")} />
                            <span className="text-[11px] font-semibold">{type.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Request Purpose Category */}
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-slate-700">Request Purpose Category</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {STAFF_REQUEST_CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setRequestCategory(cat.id)}
                          className={cn(
                            "p-2.5 rounded-xl border text-left flex flex-col gap-0.5 transition-all",
                            requestCategory === cat.id
                              ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          )}
                        >
                          <span className="text-xs font-bold leading-tight">{cat.label}</span>
                          <span className={cn("text-[10px] leading-tight", requestCategory === cat.id ? "text-slate-300" : "text-slate-500")}>
                            {cat.hindiLabel}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Recipient Picker (For Admin Only) */}
                  {isAdmin && (
                    <div className="space-y-3">
                      {recipientType === "staff" && (
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-slate-700">Select Staff Member</Label>
                          <Select value={recipientId} onValueChange={setRecipientId}>
                            <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs">
                              <SelectValue placeholder="Choose staff member" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {staffList.map((s) => (
                                <SelectItem key={s.id} value={s.id} className="text-xs">
                                  {s.name} ({s.role}) {s.upiId ? `• UPI: ${s.upiId}` : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      {recipientType === "vendor" && (
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-slate-700">Select Registered Vendor</Label>
                          <Select value={recipientId} onValueChange={setRecipientId}>
                            <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs">
                              <SelectValue placeholder="Choose supplier" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {vendorList.map((v) => (
                                <SelectItem key={v.id} value={v.id} className="text-xs">
                                  {v.name} • Pending Bal: {currencySymbol}{Number(v.pendingBalance || 0).toLocaleString("en-IN")}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      {recipientType === "direct_purchase" && (
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-slate-700">Payee / Vendor Name</Label>
                          <Input
                            placeholder="e.g. Ramesh Hardware, Sharma Sweets, City Stationery"
                            value={directPurchaseLabel}
                            onChange={(e) => setDirectPurchaseName(e.target.value)}
                            className="h-10 rounded-xl border-slate-200 text-xs"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Amount and Priority */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">Amount ({currencySymbol}) *</Label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="h-10 rounded-xl border-slate-200 font-mono tabular-nums font-bold text-slate-900 text-sm"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">Priority Level</Label>
                      <Select value={priority} onValueChange={(val: any) => setPriority(val)}>
                        <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          <SelectItem value="urgent" className="text-xs text-rose-600 font-semibold">
                            🚨 Urgent (High Priority)
                          </SelectItem>
                          <SelectItem value="normal" className="text-xs text-slate-800 font-medium">
                            🟢 Normal (Standard Approval)
                          </SelectItem>
                          <SelectItem value="low" className="text-xs text-slate-500">
                            ⚪ Low (Flexible Due Date)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Department & Preferred Mode */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">Department / Cost Center</Label>
                      <Select value={department} onValueChange={setDepartment}>
                        <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {EXPENSE_DEPARTMENTS.map((dept) => (
                            <SelectItem key={dept} value={dept} className="text-xs">
                              {dept}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">Preferred Payment Mode</Label>
                      <Select value={preferredMode} onValueChange={(val: any) => setPreferredMode(val)}>
                        <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {PAYMENT_MODES.map((mode) => (
                            <SelectItem key={mode} value={mode} className="text-xs">
                              {mode}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Optional Payee UPI ID */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Payee UPI ID (Optional for 1-Click Payouts)
                    </Label>
                    <Input
                      placeholder="e.g. sharma99@oksbi or 9876543210@paytm"
                      value={recipientUpiId}
                      onChange={(e) => setRecipientUpiId(e.target.value)}
                      className="h-10 rounded-xl border-slate-200 text-xs font-mono"
                    />
                  </div>

                  {/* Purpose / Notes */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">Detailed Reason / Purpose *</Label>
                    <Textarea
                      placeholder="Explain why this fund disbursement is required..."
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      className="min-h-[80px] rounded-xl border-slate-200 p-3 text-xs"
                    />
                  </div>

                  {/* Bill Receipt Attachment */}
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <Label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Paperclip className="h-3.5 w-3.5 text-slate-500" /> Bill / Invoice Proof Attachment
                      </span>
                      <span className="text-[10px] text-slate-400">Max 3MB (PNG, JPG, PDF)</span>
                    </Label>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleFileSelect}
                      className="hidden"
                    />

                    {attachmentBase64 ? (
                      <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <img
                            src={attachmentBase64}
                            alt="Receipt preview"
                            className="h-9 w-9 object-cover rounded-lg border border-slate-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 truncate max-w-[240px]">
                              {attachmentFileName || "Bill_Receipt.png"}
                            </p>
                            <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Ready to submit
                            </span>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setAttachmentBase64(null);
                            setAttachmentFileName(null);
                            if (fileInputRef.current) fileInputRef.current.value = "";
                          }}
                          className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 rounded-lg"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-11 border-dashed border-slate-300 rounded-xl text-xs font-semibold text-slate-600 hover:border-slate-400 hover:bg-slate-50 gap-2"
                      >
                        <Paperclip className="h-4 w-4 text-slate-400" /> Attach Bill / Invoice Photo
                      </Button>
                    )}
                  </div>
                </div>

                <DialogFooter className="p-3.5 sm:p-5 bg-slate-50 border-t border-slate-200 shrink-0">
                  <Button
                    onClick={handleCreateRequest}
                    className="w-full h-11 bg-slate-900 hover:bg-slate-800 font-semibold text-xs rounded-xl text-white shadow-sm"
                  >
                    Submit for Approval
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      {/* KPI Cards (2x2 grid on mobile/tablet, 4-col on desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <KpiStatCard
          label="Pending Approvals"
          value={`${stats.pendingCount} Requests`}
          subtext={`Total ${currencySymbol}${stats.pendingAmount.toLocaleString("en-IN")}`}
          icon={Clock}
          tone={stats.urgentCount > 0 ? "warning" : "default"}
        />
        <KpiStatCard
          label="Settled Disbursed"
          value={`${currencySymbol}${stats.approvedAmount.toLocaleString("en-IN")}`}
          subtext={`${stats.approvedCount} fully paid out`}
          icon={CheckCircle2}
          tone="positive"
        />
        <KpiStatCard
          label="Partially Approved"
          value={`${stats.partiallyApprovedCount} Active`}
          subtext={`Due: ${currencySymbol}${stats.partialRemainingAmount.toLocaleString("en-IN")}`}
          icon={Split}
          tone="default"
        />
        <KpiStatCard
          label="Declined / Rejected"
          value={`${stats.rejectedCount} Requests`}
          subtext={`Saved: ${currencySymbol}${stats.rejectedAmount.toLocaleString("en-IN")}`}
          icon={XCircle}
          tone="danger"
        />
      </div>

      {/* Ledger Section */}
      <SectionCard
        title="Payment Approvals & Disbursement Ledger"
        description="Verify bill vouchers, release funds with UTR tracking, and reconcile ledger records"
        bodyClassName="p-0"
        headerRight={
          <div className="flex flex-col xl:flex-row items-stretch xl:items-center gap-2.5 w-full xl:w-auto">
            <div className="w-full xl:w-auto overflow-x-auto scrollbar-none pb-0.5 -mx-1 px-1">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="w-max min-w-full sm:min-w-0">
                <TabsList className="bg-slate-100 h-9 p-1 rounded-xl flex items-center w-full sm:w-auto justify-between sm:justify-start">
                  <TabsTrigger value="all" className="text-xs font-semibold px-3 rounded-lg">All</TabsTrigger>
                  <TabsTrigger value="pending" className="text-xs font-semibold px-3 rounded-lg">
                    Pending {stats.pendingCount > 0 && <span className="ml-1 px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px]">{stats.pendingCount}</span>}
                  </TabsTrigger>
                  <TabsTrigger value="approved" className="text-xs font-semibold px-3 rounded-lg">Settled</TabsTrigger>
                  <TabsTrigger value="partial" className="text-xs font-semibold px-3 rounded-lg">Partial</TabsTrigger>
                  <TabsTrigger value="rejected" className="text-xs font-semibold px-3 rounded-lg">Declined</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            <div className="flex items-center gap-2 w-full xl:w-auto">
              <div className="relative flex-1 xl:w-56">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search payee, reason, UTR..."
                  className="pl-8 h-9 text-xs bg-white border-slate-200 rounded-xl"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <Select value={selectedDeptFilter} onValueChange={setSelectedDeptFilter}>
                <SelectTrigger className="h-9 w-36 sm:w-40 rounded-xl border-slate-200 text-xs bg-white shrink-0">
                  <SelectValue placeholder="Department" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="all" className="text-xs">All Departments</SelectItem>
                  {EXPENSE_DEPARTMENTS.map(d => (
                    <SelectItem key={d} value={d} className="text-xs">{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        }
      >
        {/* Desktop Table View (Hidden on mobile and small tablets) */}
        <div className="hidden md:block overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                <TableHead className="text-xs font-semibold text-slate-600 pl-6 h-11">Voucher & Date</TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 h-11">Payee & Type</TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 h-11">Reason & Dept</TableHead>
                <TableHead className="text-right text-xs font-semibold text-slate-600 h-11">Requested</TableHead>
                <TableHead className="text-right text-xs font-semibold text-slate-600 h-11">Disbursed</TableHead>
                <TableHead className="text-center text-xs font-semibold text-slate-600 h-11">Status</TableHead>
                <TableHead className="text-right pr-6 h-11 w-52 text-xs font-semibold text-slate-600">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-44 text-center">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary mb-2" />
                    <p className="text-xs text-slate-500">Loading payment ledger...</p>
                  </TableCell>
                </TableRow>
              ) : filteredRequests.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="p-8">
                    <EmptyStatePanel
                      icon={Handshake}
                      title="No payment requests found"
                      description="Click '+ New Payment Request' to raise a payout voucher for approval."
                    />
                  </TableCell>
                </TableRow>
              ) : (
              filteredRequests.map((req: any) => {
                const typeInfo = RECIPIENT_TYPES.find((t) => t.id === req.recipientType) || RECIPIENT_TYPES[0];
                const voucherNo = generateVoucherNumber(req.id, req.createdAt?.toDate?.()?.toISOString());
                const isUrgent = req.priority === "urgent";
                const perms = canUserManagePaymentRequest(isAdmin, req, user?.uid);

                return (
                  <TableRow key={req.id} className="hover:bg-slate-50/70 transition-colors">
                    {/* Voucher & Date */}
                    <TableCell className="pl-6 py-3.5">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-mono font-bold text-slate-900 tracking-tight">
                          {voucherNo}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {req.createdAt?.toDate?.()?.toLocaleDateString("en-IN") || "Recently"} • By {req.requesterName}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          {req.requestCategory && <RequestCategoryBadge category={req.requestCategory} />}
                          {isUrgent && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                              🚨 Urgent
                            </span>
                          )}
                        </div>
                      </div>
                    </TableCell>

                    {/* Payee */}
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-lg flex items-center justify-center bg-slate-100 text-slate-700 shrink-0">
                          <typeInfo.icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate max-w-[160px]">
                            {req.recipientName}
                          </p>
                          <p className="text-[11px] text-slate-500 capitalize">
                            {req.recipientType?.replace("_", " ")}
                            {req.recipientUpiId ? ` • ${req.recipientUpiId}` : ""}
                          </p>
                        </div>
                      </div>
                    </TableCell>

                    {/* Reason & Dept */}
                    <TableCell>
                      <div className="space-y-0.5 max-w-[200px]">
                        <p className="text-xs text-slate-800 line-clamp-1 font-medium">{req.purpose}</p>
                        <span className="inline-block text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded font-medium">
                          {req.department || "General"}
                        </span>
                        {req.attachmentUrl && (
                          <button
                            type="button"
                            onClick={() => setZoomedImage(req.attachmentUrl)}
                            className="text-[10px] text-primary hover:underline flex items-center gap-0.5 font-semibold mt-0.5"
                          >
                            <Paperclip className="h-2.5 w-2.5" /> View Bill Proof
                          </button>
                        )}
                      </div>
                    </TableCell>

                    {/* Requested Amount */}
                    <TableCell className="text-right font-mono tabular-nums font-bold text-xs text-slate-900">
                      {currencySymbol}{Number(req.amount || 0).toLocaleString("en-IN")}
                    </TableCell>

                    {/* Disbursed Amount */}
                    <TableCell className="text-right font-mono tabular-nums text-xs font-semibold">
                      {req.status === "approved" ? (
                        <span className="text-emerald-700">
                          {currencySymbol}{Number(req.approvedAmount || req.amount || 0).toLocaleString("en-IN")}
                        </span>
                      ) : req.status === "partially_approved" ? (
                        <div className="flex flex-col items-end">
                          <span className="text-emerald-700">
                            {currencySymbol}{Number(req.approvedAmount || 0).toLocaleString("en-IN")}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            Due: {currencySymbol}{Number(req.remainingAmount || 0).toLocaleString("en-IN")}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </TableCell>

                    {/* Status */}
                    <TableCell className="text-center">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize",
                          req.status === "approved"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : req.status === "partially_approved"
                            ? "bg-sky-50 text-sky-700 border-sky-200"
                            : req.status === "rejected"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : req.status === "cancelled"
                            ? "bg-slate-100 text-slate-600 border-slate-300"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        )}
                      >
                        {req.status === "partially_approved"
                          ? "Partially Paid"
                          : req.status === "cancelled"
                          ? "Cancelled"
                          : req.status}
                      </Badge>
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="pr-6 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setViewingVoucher(req)}
                          title="View / Print Payment Voucher"
                          className="h-8 px-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 gap-1"
                        >
                          <FileText className="h-3.5 w-3.5" /> Voucher
                        </Button>

                        {perms.canApprove && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-rose-700 border-rose-200 hover:bg-rose-50"
                              onClick={() => {
                                setRejectingRequest(req);
                                setRejectionReason("");
                              }}
                            >
                              Reject
                            </Button>
                            <Button
                              size="sm"
                              className="h-8 px-3 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
                              onClick={() => openApproveModal(req)}
                            >
                              Approve & Pay
                            </Button>
                          </>
                        )}

                        {perms.canCancel && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5 rounded-lg text-xs font-semibold text-amber-700 border-amber-200 hover:bg-amber-50"
                            onClick={() => setCancellingRequest(req)}
                          >
                            Cancel
                          </Button>
                        )}

                        {perms.canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 w-8 p-0 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            title="Delete Request Record"
                            onClick={() => setDeletingRequest(req)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Mobile & Tablet Touch-Friendly Card View (Visible on < 768px) */}
        <div className="block md:hidden divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-8 text-center">
              <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary mb-2" />
              <p className="text-xs text-slate-500">Loading payment ledger...</p>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="p-6">
              <EmptyStatePanel
                icon={Handshake}
                title="No payment requests found"
                description="Click '+ New Payment Request' to raise a payout voucher for approval."
              />
            </div>
          ) : (
            filteredRequests.map((req: any) => {
              const typeInfo = RECIPIENT_TYPES.find((t) => t.id === req.recipientType) || RECIPIENT_TYPES[0];
              const voucherNo = generateVoucherNumber(req.id, req.createdAt?.toDate?.()?.toISOString());
              const isUrgent = req.priority === "urgent";
              const perms = canUserManagePaymentRequest(isAdmin, req, user?.uid);

              return (
                <div key={req.id} className="p-3.5 sm:p-4 space-y-3 bg-white hover:bg-slate-50/50 transition-colors text-left">
                  {/* Card Top: Voucher, Date & Status Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-mono font-bold text-slate-900 tracking-tight">
                          {voucherNo}
                        </span>
                        {req.requestCategory && <RequestCategoryBadge category={req.requestCategory} />}
                        {isUrgent && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded">
                            🚨 Urgent
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {req.createdAt?.toDate?.()?.toLocaleDateString("en-IN") || "Recently"} • By {req.requesterName}
                      </p>
                    </div>

                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize shrink-0",
                        req.status === "approved"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : req.status === "partially_approved"
                          ? "bg-sky-50 text-sky-700 border-sky-200"
                          : req.status === "rejected"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : req.status === "cancelled"
                          ? "bg-slate-100 text-slate-600 border-slate-300"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                      )}
                    >
                      {req.status === "partially_approved"
                        ? "Partially Paid"
                        : req.status === "cancelled"
                        ? "Cancelled"
                        : req.status}
                    </Badge>
                  </div>

                  {/* Payee Info & Reason */}
                  <div className="flex items-start gap-2.5 pt-0.5">
                    <div className="h-9 w-9 rounded-xl flex items-center justify-center bg-slate-100 text-slate-700 shrink-0 mt-0.5">
                      <typeInfo.icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {req.recipientName}
                        </h4>
                        <span className="text-[10px] text-slate-500 capitalize shrink-0 font-medium bg-slate-100 px-1.5 py-0.5 rounded">
                          {req.department || "General"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 capitalize mt-0.5">
                        {req.recipientType?.replace("_", " ")}
                        {req.recipientUpiId ? ` • UPI: ${req.recipientUpiId}` : ""}
                      </p>
                      <p className="text-xs text-slate-700 mt-1.5 line-clamp-2 bg-slate-50/80 p-2 rounded-lg border border-slate-100 leading-relaxed">
                        {req.purpose}
                      </p>
                    </div>
                  </div>

                  {/* Bill Proof Attachment Thumbnail (if attached) */}
                  {req.attachmentUrl && (
                    <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <img
                          src={req.attachmentUrl}
                          alt="Bill proof"
                          className="h-8 w-8 object-cover rounded-md border border-slate-200 shrink-0 cursor-pointer"
                          onClick={() => setZoomedImage(req.attachmentUrl)}
                        />
                        <span className="text-[11px] font-medium text-slate-700 truncate">
                          {req.attachmentName || "Attached Bill Proof"}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setZoomedImage(req.attachmentUrl)}
                        className="h-7 px-2 text-[11px] font-semibold text-primary hover:text-primary/80 gap-1 shrink-0"
                      >
                        <Eye className="h-3 w-3" /> View
                      </Button>
                    </div>
                  )}

                  {/* Financials Strip: Requested vs Disbursed vs Due */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Requested</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 text-xs sm:text-sm">
                        {currencySymbol}{Number(req.amount || 0).toLocaleString("en-IN")}
                      </span>
                    </div>

                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Disbursed</span>
                      {req.status === "approved" ? (
                        <span className="font-mono tabular-nums font-bold text-emerald-700 text-xs sm:text-sm">
                          {currencySymbol}{Number(req.approvedAmount || req.amount || 0).toLocaleString("en-IN")}
                        </span>
                      ) : req.status === "partially_approved" ? (
                        <span className="font-mono tabular-nums font-bold text-emerald-700 text-xs sm:text-sm">
                          {currencySymbol}{Number(req.approvedAmount || 0).toLocaleString("en-IN")}
                        </span>
                      ) : (
                        <span className="font-mono text-slate-400 text-xs sm:text-sm">-</span>
                      )}
                    </div>

                    {req.status === "partially_approved" ? (
                      <div className="col-span-2 sm:col-span-1">
                        <span className="text-[10px] text-amber-700 block font-medium">Remaining Due</span>
                        <span className="font-mono tabular-nums font-bold text-amber-800 text-xs sm:text-sm">
                          {currencySymbol}{Number(req.remainingAmount || 0).toLocaleString("en-IN")}
                        </span>
                      </div>
                    ) : req.utrNumber ? (
                      <div className="col-span-2 sm:col-span-1">
                        <span className="text-[10px] text-slate-400 block font-medium">UTR Ref</span>
                        <span className="font-mono font-bold text-slate-800 text-[11px] truncate block">
                          {req.utrNumber}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Action Buttons for Mobile */}
                  <div className="pt-1 flex items-center gap-2 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setViewingVoucher(req)}
                      className="flex-1 min-w-[100px] h-9 rounded-xl text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-50 gap-1.5"
                    >
                      <FileText className="h-3.5 w-3.5 text-slate-500" /> Voucher Slip
                    </Button>

                    {perms.canApprove && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRejectingRequest(req);
                            setRejectionReason("");
                          }}
                          className="h-9 px-3 rounded-xl text-xs font-semibold text-rose-700 border-rose-200 hover:bg-rose-50"
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => openApproveModal(req)}
                          className="flex-1 min-w-[110px] h-9 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
                        >
                          Approve & Pay
                        </Button>
                      </>
                    )}

                    {perms.canCancel && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setCancellingRequest(req)}
                        className="h-9 px-3 rounded-xl text-xs font-semibold text-amber-700 border-amber-200 hover:bg-amber-50"
                      >
                        Cancel Request
                      </Button>
                    )}

                    {perms.canDelete && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDeletingRequest(req)}
                        className="h-9 w-9 p-0 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                        title="Delete Request"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SectionCard>

      {/* ALERT DIALOG: CONFIRM CANCEL REQUEST (STAFF) */}
      <AlertDialog open={Boolean(cancellingRequest)} onOpenChange={(open) => !open && setCancellingRequest(null)}>
        <AlertDialogContent className="rounded-2xl max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Cancel Payment Request?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to withdraw Voucher{" "}
              <strong className="font-mono text-slate-800">
                {cancellingRequest && generateVoucherNumber(cancellingRequest.id)}
              </strong>{" "}
              for {currencySymbol}{Number(cancellingRequest?.amount || 0).toLocaleString("en-IN")}?
              This action will mark the request as cancelled and notify management.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="rounded-xl text-xs font-semibold">Keep Request</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCancelRequest}
              className="rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
            >
              Yes, Cancel Request
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ALERT DIALOG: CONFIRM DELETE REQUEST (ADMIN) */}
      <AlertDialog open={Boolean(deletingRequest)} onOpenChange={(open) => !open && setDeletingRequest(null)}>
        <AlertDialogContent className="rounded-2xl max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-slate-900">
              Delete Payment Request Record?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete Voucher{" "}
              <strong className="font-mono text-slate-800">
                {deletingRequest && generateVoucherNumber(deletingRequest.id)}
              </strong>{" "}
              ({deletingRequest?.recipientName} • {currencySymbol}{Number(deletingRequest?.amount || 0).toLocaleString("en-IN")})?
              This action removes the record from the audit trail and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="rounded-xl text-xs font-semibold">Keep Record</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteRequest}
              className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
            >
              Permanently Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* MODAL 1: APPROVE & DISBURSE PAYOUT */}
      {approvingRequest && (
        <Dialog open={Boolean(approvingRequest)} onOpenChange={(open) => !open && setApprovingRequest(null)}>
          <DialogContent className="sm:max-w-[540px] rounded-2xl border border-slate-200 p-0 overflow-hidden w-[95vw] max-h-[90dvh] flex flex-col">
            <DialogHeader className="p-4 sm:p-6 bg-slate-900 text-white text-left shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  </div>
                  <div>
                    <DialogTitle className="text-base sm:text-lg font-bold">Approve & Settle Payout</DialogTitle>
                    <DialogDescription className="text-slate-300 text-xs mt-0.5">
                      Voucher {generateVoucherNumber(approvingRequest.id)} • Disburse to {approvingRequest.recipientName}
                    </DialogDescription>
                  </div>
                </div>
              </div>
            </DialogHeader>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 bg-white text-left">
              {/* Payee Summary Card */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">Payee Recipient</p>
                  <p className="text-sm font-bold text-slate-900 truncate">{approvingRequest.recipientName}</p>
                  <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">{approvingRequest.purpose}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[10px] uppercase font-bold text-slate-400">Requested</p>
                  <p className="text-base font-mono font-bold text-slate-900">
                    {currencySymbol}{Number(approvingRequest.amount || 0).toLocaleString("en-IN")}
                  </p>
                </div>
              </div>

              {/* Bill Attachment Preview (if any) */}
              {approvingRequest.attachmentUrl && (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={approvingRequest.attachmentUrl}
                      alt="Bill receipt"
                      className="h-10 w-10 object-cover rounded-lg border border-indigo-200 cursor-pointer"
                      onClick={() => setZoomedImage(approvingRequest.attachmentUrl)}
                    />
                    <div>
                      <p className="text-xs font-bold text-indigo-900">Bill Proof Attached</p>
                      <button
                        type="button"
                        onClick={() => setZoomedImage(approvingRequest.attachmentUrl)}
                        className="text-[11px] text-indigo-700 underline font-semibold flex items-center gap-1"
                      >
                        <Eye className="h-3 w-3" /> Click to Inspect Bill
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Full vs Partial Approval Toggle */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-slate-700">Approval Type</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDisbursementType("full");
                      setCustomApproveAmount(String(approvingRequest.amount || 0));
                    }}
                    className={cn(
                      "p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all",
                      disbursementType === "full"
                        ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    )}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Full Payout ({currencySymbol}{Number(approvingRequest.amount || 0).toLocaleString("en-IN")})
                  </button>

                  <button
                    type="button"
                    onClick={() => setDisbursementType("partial")}
                    className={cn(
                      "p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all",
                      disbursementType === "partial"
                        ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    )}
                  >
                    <Split className="h-4 w-4" /> Partial Payout
                  </button>
                </div>
              </div>

              {/* Custom Partial Amount Input */}
              {disbursementType === "partial" && (
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-amber-900">Amount to Disburse Now ({currencySymbol})</Label>
                    <span className="text-xs font-mono font-semibold text-amber-800">
                      Balance Due: {currencySymbol}
                      {Math.max(0, Number(approvingRequest.amount || 0) - Number(customApproveAmount || 0)).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <Input
                    type="number"
                    min="1"
                    max={approvingRequest.amount}
                    value={customApproveAmount}
                    onChange={(e) => setCustomApproveAmount(e.target.value)}
                    className="h-10 rounded-xl bg-white border-amber-300 font-mono font-bold text-sm"
                  />
                  <p className="text-[11px] text-amber-800">
                    The remaining balance will stay recorded as a payable commitment.
                  </p>
                </div>
              )}

              {/* Account and Payment Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Disburse From Account</Label>
                  <Select value={disbursementAccount} onValueChange={setDisbursementAccount}>
                    <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {DEFAULT_DISBURSEMENT_ACCOUNTS.map((acc) => (
                        <SelectItem key={acc} value={acc} className="text-xs">
                          {acc}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Actual Payment Mode</Label>
                  <Select value={actualPaymentMode} onValueChange={(val: any) => setActualPaymentMode(val)}>
                    <SelectTrigger className="h-10 rounded-xl border-slate-200 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {PAYMENT_MODES.map((mode) => (
                        <SelectItem key={mode} value={mode} className="text-xs">
                          {mode}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Instant UPI Deep Link Button (if applicable) */}
              {approvingRequest.recipientUpiId && upiPayLink && (
                <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                      <QrCode className="h-4 w-4 text-purple-700" /> Direct UPI Payout Ready
                    </p>
                    <p className="text-xs text-purple-700 font-mono truncate">{approvingRequest.recipientUpiId}</p>
                  </div>
                  <Button
                    type="button"
                    asChild
                    size="sm"
                    className="h-9 px-3.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold shrink-0 gap-1 shadow-xs"
                  >
                    <a href={upiPayLink} target="_blank" rel="noopener noreferrer">
                      Pay via UPI App <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              )}

              {/* Bank Reference / UTR Number */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Bank Reference / UTR Number (Optional Proof)
                </Label>
                <Input
                  placeholder="e.g. UPI/5049381920 or IMPS-992384"
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  className="h-10 rounded-xl border-slate-200 font-mono text-xs uppercase"
                />
              </div>

              {/* Approval Note */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Approval Instructions / Note</Label>
                <Input
                  placeholder="e.g. Settled via shop cashbox, bills verified"
                  value={approvalNote}
                  onChange={(e) => setApprovalNote(e.target.value)}
                  className="h-10 rounded-xl border-slate-200 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="p-3.5 sm:p-5 bg-slate-50 border-t border-slate-200 shrink-0 flex-col-reverse sm:flex-row gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setApprovingRequest(null)}
                className="h-11 rounded-xl text-xs font-semibold w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={submitApprovalAndDisburse}
                className="w-full sm:flex-1 h-11 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm"
              >
                Confirm Payout & Update Ledgers
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 2: REJECT WITH REASON */}
      {rejectingRequest && (
        <Dialog open={Boolean(rejectingRequest)} onOpenChange={(open) => !open && setRejectingRequest(null)}>
          <DialogContent className="sm:max-w-[460px] rounded-2xl border border-slate-200 p-4 sm:p-6 text-left w-[95vw] max-h-[90dvh] overflow-y-auto">
            <DialogHeader className="space-y-2">
              <div className="h-10 w-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <XCircle className="h-5 w-5" />
              </div>
              <DialogTitle className="text-lg font-bold text-slate-900">Decline Payment Request</DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Are you sure you want to decline this request of {currencySymbol}
                {Number(rejectingRequest.amount || 0).toLocaleString("en-IN")} for {rejectingRequest.recipientName}?
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2 py-3">
              <Label className="text-xs font-semibold text-slate-700">Reason for Rejection *</Label>
              <Textarea
                placeholder="e.g. Missing original bill, duplicate entry, out of current project budget..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="min-h-[90px] rounded-xl border-slate-200 text-xs"
              />
            </div>

            <DialogFooter className="flex-col-reverse sm:flex-row gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRejectingRequest(null)}
                className="h-10 rounded-xl text-xs font-semibold w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={submitRejection}
                className="h-10 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl w-full sm:w-auto"
              >
                Decline Request
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 3: VIEW & PRINT PAYMENT VOUCHER */}
      {viewingVoucher && (
        <Dialog open={Boolean(viewingVoucher)} onOpenChange={(open) => !open && setViewingVoucher(null)}>
          <DialogContent className="sm:max-w-[620px] rounded-2xl border border-slate-200 p-0 overflow-hidden w-[95vw] max-h-[92dvh] flex flex-col text-left">
            <div className="p-4 sm:p-6 bg-slate-900 text-white flex items-center justify-between shrink-0 print:bg-white print:text-black gap-2">
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block truncate">
                  {business?.name || "Biztrix OS"} • Payment Disbursement Voucher
                </span>
                <h3 className="text-lg sm:text-xl font-bold font-mono tracking-tight mt-0.5 truncate">
                  {generateVoucherNumber(viewingVoucher.id, viewingVoucher.createdAt?.toDate?.()?.toISOString())}
                </h3>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="h-9 px-3 sm:px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border-white/20 text-white text-xs font-bold gap-1.5 shrink-0"
              >
                <Printer className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Print</span> Voucher
              </Button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto flex-1 bg-white">
              {/* Voucher Top Details Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 sm:p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] block">Request Date</span>
                  <span className="font-semibold text-slate-900">
                    {viewingVoucher.createdAt?.toDate?.()?.toLocaleDateString("en-IN") || "Recently"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Status</span>
                  <span className={cn(
                    "font-bold capitalize",
                    viewingVoucher.status === "approved" ? "text-emerald-700" :
                    viewingVoucher.status === "partially_approved" ? "text-sky-700" :
                    viewingVoucher.status === "rejected" ? "text-rose-700" :
                    viewingVoucher.status === "cancelled" ? "text-slate-600" : "text-amber-700"
                  )}>
                    {viewingVoucher.status === "partially_approved"
                      ? "Partially Paid"
                      : viewingVoucher.status === "cancelled"
                      ? "Cancelled"
                      : viewingVoucher.status}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Category</span>
                  <span className="font-semibold text-slate-900">
                    {getRequestCategoryLabel(viewingVoucher.requestCategory)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Department</span>
                  <span className="font-semibold text-slate-900">{viewingVoucher.department || "General"}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Priority</span>
                  <span className="font-semibold text-slate-900 capitalize">{viewingVoucher.priority || "Normal"}</span>
                </div>
              </div>

              {/* Payee and Amount Highlight */}
              <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-400">Payee Recipient</span>
                  <p className="text-base font-bold text-slate-900">{viewingVoucher.recipientName}</p>
                  <p className="text-xs text-slate-500 capitalize">{viewingVoucher.recipientType?.replace("_", " ")}</p>
                  {viewingVoucher.recipientUpiId && (
                    <p className="text-xs font-mono text-purple-700">UPI: {viewingVoucher.recipientUpiId}</p>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-right shrink-0">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase block">Total Disbursed</span>
                  <span className="text-lg sm:text-xl font-bold font-mono text-emerald-900">
                    {currencySymbol}
                    {Number(viewingVoucher.approvedAmount ?? (viewingVoucher.status === "approved" ? viewingVoucher.amount : 0)).toLocaleString("en-IN")}
                  </span>
                  {viewingVoucher.status === "partially_approved" && (
                    <span className="text-[10px] font-semibold text-slate-600 block mt-0.5">
                      Remaining Due: {currencySymbol}{Number(viewingVoucher.remainingAmount || 0).toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
              </div>

              {/* Purpose & Banking Notes */}
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-slate-700">Reason / Statement:</p>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800">
                  {viewingVoucher.purpose}
                </div>
              </div>

              {/* Settlement Accounts Info */}
              {(viewingVoucher.disbursementAccount || viewingVoucher.utrNumber) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Payment Account</span>
                    <span className="font-semibold text-slate-900">{viewingVoucher.disbursementAccount || "Cash Counter"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Payment Mode</span>
                    <span className="font-semibold text-slate-900">{viewingVoucher.actualPaymentMode || viewingVoucher.preferredPaymentMode || "Cash"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">UTR / Ref No</span>
                    <span className="font-mono font-bold text-slate-900">{viewingVoucher.utrNumber || "-"}</span>
                  </div>
                </div>
              )}

              {/* Bill Attachment Image */}
              {viewingVoucher.attachmentUrl && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-slate-500" /> Attached Bill Proof
                  </span>
                  <div className="p-2 rounded-xl border border-slate-200 bg-slate-50 w-max">
                    <img
                      src={viewingVoucher.attachmentUrl}
                      alt="Bill Voucher"
                      onClick={() => setZoomedImage(viewingVoucher.attachmentUrl)}
                      className="max-h-40 max-w-full rounded-lg object-contain cursor-pointer hover:opacity-90"
                    />
                  </div>
                </div>
              )}

              {/* Rejection Note */}
              {viewingVoucher.rejectionReason && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                  <span className="font-bold flex items-center gap-1.5">
                    <XCircle className="h-4 w-4" /> Rejection Note:
                  </span>
                  <p>{viewingVoucher.rejectionReason}</p>
                </div>
              )}

              {/* Signatures Block for Print */}
              <div className="pt-8 grid grid-cols-3 gap-4 text-center text-xs text-slate-600 border-t border-slate-200">
                <div className="border-t border-slate-300 pt-2">
                  <p className="font-semibold text-slate-800">{viewingVoucher.requesterName}</p>
                  <span className="text-[10px] text-slate-400">Requester</span>
                </div>
                <div className="border-t border-slate-300 pt-2">
                  <p className="font-semibold text-slate-800">Accounts Desk</p>
                  <span className="text-[10px] text-slate-400">Verified By</span>
                </div>
                <div className="border-t border-slate-300 pt-2">
                  <p className="font-semibold text-slate-800">{viewingVoucher.processedByName || "Business Owner"}</p>
                  <span className="text-[10px] text-slate-400">Authorized Signatory</span>
                </div>
              </div>
            </div>

            <DialogFooter className="p-3.5 sm:p-4 bg-slate-50 border-t border-slate-200">
              <Button
                type="button"
                onClick={() => setViewingVoucher(null)}
                className="w-full sm:w-auto h-10 px-5 rounded-xl text-xs font-semibold bg-slate-900 text-white"
              >
                Close Voucher
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ZOOMED BILL MODAL */}
      {zoomedImage && (
        <Dialog open={Boolean(zoomedImage)} onOpenChange={() => setZoomedImage(null)}>
          <DialogContent className="sm:max-w-[700px] p-2 bg-black/90 border-0 rounded-2xl overflow-hidden flex flex-col items-center justify-center">
            <img src={zoomedImage} alt="Expanded bill proof" className="max-h-[85vh] max-w-full object-contain rounded-xl" />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setZoomedImage(null)}
              className="mt-2 text-xs font-bold rounded-xl"
            >
              Close Preview
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
