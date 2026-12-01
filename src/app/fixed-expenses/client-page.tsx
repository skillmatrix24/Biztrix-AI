"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { 
  Coins, 
  Plus, 
  Calendar, 
  TrendingUp, 
  Trash2, 
  Edit2, 
  MoreVertical,
  CheckCircle2,
  AlertCircle,
  AlertOctagon,
  Clock,
  ArrowRight,
  Filter,
  Search,
  Zap,
  Briefcase,
  Building2,
  Wifi,
  CreditCard,
  FileText,
  Notebook,
  Loader2,
  Flame,
  Target,
  ShieldAlert,
  RotateCcw,
  Receipt,
  Check,
  PauseCircle,
  PlayCircle,
  Bot,
  Landmark,
  Paperclip,
  Phone,
  ExternalLink,
  PieChart as PieChartIcon,
  CheckSquare,
  Square,
  Eye,
  Upload,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Tag,
  Layers,
  Settings,
  X,
  Download,
  FileSpreadsheet,
  Printer
} from "lucide-react";
import Link from "next/link";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip as RechartsTooltip } from "recharts";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { KpiStatCard, PageHeader, SectionCard } from "@/components/ui/editorial";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { fixedExpenses as initialExpenses, FixedExpense } from "@/lib/mock-db";
import { cn, getCurrencySymbol } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { 
  useFirestore, 
  addDocumentNonBlocking, 
  updateDocumentNonBlocking, 
  deleteDocumentNonBlocking, 
  useUser, 
  useDoc, 
  useCollection, 
  useMemoFirebase 
} from "@/firebase";
import { collection, serverTimestamp, doc, writeBatch } from "firebase/firestore";
import { useMarketplaceCatalog } from "@/hooks/use-marketplace-catalog";
import { evaluateCoreQuota } from "@/lib/marketplace-catalog";
import { CoreQuotaBanner } from "@/components/quota-upgrade-banner";
import { 
  advanceDueDate, 
  isPaidInCurrentCycle, 
  getExpenseLifecycle, 
  computeFixedOverheadAnalytics,
  computeCategoryBreakdown,
  getPendingAutoPostExpenses,
  resolveFixedExpenseCategories,
  DEFAULT_FIXED_EXPENSE_CATEGORIES,
  buildFixedExpensesCsv,
  type LifecycleStatus,
  type CategoryBreakdownItem
} from "@/lib/fixed-expenses";

const EXPENSE_CATEGORIES: string[] = DEFAULT_FIXED_EXPENSE_CATEGORIES;

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Rent: Building2,
  Electricity: Zap,
  Internet: Wifi,
  Salary: Briefcase,
  Subscription: CreditCard,
  Insurance: FileText,
  EMI: Coins,
  Other: Notebook,
};

const DEFAULT_BANK_ACCOUNTS = [
  "Primary Current A/c (HDFC)",
  "SBI Business Account",
  "ICICI Current A/c",
  "Cash Counter (गल्ला)",
  "Business UPI QR"
];

export default function FixedExpensesPage() {
  const firestore = useFirestore();
  const { user } = useUser();

  // Dynamic Business Resolution
  const userProfileRef = useMemoFirebase(() => 
    user?.uid ? doc(firestore, 'users', user.uid) : null
  , [firestore, user?.uid]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<any>(userProfileRef);
  const businessId = userProfile?.businessId;

  const businessRef = useMemoFirebase(() => 
    businessId ? doc(firestore, 'businesses', businessId) : null
  , [firestore, businessId]);
  const { data: business } = useDoc<any>(businessRef);

  // Real-time Firestore Collections
  const fixedExpensesQuery = useMemoFirebase(() => 
    businessId ? collection(firestore, 'businesses', businessId, 'fixed_expenses') : null
  , [firestore, businessId]);
  const { data: firestoreExpenses, isLoading: isExpensesLoading } = useCollection<FixedExpense>(fixedExpensesQuery);

  const vendorsQuery = useMemoFirebase(() => 
    businessId ? collection(firestore, 'businesses', businessId, 'vendors') : null
  , [firestore, businessId]);
  const { data: vendorsList } = useCollection<any>(vendorsQuery);

  // Local fallback storage for seamless offline / zero-data start
  const [localExpenses, setLocalExpenses] = useState<FixedExpense[]>(initialExpenses);

  // Unified expenses list: Firestore when populated, fallback to mock seed
  const expenses: FixedExpense[] = useMemo(() => {
    if (firestoreExpenses && firestoreExpenses.length > 0) {
      return firestoreExpenses;
    }
    return localExpenses;
  }, [firestoreExpenses, localExpenses]);

  const { limits } = useMarketplaceCatalog();
  const currencySymbol = getCurrencySymbol(business?.currency);

  // Quota & Filters
  const fixedExpenseQuota = useMemo(
    () => evaluateCoreQuota("fixed_expenses", expenses.length, { limits, business }),
    [expenses.length, limits, business]
  );

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<'all' | 'urgent' | 'pending' | 'paid' | 'paused'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [grossMarginPct, setGrossMarginPct] = useState<number>(25);
  const [showChartsSection, setShowChartsSection] = useState<boolean>(true);

  // Dialog Controls
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isBulkPayOpen, setIsBulkPayOpen] = useState(false);
  const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [payingExpense, setPayingExpense] = useState<FixedExpense | null>(null);
  const [editingExpense, setEditingExpense] = useState<FixedExpense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<FixedExpense | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; name: string; title: string } | null>(null);

  // Available categories resolved dynamically from Master Data (Firestore business.fixedExpenseCategories)
  const availableCategories = useMemo(() => {
    return resolveFixedExpenseCategories(business?.fixedExpenseCategories);
  }, [business?.fixedExpenseCategories]);

  const handleAddCategory = (newCat: string) => {
    const trimmed = newCat.trim();
    if (!trimmed) return;
    if (availableCategories.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
      toast({
        variant: "destructive",
        title: "Category Exists",
        description: `"${trimmed}" is already in your categories list.`
      });
      return;
    }
    const updated = [...availableCategories, trimmed];
    if (businessRef) {
      updateDocumentNonBlocking(businessRef, {
        fixedExpenseCategories: updated,
      });
    }
    setCategory(trimmed);
    if (editingExpense) {
      setEditingExpense({ ...editingExpense, category: trimmed });
    }
    setNewCategoryName("");
    toast({
      title: "Category Added",
      description: `"${trimmed}" added and synced with Master Data.`
    });
  };

  const handleRemoveCategory = (catToRemove: string) => {
    const updated = availableCategories.filter(c => c !== catToRemove);
    if (updated.length === 0) {
      toast({
        variant: "destructive",
        title: "Cannot Delete All",
        description: "At least one category must remain."
      });
      return;
    }
    if (businessRef) {
      updateDocumentNonBlocking(businessRef, {
        fixedExpenseCategories: updated,
      });
    }
    if (category === catToRemove) {
      setCategory(updated[0]);
    }
    if (editingExpense?.category === catToRemove) {
      setEditingExpense({ ...editingExpense, category: updated[0] });
    }
    toast({
      title: "Category Removed",
      description: `"${catToRemove}" removed from Master Data.`
    });
  };

  // Form State: Add New Expense
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string>("Rent");
  const [frequency, setFrequency] = useState<FixedExpense['frequency']>("Monthly");
  const [startDate, setStartDate] = useState("");
  const [dayOfMonth, setDayOfMonth] = useState<string>("");
  const [payeeName, setPayeeName] = useState("");
  const [payeePhone, setPayeePhone] = useState("");
  const [bankAccountName, setBankAccountName] = useState("Primary Current A/c (HDFC)");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [autoPost, setAutoPost] = useState(false);
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentName, setAttachmentName] = useState("");
  const [autoPostInitialPayment, setAutoPostInitialPayment] = useState(false);
  const [initialPaymentMode, setInitialPaymentMode] = useState<string>("Bank Transfer");

  // Form State: Single Pay Now Dialog
  const [payAmount, setPayAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState<string>("Bank Transfer");
  const [payBankAccount, setPayBankAccount] = useState("Primary Current A/c (HDFC)");
  const [paymentDate, setPaymentDate] = useState("");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [autoRecordCashbook, setAutoRecordCashbook] = useState(true);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);

  // Form State: Bulk Pay All Dues (1-Click Month Close)
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
  const [bulkPaymentMode, setBulkPaymentMode] = useState<string>("Bank Transfer");
  const [bulkBankAccount, setBulkBankAccount] = useState("Primary Current A/c (HDFC)");
  const [bulkPaymentDate, setBulkPaymentDate] = useState("");
  const [isSubmittingBulk, setIsSubmittingBulk] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    setStartDate(todayStr);
    setPaymentDate(todayStr);
    setBulkPaymentDate(todayStr);
  }, []);

  // Financial Analytics Calculations
  const today = useMemo(() => new Date(), []);

  const {
    totalMonthly,
    totalPaidThisMonth,
    totalPendingThisMonth,
    paidCount,
    pendingCount,
    overdueExpenses,
    dueSoonExpenses,
    activeCount: activeExpensesCount,
    pausedCount,
    dailyBurnRate,
    breakEvenDailySales
  } = useMemo(() => {
    return computeFixedOverheadAnalytics(expenses, grossMarginPct, today);
  }, [expenses, grossMarginPct, today]);

  // Feature 6: Category Breakdown Data for Pie Chart & Budget Bars
  const categoryBreakdown = useMemo(() => {
    return computeCategoryBreakdown(expenses);
  }, [expenses]);

  // Feature 4: Pending Overheads Eligible for Month Close
  const pendingDuesList = useMemo(() => {
    return expenses.filter(e => {
      if (e.status === 'Paused') return false;
      return !isPaidInCurrentCycle(e, today);
    });
  }, [expenses, today]);

  // Feature 4: Pending Overheads with Auto-Post Turned On
  const autoPostEligible = useMemo(() => {
    return getPendingAutoPostExpenses(expenses, today);
  }, [expenses, today]);

  // Paid progress percentage
  const paidPercent = useMemo(() => {
    if (totalMonthly === 0) return 100;
    return Math.min(100, Math.round((totalPaidThisMonth / totalMonthly) * 100));
  }, [totalPaidThisMonth, totalMonthly]);

  // Filtered List
  const filteredExpenses = useMemo(() => {
    return expenses.filter(e => {
      // Search term match
      const query = searchTerm.toLowerCase().trim();
      const matchesSearch = !query || 
        e.name.toLowerCase().includes(query) || 
        e.category.toLowerCase().includes(query) ||
        (e.payeeName && e.payeeName.toLowerCase().includes(query)) ||
        (e.payeePhone && e.payeePhone.includes(query)) ||
        (e.bankAccountName && e.bankAccountName.toLowerCase().includes(query)) ||
        (e.referenceNo && e.referenceNo.toLowerCase().includes(query)) ||
        (e.notes && e.notes.toLowerCase().includes(query));

      if (!matchesSearch) return false;

      // Category filter
      if (selectedCategory !== 'all' && e.category !== selectedCategory) {
        return false;
      }

      // Status filter
      const lifecycle = getExpenseLifecycle(e, today);
      if (statusFilter === 'urgent') {
        return lifecycle.status === 'overdue' || lifecycle.status === 'due_soon';
      }
      if (statusFilter === 'pending') {
        return lifecycle.status === 'overdue' || lifecycle.status === 'due_soon' || lifecycle.status === 'scheduled';
      }
      if (statusFilter === 'paid') {
        return lifecycle.status === 'paid';
      }
      if (statusFilter === 'paused') {
        return e.status === 'Paused';
      }

      return true;
    });
  }, [expenses, searchTerm, selectedCategory, statusFilter, today]);

  // When Pay Expense Dialog opens, pre-fill values
  const handleOpenPayDialog = (exp: FixedExpense) => {
    setPayingExpense(exp);
    setPayAmount(String(exp.amount));
    setPaymentMode(exp.lastPaymentMode || "Bank Transfer");
    setPayBankAccount(exp.bankAccountName || "Primary Current A/c (HDFC)");
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPayReference(exp.referenceNo || "");
    setPayNotes(`Paid ${exp.name} for ${new Date().toLocaleString('default', { month: 'short', year: 'numeric' })}`);
    setAutoRecordCashbook(true);
  };

  // When 1-Click Month Close opens, select all pending dues
  const handleOpenBulkPay = () => {
    setBulkSelectedIds(pendingDuesList.map(e => e.id));
    setBulkPaymentDate(new Date().toISOString().split('T')[0]);
    setIsBulkPayOpen(true);
  };

  // Handle Receipt Upload (convert to Data URL for instant in-browser persistence)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, isEdit = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast({ variant: "destructive", title: "File Too Large", description: "Receipt/Agreement should be under 2MB." });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (isEdit && editingExpense) {
        setEditingExpense({
          ...editingExpense,
          attachmentUrl: result,
          attachmentName: file.name
        });
      } else {
        setAttachmentUrl(result);
        setAttachmentName(file.name);
      }
      toast({ title: "Document Attached", description: `${file.name} ready to save.` });
    };
    reader.readAsDataURL(file);
  };

  // Feature 4: ACTION - 1-Click Month Close (Bulk Pay All Dues)
  const handleExecuteBulkPay = async () => {
    const targetExpenses = pendingDuesList.filter(e => bulkSelectedIds.includes(e.id));
    if (targetExpenses.length === 0) {
      toast({ variant: "destructive", title: "No Overheads Selected", description: "Select at least one overhead to pay." });
      return;
    }

    setIsSubmittingBulk(true);
    try {
      const todayIso = bulkPaymentDate || new Date().toISOString().split('T')[0];

      for (const exp of targetExpenses) {
        const newNextDue = advanceDueDate(exp.nextDueDate || todayIso, exp.frequency);

        // 1. Post Debit to Cashbook
        if (businessId) {
          const cashbookRef = collection(firestore, 'businesses', businessId, 'cashbook');
          addDocumentNonBlocking(cashbookRef, {
            businessId,
            type: 'debit',
            amount: exp.amount,
            particulars: `Fixed Overhead (Bulk Close): ${exp.name} [${exp.bankAccountName || bulkBankAccount}]`,
            category: exp.category,
            paymentMode: bulkPaymentMode,
            bankAccount: exp.bankAccountName || bulkBankAccount,
            referenceNo: exp.referenceNo || 'BULK_MONTH_CLOSE',
            source: 'fixed_overhead_bulk',
            fixedExpenseId: exp.id,
            entryBy: userProfile?.name || 'Owner/Admin (Month Close)',
            date: todayIso,
            createdAt: serverTimestamp()
          });

          // 2. Update Fixed Expense Doc
          const expDocRef = doc(firestore, 'businesses', businessId, 'fixed_expenses', exp.id);
          updateDocumentNonBlocking(expDocRef, {
            lastPaidDate: todayIso,
            lastPaidAmount: exp.amount,
            lastPaymentMode: bulkPaymentMode,
            nextDueDate: newNextDue,
            updatedAt: serverTimestamp()
          });
        }
      }

      // 3. Update Local State
      setLocalExpenses(prev => prev.map(exp => {
        if (bulkSelectedIds.includes(exp.id)) {
          return {
            ...exp,
            lastPaidDate: todayIso,
            lastPaidAmount: exp.amount,
            lastPaymentMode: bulkPaymentMode,
            nextDueDate: advanceDueDate(exp.nextDueDate || todayIso, exp.frequency)
          };
        }
        return exp;
      }));

      const totalPaidSum = targetExpenses.reduce((s, e) => s + e.amount, 0);
      toast({
        title: "🎉 1-Click Month Close Successful!",
        description: `${targetExpenses.length} recurring overheads (${currencySymbol}${totalPaidSum.toLocaleString('en-IN')}) cleared & posted to Cashbook.`,
      });

      setIsBulkPayOpen(false);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Bulk Payment Error", description: err?.message || "Failed to complete month close." });
    } finally {
      setIsSubmittingBulk(false);
    }
  };

  // Feature 4: ACTION - Auto-Post Toggle in Row
  const handleToggleAutoPost = (exp: FixedExpense, e: React.MouseEvent) => {
    e.stopPropagation();
    const newAutoPost = !exp.autoPost;
    if (businessId) {
      const expDocRef = doc(firestore, 'businesses', businessId, 'fixed_expenses', exp.id);
      updateDocumentNonBlocking(expDocRef, {
        autoPost: newAutoPost,
        updatedAt: serverTimestamp()
      });
    }
    setLocalExpenses(prev => prev.map(item => item.id === exp.id ? { ...item, autoPost: newAutoPost } : item));
    toast({
      title: newAutoPost ? "🤖 Auto-Post Enabled" : "Manual Posting Set",
      description: newAutoPost 
        ? `${exp.name} will be automatically flagged and processed for monthly cashbook debit.`
        : `${exp.name} will require manual payment confirmation.`
    });
  };

  // ACTION: Add Recurring Overhead
  const handleAddExpense = () => {
    if (fixedExpenseQuota.isReached) {
      toast({
        variant: "destructive",
        title: "Fixed Expense Quota Reached",
        description: `Your plan allows up to ${fixedExpenseQuota.limit} recurring overheads. Upgrade in Marketplace for unlimited entries.`,
      });
      return;
    }
    if (!name || !amount) {
      toast({ variant: "destructive", title: "Missing Required Fields", description: "Please enter expense title and amount." });
      return;
    }

    const numericAmount = parseFloat(amount);
    if (isNaN(numericAmount) || numericAmount <= 0) {
      toast({ variant: "destructive", title: "Invalid Amount", description: "Please enter a valid positive number." });
      return;
    }

    // Determine initial next due date
    const start = startDate || new Date().toISOString().split('T')[0];
    const initialDue = advanceDueDate(start, frequency);

    const newExpenseData: FixedExpense = {
      id: `fe_${Date.now()}`,
      tenantId: businessId || 'default_tenant',
      name: name.trim(),
      amount: numericAmount,
      category,
      frequency,
      startDate: start,
      nextDueDate: autoPostInitialPayment ? advanceDueDate(initialDue, frequency) : initialDue,
      status: 'Active',
      payeeName: payeeName.trim() || undefined,
      payeePhone: payeePhone.trim() || undefined,
      bankAccountName: bankAccountName.trim() || undefined,
      referenceNo: referenceNo.trim() || undefined,
      dayOfMonth: dayOfMonth ? parseInt(dayOfMonth) : undefined,
      notes: notes.trim() || undefined,
      autoPost,
      attachmentUrl: attachmentUrl || undefined,
      attachmentName: attachmentName || undefined,
      lastPaidDate: autoPostInitialPayment ? start : undefined,
      lastPaidAmount: autoPostInitialPayment ? numericAmount : undefined,
      lastPaymentMode: autoPostInitialPayment ? initialPaymentMode : undefined,
    };

    // Save to Firestore if businessId is active
    if (businessId) {
      const fixedRef = collection(firestore, 'businesses', businessId, 'fixed_expenses');
      addDocumentNonBlocking(fixedRef, {
        ...newExpenseData,
        businessId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Auto-post initial payment to Cashbook if checked
      if (autoPostInitialPayment) {
        const cashbookRef = collection(firestore, 'businesses', businessId, 'cashbook');
        addDocumentNonBlocking(cashbookRef, {
          businessId,
          type: 'debit',
          amount: numericAmount,
          particulars: `Fixed Overhead: ${name.trim()} (${category}) [${bankAccountName}]`,
          category: category,
          paymentMode: initialPaymentMode,
          bankAccount: bankAccountName,
          referenceNo: referenceNo.trim() || '',
          source: 'fixed_overhead',
          entryBy: userProfile?.name || 'System (Fixed Expense)',
          date: start,
          createdAt: serverTimestamp()
        });
      }
    }

    // Update local state for instant responsiveness
    setLocalExpenses([newExpenseData, ...localExpenses]);
    setIsAddOpen(false);
    resetAddForm();

    toast({ 
      title: "Recurring Overhead Added", 
      description: autoPostInitialPayment 
        ? `${name} added and initial payment of ${currencySymbol}${numericAmount} posted to Cashbook.`
        : `${name} scheduled with next due on ${newExpenseData.nextDueDate}.`
    });
  };

  const resetAddForm = () => {
    setName("");
    setAmount("");
    setCategory("Rent");
    setFrequency("Monthly");
    setStartDate(new Date().toISOString().split('T')[0]);
    setDayOfMonth("");
    setPayeeName("");
    setPayeePhone("");
    setBankAccountName("Primary Current A/c (HDFC)");
    setReferenceNo("");
    setNotes("");
    setAutoPost(false);
    setAttachmentUrl("");
    setAttachmentName("");
    setAutoPostInitialPayment(false);
    setInitialPaymentMode("Bank Transfer");
  };

  // ACTION: Record Payment & Auto-Post to Cashbook
  const handleConfirmPayment = async () => {
    if (!payingExpense) return;
    const payNum = parseFloat(payAmount);
    if (isNaN(payNum) || payNum <= 0) {
      toast({ variant: "destructive", title: "Invalid Amount", description: "Please enter a valid payment amount." });
      return;
    }

    setIsSubmittingPayment(true);
    try {
      const newNextDue = advanceDueDate(payingExpense.nextDueDate || paymentDate, payingExpense.frequency);

      // 1. Post to Cashbook if enabled
      if (autoRecordCashbook && businessId) {
        const cashbookRef = collection(firestore, 'businesses', businessId, 'cashbook');
        addDocumentNonBlocking(cashbookRef, {
          businessId,
          type: 'debit',
          amount: payNum,
          particulars: `Fixed Overhead: ${payingExpense.name} [${payBankAccount}]${payReference ? ` (Ref: ${payReference})` : ''}`,
          category: payingExpense.category,
          paymentMode: paymentMode,
          bankAccount: payBankAccount,
          referenceNo: payReference.trim() || '',
          notes: payNotes.trim() || '',
          source: 'fixed_overhead',
          fixedExpenseId: payingExpense.id,
          entryBy: userProfile?.name || 'Owner/Admin',
          date: paymentDate,
          createdAt: serverTimestamp()
        });
      }

      // 2. Update Overhead Doc in Firestore
      if (businessId) {
        const expDocRef = doc(firestore, 'businesses', businessId, 'fixed_expenses', payingExpense.id);
        updateDocumentNonBlocking(expDocRef, {
          lastPaidDate: paymentDate,
          lastPaidAmount: payNum,
          lastPaymentMode: paymentMode,
          bankAccountName: payBankAccount,
          referenceNo: payReference.trim() || payingExpense.referenceNo || '',
          nextDueDate: newNextDue,
          updatedAt: serverTimestamp()
        });
      }

      // 3. Update local state
      setLocalExpenses(prev => prev.map(exp => {
        if (exp.id === payingExpense.id) {
          return {
            ...exp,
            lastPaidDate: paymentDate,
            lastPaidAmount: payNum,
            lastPaymentMode: paymentMode,
            bankAccountName: payBankAccount,
            referenceNo: payReference.trim() || exp.referenceNo,
            nextDueDate: newNextDue
          };
        }
        return exp;
      }));

      toast({
        title: "Payment Recorded Successfully",
        description: `${payingExpense.name} paid (${currencySymbol}${payNum.toLocaleString('en-IN')}) from ${payBankAccount}. Next due set to ${newNextDue}.`,
      });
      setPayingExpense(null);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Payment Failed", description: err?.message || "Failed to record payment." });
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // ACTION: Toggle Pause / Resume
  const handleToggleStatus = (exp: FixedExpense) => {
    const newStatus: FixedExpense['status'] = exp.status === 'Active' ? 'Paused' : 'Active';
    if (businessId) {
      const expDocRef = doc(firestore, 'businesses', businessId, 'fixed_expenses', exp.id);
      updateDocumentNonBlocking(expDocRef, {
        status: newStatus,
        updatedAt: serverTimestamp()
      });
    }
    setLocalExpenses(prev => prev.map(item => item.id === exp.id ? { ...item, status: newStatus } : item));
    toast({
      title: newStatus === 'Active' ? "Overhead Resumed" : "Overhead Paused",
      description: `${exp.name} is now ${newStatus.toLowerCase()}.`
    });
  };

  // ACTION: Delete Overhead
  const handleConfirmDelete = () => {
    if (!deletingExpense) return;
    if (businessId) {
      const expDocRef = doc(firestore, 'businesses', businessId, 'fixed_expenses', deletingExpense.id);
      deleteDocumentNonBlocking(expDocRef);
    }
    setLocalExpenses(prev => prev.filter(item => item.id !== deletingExpense.id));
    toast({
      title: "Overhead Removed",
      description: `${deletingExpense.name} has been removed from recurring commitments.`
    });
    setDeletingExpense(null);
  };

  // ACTION: Edit Overhead
  const handleUpdateExpense = () => {
    if (!editingExpense) return;
    if (!editingExpense.name || !editingExpense.amount) {
      toast({ variant: "destructive", title: "Error", description: "Name and Amount are required." });
      return;
    }

    if (businessId) {
      const expDocRef = doc(firestore, 'businesses', businessId, 'fixed_expenses', editingExpense.id);
      updateDocumentNonBlocking(expDocRef, {
        name: editingExpense.name.trim(),
        amount: Number(editingExpense.amount),
        category: editingExpense.category,
        frequency: editingExpense.frequency,
        payeeName: editingExpense.payeeName?.trim() || '',
        payeePhone: editingExpense.payeePhone?.trim() || '',
        bankAccountName: editingExpense.bankAccountName || '',
        referenceNo: editingExpense.referenceNo?.trim() || '',
        nextDueDate: editingExpense.nextDueDate,
        autoPost: Boolean(editingExpense.autoPost),
        attachmentUrl: editingExpense.attachmentUrl || '',
        attachmentName: editingExpense.attachmentName || '',
        notes: editingExpense.notes?.trim() || '',
        updatedAt: serverTimestamp()
      });
    }

    setLocalExpenses(prev => prev.map(item => item.id === editingExpense.id ? editingExpense : item));
    toast({ title: "Overhead Updated", description: `${editingExpense.name} details saved.` });
    setEditingExpense(null);
  };

  // ACTION: Export Fixed Overheads to CSV
  const handleExportCSV = (mode: 'filtered' | 'all' = 'filtered') => {
    const listToExport = mode === 'filtered' 
      ? (filteredExpenses.length > 0 ? filteredExpenses : expenses)
      : expenses;

    if (!listToExport || listToExport.length === 0) {
      toast({
        variant: "destructive",
        title: "No Commitments to Export",
        description: "There are no overhead commitments to export."
      });
      return;
    }

    try {
      const csvString = buildFixedExpensesCsv(listToExport, currencySymbol, today);
      const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const todayStr = new Date().toISOString().split("T")[0];
      const safeBizName = (business?.businessName || "business").toLowerCase().replace(/[^a-z0-9]/g, "_");
      link.href = url;
      link.setAttribute("download", `fixed_overheads_${safeBizName}_${todayStr}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast({
        title: "Export Successful",
        description: `Exported ${listToExport.length} overhead commitment(s) to CSV.`
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Export Failed",
        description: "Failed to generate CSV export file."
      });
    }
  };

  // ACTION: Print Overhead Commitments Schedule
  const handlePrintSchedule = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  if (isProfileLoading || isExpensesLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs text-slate-500 font-medium">Loading recurring overheads...</p>
      </div>
    );
  }

  const bulkTotalSelected = pendingDuesList
    .filter(e => bulkSelectedIds.includes(e.id))
    .reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="space-y-6 pb-20 text-left">
      <CoreQuotaBanner quota={fixedExpenseQuota} />

      {/* Page Header with 1-Click Month Close */}
      <PageHeader
        breadcrumb="Back Office / Fixed Expenses & Overheads"
        title="Fixed Overheads"
        description="Automate recurring shop rent, electricity, fiber, salaries, EMIs, and monitor daily break-even costs."
        icon={Coins}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {/* Feature 4: 1-Click Month Close / Bulk Pay All Dues */}
            {pendingDuesList.length > 0 && (
              <Button
                onClick={handleOpenBulkPay}
                className="h-10 px-4 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
              >
                <Sparkles className="mr-1.5 h-4 w-4 text-amber-200" />
                1-Click Month Close ({pendingDuesList.length})
              </Button>
            )}

            {/* Add Overhead Button */}
            <Button 
              onClick={() => setIsAddOpen(true)}
              disabled={fixedExpenseQuota.isReached} 
              className="h-10 px-4 text-xs font-semibold rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
            >
              <Plus className="mr-1.5 h-4 w-4" /> Add Recurring Overhead
            </Button>
          </div>
        }
      />

      {/* Feature 4: Auto-Posting Alert Banner if active items pending */}
      {autoPostEligible.length > 0 && (
        <div className="rounded-2xl border border-sky-300 bg-sky-50/70 p-4 text-sky-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                <span>🤖 Auto-Posting Ready:</span>
                <span className="font-semibold text-sky-800">{autoPostEligible.length} overhead(s) configured for auto-posting</span>
              </p>
              <p className="text-[11px] text-sky-700">
                Total auto-payable commitments: <strong className="font-mono">{currencySymbol}{autoPostEligible.reduce((s, e) => s + e.amount, 0).toLocaleString('en-IN')}</strong>. Use 1-Click Month Close to execute in bulk.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={handleOpenBulkPay}
            className="h-8 text-xs font-semibold rounded-xl bg-sky-700 hover:bg-sky-800 text-white"
          >
            Review &amp; Auto-Post All
          </Button>
        </div>
      )}

      {/* Alert Banner: Overdue Bills */}
      {overdueExpenses.length > 0 && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50/70 p-4 sm:p-5 text-rose-950 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm animate-pulse">
                <AlertOctagon className="h-5 w-5" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold tracking-tight text-rose-900">
                    Action Required: {overdueExpenses.length} Recurring Bill(s) Overdue
                  </span>
                  <Badge variant="destructive" className="h-5 px-2 text-[10px] font-bold">
                    Past Due Date
                  </Badge>
                </div>
                <p className="text-xs text-rose-700">
                  Total pending overdue amount: <strong className="font-mono">{currencySymbol}{overdueExpenses.reduce((s, e) => s + e.amount, 0).toLocaleString('en-IN')}</strong>. Pay promptly to prevent late fees or service interruption.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {overdueExpenses.slice(0, 2).map((exp) => (
                <Button 
                  key={exp.id} 
                  size="sm" 
                  variant="outline"
                  onClick={() => handleOpenPayDialog(exp)}
                  className="h-8 text-xs font-semibold rounded-xl border-rose-300 bg-white hover:bg-rose-100 text-rose-800"
                >
                  <Receipt className="h-3.5 w-3.5 mr-1 text-rose-600" />
                  Pay {exp.name} ({currencySymbol}{exp.amount.toLocaleString('en-IN')})
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4 Financial Intelligence KPI Cards */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Normalized Monthly Budget */}
        <KpiStatCard
          label="Total Monthly Overhead"
          value={`${currencySymbol}${Math.round(totalMonthly).toLocaleString("en-IN")}`}
          subtext={`${activeExpensesCount} active recurring commitments`}
          tone="dark"
          icon={Coins}
        />

        {/* KPI 2: Paid vs Pending This Month */}
        <div className="rounded-2xl border border-slate-300 bg-white p-4 sm:p-5 text-left space-y-2 transition-all duration-200 min-w-0 overflow-hidden shadow-xs hover:border-slate-400">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <p className="text-xs font-semibold leading-snug text-slate-600">
              Paid vs Pending (This Month)
            </p>
            <div className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border bg-emerald-100/80 text-emerald-800 border-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>

          <div className="text-lg sm:text-xl xl:text-2xl font-bold tracking-tight tabular-nums font-mono text-slate-900 leading-tight">
            {currencySymbol}{totalPaidThisMonth.toLocaleString("en-IN")}
            <span className="text-xs font-medium text-slate-400 ml-1.5 font-sans">
              / {currencySymbol}{totalMonthly.toLocaleString("en-IN")}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1">
            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
              <div 
                className={cn("h-full rounded-full transition-all duration-500", paidPercent === 100 ? "bg-emerald-500" : "bg-primary")}
                style={{ width: `${paidPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span className="font-semibold text-emerald-700">{paidPercent}% Paid ({paidCount})</span>
              <span>{pendingCount} Pending ({currencySymbol}{totalPendingThisMonth.toLocaleString("en-IN")})</span>
            </div>
          </div>
        </div>

        {/* KPI 3: Daily Burn Rate */}
        <KpiStatCard
          label="Daily Fixed Burn Rate"
          value={`${currencySymbol}${dailyBurnRate.toLocaleString("en-IN")}/day`}
          subtext="दुकान खुलते ही हर दिन इतना ख़र्च तय है (बिना किसी बिक्री के)"
          tone="warning"
          icon={Flame}
        />

        {/* KPI 4: Daily Break-Even Target */}
        <div className="rounded-2xl border border-slate-300 bg-white p-4 sm:p-5 text-left space-y-2 transition-all duration-200 min-w-0 overflow-hidden shadow-xs hover:border-slate-400">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div>
              <p className="text-xs font-semibold leading-snug text-slate-600">
                Daily Break-Even Target
              </p>
              <p className="text-[10px] text-slate-400">न्यूनतम दैनिक बिक्री लक्ष्य</p>
            </div>
            <div className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border bg-blue-100/80 text-blue-800 border-blue-200">
              <Target className="h-4 w-4" />
            </div>
          </div>

          <div className="text-lg sm:text-xl xl:text-2xl font-bold tracking-tight tabular-nums font-mono text-slate-900 leading-tight">
            {currencySymbol}{breakEvenDailySales.toLocaleString("en-IN")}
            <span className="text-xs font-normal text-slate-500 font-sans ml-1">/दिन</span>
          </div>

          {/* Margin Selector Pills */}
          <div className="pt-1 flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-slate-500 font-medium">Margin:</span>
            {[15, 20, 25, 30, 40].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setGrossMarginPct(m)}
                className={cn(
                  "px-1.5 py-0.5 rounded text-[10px] font-semibold transition tabular-nums",
                  grossMarginPct === m 
                    ? "bg-slate-900 text-white shadow-xs" 
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                )}
              >
                {m}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Feature 6: Category Breakdown & Budget Distribution (Pie Chart + Visual Bars) */}
      <SectionCard
        title="Category Budget Breakdown (खर्चों का पाई-चार्ट व बजट)"
        description="Visual allocation of monthly fixed overhead commitments across facility, utilities, staff, and tech."
        headerRight={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowChartsSection(!showChartsSection)}
            className="h-8 text-xs text-slate-600"
          >
            {showChartsSection ? <ChevronUp className="h-4 w-4 mr-1" /> : <ChevronDown className="h-4 w-4 mr-1" />}
            {showChartsSection ? "Collapse Visuals" : "Show Visuals"}
          </Button>
        }
      >
        {showChartsSection && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center p-2">
            {/* Left: Recharts Donut Pie Chart */}
            <div className="lg:col-span-5 h-[220px] flex flex-col items-center justify-center relative">
              {categoryBreakdown.length === 0 ? (
                <div className="text-center text-xs text-slate-400">No active commitments to display</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={3}
                      dataKey="amount"
                      nameKey="name"
                    >
                      {categoryBreakdown.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip 
                      formatter={(val: number) => [`${currencySymbol}${Number(val).toLocaleString('en-IN')}`, 'Monthly Outflow']}
                      contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}
              {totalMonthly > 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                  <span className="text-[10px] uppercase font-semibold text-slate-400">Monthly</span>
                  <span className="text-sm font-bold font-mono text-slate-900">
                    {currencySymbol}{Math.round(totalMonthly).toLocaleString('en-IN')}
                  </span>
                </div>
              )}
            </div>

            {/* Right: Allocation Bars & Category Breakdown Items */}
            <div className="lg:col-span-7 space-y-3">
              {categoryBreakdown.map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="font-semibold text-slate-900">{item.name}</span>
                      <span className="text-[11px] text-slate-500">({item.hindiLabel})</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-xs font-bold text-slate-900">
                        {currencySymbol}{item.amount.toLocaleString('en-IN')}/mo
                      </span>
                      <Badge variant="outline" className="text-[10px] h-5 px-1.5 font-bold">
                        {item.percentage}%
                      </Badge>
                    </div>
                  </div>
                  {/* Progress Bar */}
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div 
                      className="h-full rounded-full transition-all duration-500" 
                      style={{ width: `${item.percentage}%`, backgroundColor: item.color }} 
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </SectionCard>

      {/* Main Section: Recurring Overheads Table */}
      <SectionCard
        title="Recurring Commitments & Overheads"
        description="Filter by payment status or category, pay with 1-click auto-cashbook posting."
        bodyClassName="p-0"
        headerRight={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            {/* Search */}
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Search bills, payees, banks, ref #..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-9 rounded-xl bg-slate-50 border-slate-200 text-xs w-full"
              />
            </div>

            {/* Export Dropdown Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-xl border-slate-200 bg-white text-xs font-semibold gap-1.5 shrink-0 text-slate-700 hover:bg-slate-50 shadow-xs"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" />
                  <span>Export</span>
                  <ChevronDown className="h-3 w-3 text-slate-400" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-xl text-xs bg-white shadow-lg border border-slate-200">
                <DropdownMenuLabel className="text-[11px] text-slate-500 font-medium">
                  Export Commitments ({filteredExpenses.length})
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => handleExportCSV('filtered')} className="gap-2.5 cursor-pointer py-2">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div className="flex flex-col text-left">
                    <span className="font-semibold text-slate-900">Export CSV (Current View)</span>
                    <span className="text-[10px] text-slate-500">{filteredExpenses.length} filtered records</span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExportCSV('all')} className="gap-2.5 cursor-pointer py-2">
                  <Download className="h-4 w-4 text-slate-600 shrink-0" />
                  <div className="flex flex-col text-left">
                    <span className="font-semibold text-slate-900">Export All ({expenses.length})</span>
                    <span className="text-[10px] text-slate-500">All recurring commitments</span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handlePrintSchedule} className="gap-2.5 cursor-pointer py-2">
                  <Printer className="h-4 w-4 text-blue-600 shrink-0" />
                  <div className="flex flex-col text-left">
                    <span className="font-semibold text-slate-900">Print / PDF Schedule</span>
                    <span className="text-[10px] text-slate-500">Standard printable register</span>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      >
        {/* Filter Toolbar: Status Tabs & Category Pills */}
        <div className="border-b border-slate-200 p-3 sm:px-6 bg-slate-50/50 space-y-3">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              onClick={() => setStatusFilter('all')}
              className={cn(
                "px-3 py-1.5 rounded-xl font-semibold transition shrink-0",
                statusFilter === 'all' 
                  ? "bg-slate-900 text-white shadow-xs" 
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              )}
            >
              All Commitments ({expenses.length})
            </button>
            <button
              onClick={() => setStatusFilter('urgent')}
              className={cn(
                "px-3 py-1.5 rounded-xl font-semibold transition shrink-0 flex items-center gap-1.5",
                statusFilter === 'urgent' 
                  ? "bg-rose-600 text-white shadow-xs" 
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700"
              )}
            >
              <AlertCircle className="h-3.5 w-3.5" />
              Needs Action ({overdueExpenses.length + dueSoonExpenses.length})
            </button>
            <button
              onClick={() => setStatusFilter('pending')}
              className={cn(
                "px-3 py-1.5 rounded-xl font-semibold transition shrink-0",
                statusFilter === 'pending' 
                  ? "bg-amber-600 text-white shadow-xs" 
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              )}
            >
              Pending this Month ({pendingCount})
            </button>
            <button
              onClick={() => setStatusFilter('paid')}
              className={cn(
                "px-3 py-1.5 rounded-xl font-semibold transition shrink-0 flex items-center gap-1.5",
                statusFilter === 'paid' 
                  ? "bg-emerald-600 text-white shadow-xs" 
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
              )}
            >
              <Check className="h-3.5 w-3.5" />
              Paid this Month ({paidCount})
            </button>
            {pausedCount > 0 && (
              <button
                onClick={() => setStatusFilter('paused')}
                className={cn(
                  "px-3 py-1.5 rounded-xl font-semibold transition shrink-0",
                  statusFilter === 'paused' 
                    ? "bg-slate-700 text-white shadow-xs" 
                    : "bg-white border border-slate-200 text-slate-500 hover:bg-slate-100"
                )}
              >
                Paused ({pausedCount})
              </button>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs pt-1">
            <span className="text-[11px] font-medium text-slate-400 mr-1 shrink-0">Category:</span>
            <button
              onClick={() => setSelectedCategory('all')}
              className={cn(
                "px-2.5 py-1 rounded-lg text-xs font-medium transition shrink-0",
                selectedCategory === 'all' 
                  ? "bg-slate-200 text-slate-900 font-semibold" 
                  : "text-slate-600 hover:bg-slate-100"
              )}
            >
              All Categories
            </button>
            {availableCategories.map((cat) => {
              const Icon = CATEGORY_ICONS[cat] || Coins;
              const count = expenses.filter(e => e.category === cat).length;
              if (count === 0) return null;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-medium transition shrink-0 flex items-center gap-1",
                    selectedCategory === cat 
                      ? "bg-slate-200 text-slate-900 font-semibold" 
                      : "text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <Icon className="h-3 w-3 text-slate-500" />
                  {cat} ({count})
                </button>
              );
            })}
            <button
              onClick={() => setIsManageCategoriesOpen(true)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-primary hover:bg-primary/5 transition shrink-0 flex items-center gap-1 border border-primary/20 ml-auto"
              title="Manage Categories in Master Data"
            >
              <Tag className="h-3 w-3" />
              <span>Manage Categories</span>
            </button>
          </div>
        </div>

        {/* Expenses Table */}
        <Table className="min-w-[840px]">
          <TableHeader>
            <TableRow className="bg-slate-50/80">
              <TableHead className="pl-6 py-3 text-xs font-semibold text-slate-700">Expense, Payee &amp; Bank</TableHead>
              <TableHead className="text-xs font-semibold text-slate-700">Category &amp; Cycle</TableHead>
              <TableHead className="text-right text-xs font-semibold text-slate-700">Amount / Impact</TableHead>
              <TableHead className="text-center text-xs font-semibold text-slate-700">Auto-Post 🤖</TableHead>
              <TableHead className="text-center text-xs font-semibold text-slate-700">Current Status</TableHead>
              <TableHead className="text-right text-xs font-semibold text-slate-700">Due / Paid Date</TableHead>
              <TableHead className="text-right pr-6 text-xs font-semibold text-slate-700">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredExpenses.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-44 text-center text-sm text-slate-500">
                  <div className="flex flex-col items-center justify-center space-y-2">
                    <Coins className="h-8 w-8 text-slate-300" />
                    <p className="font-semibold text-slate-700">No recurring overheads match your filters.</p>
                    <p className="text-xs text-slate-400">Clear search term or add a new recurring expense.</p>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => { setSearchTerm(''); setStatusFilter('all'); setSelectedCategory('all'); }}
                      className="mt-2 text-xs rounded-xl"
                    >
                      Clear Filters
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredExpenses.map((exp) => {
                const lifecycle = getExpenseLifecycle(exp, today);
                const CategoryIcon = CATEGORY_ICONS[exp.category] || Coins;
                const isPaid = lifecycle.status === 'paid';
                const isOverdue = lifecycle.status === 'overdue';
                const isDueSoon = lifecycle.status === 'due_soon';

                return (
                  <TableRow key={exp.id} className={cn("hover:bg-slate-50/80 transition", exp.status === 'Paused' && "opacity-60")}>
                    {/* Column 1: Expense, Payee & Bank (Feature 5) */}
                    <TableCell className="pl-6 py-3.5">
                      <div className="flex items-start gap-3">
                        <div className={cn(
                          "h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border mt-0.5",
                          isOverdue 
                            ? "bg-rose-100 text-rose-700 border-rose-200" 
                            : isPaid 
                              ? "bg-emerald-100 text-emerald-700 border-emerald-200" 
                              : "bg-slate-100 text-slate-700 border-slate-200"
                        )}>
                          <CategoryIcon className="h-4 w-4" />
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                              {exp.name}
                            </p>
                            {/* Attachment badge / button */}
                            {exp.attachmentUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewAttachment({
                                  url: exp.attachmentUrl!,
                                  name: exp.attachmentName || "Attached Bill",
                                  title: exp.name
                                })}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold hover:bg-blue-100"
                                title="View attached bill/agreement"
                              >
                                <Paperclip className="h-3 w-3" /> Bill
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                            {exp.payeeName && (
                              <span className="font-medium text-slate-700 flex items-center gap-1">
                                🏢 {exp.payeeName}
                                {exp.payeePhone && (
                                  <a 
                                    href={`tel:${exp.payeePhone}`}
                                    className="text-slate-400 hover:text-emerald-700 font-mono ml-0.5"
                                    title={`Call ${exp.payeePhone}`}
                                  >
                                    <Phone className="h-2.5 w-2.5 inline" /> {exp.payeePhone}
                                  </a>
                                )}
                              </span>
                            )}
                            {exp.bankAccountName && (
                              <span className="text-slate-600 font-mono flex items-center gap-0.5">
                                <Landmark className="h-2.5 w-2.5 text-slate-400 inline" />
                                {exp.bankAccountName}
                              </span>
                            )}
                            {exp.referenceNo && (
                              <span className="font-mono text-slate-400">
                                Ref: {exp.referenceNo}
                              </span>
                            )}
                          </div>

                          {exp.notes && (
                            <p className="text-[11px] text-slate-500 line-clamp-1 italic">
                              {exp.notes}
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>

                    {/* Column 2: Category & Cycle */}
                    <TableCell className="text-xs">
                      <div className="space-y-0.5">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          {exp.category}
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {exp.frequency} {exp.dayOfMonth ? `(${exp.dayOfMonth}th)` : ''}
                        </p>
                      </div>
                    </TableCell>

                    {/* Column 3: Amount & Impact */}
                    <TableCell className="text-right">
                      <div className="space-y-0.5">
                        <p className="font-mono tabular-nums font-bold text-sm text-slate-900">
                          {currencySymbol}{exp.amount.toLocaleString("en-IN")}
                        </p>
                        {exp.frequency !== 'Monthly' && (
                          <p className="text-[10px] text-slate-400 font-mono">
                            ~{currencySymbol}
                            {Math.round(
                              exp.frequency === 'Weekly' ? exp.amount * 4.33 :
                              exp.frequency === 'Quarterly' ? exp.amount / 3 :
                              exp.amount / 12
                            ).toLocaleString('en-IN')}/mo
                          </p>
                        )}
                      </div>
                    </TableCell>

                    {/* Column 4: Auto-Post Toggle (Feature 4) */}
                    <TableCell className="text-center">
                      <div className="inline-flex items-center justify-center">
                        <Switch
                          checked={Boolean(exp.autoPost)}
                          onClick={(e) => handleToggleAutoPost(exp, e)}
                          title={exp.autoPost ? "Auto-Post is ON (Auto-debits cashbook when month closes)" : "Auto-Post is OFF"}
                        />
                      </div>
                    </TableCell>

                    {/* Column 5: Current Lifecycle Status */}
                    <TableCell className="text-center">
                      {isPaid ? (
                        <Badge className="bg-emerald-50 text-emerald-800 border-emerald-300 gap-1 text-[11px] font-semibold py-0.5">
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                          Paid this Cycle
                        </Badge>
                      ) : isOverdue ? (
                        <Badge variant="destructive" className="bg-rose-100 text-rose-800 border-rose-300 gap-1 text-[11px] font-bold py-0.5 animate-pulse">
                          <AlertOctagon className="h-3 w-3 text-rose-600" />
                          {lifecycle.label}
                        </Badge>
                      ) : isDueSoon ? (
                        <Badge className="bg-amber-100 text-amber-900 border-amber-300 gap-1 text-[11px] font-semibold py-0.5">
                          <Clock className="h-3 w-3 text-amber-700" />
                          {lifecycle.label}
                        </Badge>
                      ) : exp.status === 'Paused' ? (
                        <Badge variant="secondary" className="bg-slate-100 text-slate-600 border-slate-300 text-[11px] py-0.5">
                          Paused
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-slate-600 border-slate-300 text-[11px] py-0.5">
                          Scheduled
                        </Badge>
                      )}
                    </TableCell>

                    {/* Column 6: Due / Paid Date */}
                    <TableCell className="text-right">
                      <div className="flex flex-col items-end">
                        <span className={cn(
                          "text-xs font-mono tabular-nums font-semibold",
                          isOverdue ? "text-rose-600 font-bold" : "text-slate-900"
                        )}>
                          {exp.nextDueDate}
                        </span>
                        {exp.lastPaidDate ? (
                          <span className="text-[10px] text-slate-400 font-mono">
                            Last: {exp.lastPaidDate}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">Not recorded yet</span>
                        )}
                      </div>
                    </TableCell>

                    {/* Column 7: Actions */}
                    <TableCell className="text-right pr-6">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* 1-Click Pay Now Button */}
                        <Button
                          size="sm"
                          onClick={() => handleOpenPayDialog(exp)}
                          disabled={exp.status === 'Paused'}
                          className={cn(
                            "h-8 px-2.5 text-xs font-semibold rounded-xl shadow-xs transition",
                            isPaid 
                              ? "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200" 
                              : isOverdue 
                                ? "bg-rose-600 hover:bg-rose-700 text-white" 
                                : "bg-slate-900 hover:bg-slate-800 text-white"
                          )}
                        >
                          <Receipt className="h-3.5 w-3.5 mr-1" />
                          {isPaid ? "Pay Again" : "Pay Now"}
                        </Button>

                        {/* More Actions Dropdown */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-xl text-slate-500 hover:text-slate-900">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48 rounded-xl">
                            <DropdownMenuLabel className="text-xs">Manage Overhead</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem 
                              onClick={() => setEditingExpense(exp)} 
                              className="text-xs cursor-pointer"
                            >
                              <Edit2 className="h-3.5 w-3.5 mr-2 text-slate-500" />
                              Edit Details &amp; Bank
                            </DropdownMenuItem>
                            {exp.attachmentUrl && (
                              <DropdownMenuItem 
                                onClick={() => setPreviewAttachment({
                                  url: exp.attachmentUrl!,
                                  name: exp.attachmentName || "Attached Bill",
                                  title: exp.name
                                })}
                                className="text-xs cursor-pointer"
                              >
                                <Paperclip className="h-3.5 w-3.5 mr-2 text-blue-500" />
                                View Attached Bill
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem 
                              onClick={() => handleToggleStatus(exp)} 
                              className="text-xs cursor-pointer"
                            >
                              {exp.status === 'Active' ? (
                                <>
                                  <PauseCircle className="h-3.5 w-3.5 mr-2 text-amber-500" />
                                  Pause Overhead
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="h-3.5 w-3.5 mr-2 text-emerald-500" />
                                  Resume Overhead
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem 
                              onClick={() => setDeletingExpense(exp)} 
                              className="text-xs text-rose-600 focus:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5 mr-2" />
                              Delete Overhead
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* Footer Summary Bar */}
        <div className="border-t border-slate-200 p-3 sm:px-6 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-600 gap-2">
          <div className="flex items-center gap-3">
            <span>Showing <strong>{filteredExpenses.length}</strong> of <strong>{expenses.length}</strong> overhead schedules</span>
            <span>•</span>
            <span>Monthly Commitment: <strong className="font-mono text-slate-900">{currencySymbol}{Math.round(totalMonthly).toLocaleString('en-IN')}</strong></span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500">Auto-calculated daily burn: <strong>{currencySymbol}{dailyBurnRate.toLocaleString('en-IN')}</strong>/day</span>
          </div>
        </div>
      </SectionCard>

      {/* MODAL 1: 1-Click Month Close / Bulk Pay All Dues (Feature 4) */}
      <Dialog open={isBulkPayOpen} onOpenChange={setIsBulkPayOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[85vh] rounded-2xl border border-slate-200 bg-white shadow-xl p-0 overflow-hidden text-left flex flex-col">
          <DialogHeader className="p-6 bg-slate-900 text-white shrink-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-300" />
              <DialogTitle className="text-lg font-bold text-white">1-Click Month Close (Bulk Pay Dues)</DialogTitle>
            </div>
            <DialogDescription className="text-slate-300 text-xs mt-1">
              Approve and automatically post all pending recurring overheads to Cashbook in a single operation.
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
            {/* Payment Account and Date Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Debit From Bank / Account</Label>
                <Select value={bulkBankAccount} onValueChange={setBulkBankAccount}>
                  <SelectTrigger className="h-8 rounded-lg bg-white text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {DEFAULT_BANK_ACCOUNTS.map(acc => (
                      <SelectItem key={acc} value={acc} className="text-xs">{acc}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-slate-700">Payment Date</Label>
                <Input 
                  type="date"
                  value={bulkPaymentDate}
                  onChange={(e) => setBulkPaymentDate(e.target.value)}
                  className="h-8 rounded-lg bg-white text-xs font-mono"
                />
              </div>
            </div>

            {/* Checklist of Pending Overheads */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  Select Overheads to Approve ({bulkSelectedIds.length} of {pendingDuesList.length})
                </Label>
                <button
                  type="button"
                  onClick={() => {
                    if (bulkSelectedIds.length === pendingDuesList.length) setBulkSelectedIds([]);
                    else setBulkSelectedIds(pendingDuesList.map(e => e.id));
                  }}
                  className="text-[11px] text-primary font-semibold hover:underline"
                >
                  {bulkSelectedIds.length === pendingDuesList.length ? "Deselect All" : "Select All"}
                </button>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[220px] overflow-y-auto">
                {pendingDuesList.map((exp) => {
                  const isChecked = bulkSelectedIds.includes(exp.id);
                  return (
                    <div 
                      key={exp.id} 
                      onClick={() => {
                        setBulkSelectedIds(prev => 
                          prev.includes(exp.id) ? prev.filter(i => i !== exp.id) : [...prev, exp.id]
                        );
                      }}
                      className={cn(
                        "p-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50 transition text-xs",
                        isChecked && "bg-emerald-50/40"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{exp.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {exp.category} • {exp.payeeName || "General Payee"} • {exp.bankAccountName || bulkBankAccount}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono font-bold text-slate-900">
                        {currencySymbol}{exp.amount.toLocaleString('en-IN')}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Total Summary Callout */}
            <div className="rounded-xl bg-slate-900 text-white p-4 flex items-center justify-between">
              <div className="space-y-0.5">
                <span className="text-xs text-slate-300">Total Month Close Outflow</span>
                <p className="text-[11px] text-slate-400">Posts {bulkSelectedIds.length} Debit entries in Cashbook</p>
              </div>
              <div className="text-right">
                <span className="text-xl font-bold font-mono text-emerald-400 tabular-nums">
                  {currencySymbol}{bulkTotalSelected.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
            <Button variant="outline" onClick={() => setIsBulkPayOpen(false)} className="h-10 rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              onClick={handleExecuteBulkPay}
              disabled={isSubmittingBulk || bulkSelectedIds.length === 0}
              className="h-10 px-5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
            >
              {isSubmittingBulk ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Processing...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4 mr-1.5" /> Approve &amp; Post {bulkSelectedIds.length} Overheads
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: 1-Click Single Pay Now Dialog */}
      <Dialog open={!!payingExpense} onOpenChange={(open) => !open && setPayingExpense(null)}>
        <DialogContent className="sm:max-w-[480px] rounded-2xl border border-slate-200 bg-white shadow-xl p-0 overflow-hidden text-left">
          <DialogHeader className="p-6 bg-slate-900 text-white">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald-400" />
              <DialogTitle className="text-lg font-bold text-white">Record Overhead Payment</DialogTitle>
            </div>
            <DialogDescription className="text-slate-300 text-xs mt-1">
              Clear {payingExpense?.name} bill and automatically record Debit entry in Cashbook.
            </DialogDescription>
          </DialogHeader>

          {payingExpense && (
            <div className="p-5 sm:p-6 space-y-4 text-xs">
              {/* Summary Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">{payingExpense.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {payingExpense.category} • {payingExpense.frequency} 
                    {payingExpense.payeeName ? ` • ${payingExpense.payeeName}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-400">Scheduled:</span>
                  <p className="font-mono font-bold text-sm text-slate-900">
                    {currencySymbol}{payingExpense.amount.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              {/* Amount to Pay */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Payment Amount ({currencySymbol}) *</Label>
                <Input 
                  type="number" 
                  value={payAmount} 
                  onChange={(e) => setPayAmount(e.target.value)} 
                  className="h-10 rounded-xl font-mono tabular-nums font-bold text-sm" 
                />
              </div>

              {/* Feature 5: Bank Account & Payment Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Paid from Bank / Drawer</Label>
                  <Select value={payBankAccount} onValueChange={setPayBankAccount}>
                    <SelectTrigger className="h-9 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {DEFAULT_BANK_ACCOUNTS.map(acc => (
                        <SelectItem key={acc} value={acc} className="text-xs">{acc}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Payment Mode</Label>
                  <Select value={paymentMode} onValueChange={setPaymentMode}>
                    <SelectTrigger className="h-9 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="Bank Transfer" className="text-xs">Bank Transfer (IMPS/NEFT)</SelectItem>
                      <SelectItem value="UPI" className="text-xs">UPI / GPay / PhonePe</SelectItem>
                      <SelectItem value="Cash" className="text-xs">Cash (गल्ला)</SelectItem>
                      <SelectItem value="Cheque" className="text-xs">Cheque</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Date & UTR Reference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Payment Date</Label>
                  <Input 
                    type="date" 
                    value={paymentDate} 
                    onChange={(e) => setPaymentDate(e.target.value)} 
                    className="h-9 rounded-xl font-mono tabular-nums text-xs" 
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">UTR / Ref / Cheque #</Label>
                  <Input 
                    placeholder="e.g. UTR-98273618" 
                    value={payReference} 
                    onChange={(e) => setPayReference(e.target.value)} 
                    className="h-9 rounded-xl text-xs" 
                  />
                </div>
              </div>

              {/* Remarks */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Notes / Remarks</Label>
                <Input 
                  placeholder="e.g. Rent for current month cleared" 
                  value={payNotes} 
                  onChange={(e) => setPayNotes(e.target.value)} 
                  className="h-9 rounded-xl text-xs" 
                />
              </div>

              {/* Auto Cashbook Post Checkbox */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 flex items-start gap-2.5">
                <Switch 
                  checked={autoRecordCashbook} 
                  onCheckedChange={setAutoRecordCashbook} 
                  className="mt-0.5"
                />
                <div className="text-xs text-emerald-950 space-y-0.5">
                  <p className="font-semibold">Auto-Post Debit Entry in Cashbook</p>
                  <p className="text-[11px] text-emerald-800">
                    Immediately records <strong className="font-mono">{currencySymbol}{payAmount || 0}</strong> expense under &quot;{payingExpense.category}&quot; in today&apos;s daily cashbook register.
                  </p>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 flex items-center gap-2">
            <Button 
              variant="outline" 
              onClick={() => setPayingExpense(null)} 
              className="h-11 rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleConfirmPayment} 
              disabled={isSubmittingPayment}
              className="flex-1 h-11 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
            >
              {isSubmittingPayment ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Recording...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4 mr-1.5" /> Confirm Payment &amp; Advance Due Date
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Add Recurring Overhead Dialog (With Feature 4 & 5) */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-[560px] rounded-2xl border border-slate-200 bg-white shadow-xl p-0 overflow-hidden text-left flex flex-col max-h-[85vh]">
          <DialogHeader className="p-6 bg-slate-900 text-white shrink-0">
            <div className="flex items-center gap-2">
              <Coins className="h-5 w-5 text-amber-400" />
              <DialogTitle className="text-lg font-bold text-white">Add Fixed Overhead</DialogTitle>
            </div>
            <DialogDescription className="text-slate-300 text-xs mt-1">
              Configure recurring commitments, link landlord/payee, select bank account, and upload agreement/bill.
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Expense Title / Particulars *</Label>
              <Input 
                placeholder="e.g. Ground Floor Shop Rent, Airtel Broadband, Commercial Power" 
                value={name} 
                onChange={(e) => setName(e.target.value)} 
                className="h-10 rounded-xl text-xs" 
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Amount ({currencySymbol}) *</Label>
                <Input 
                  type="number" 
                  placeholder="0.00" 
                  value={amount} 
                  onChange={(e) => setAmount(e.target.value)} 
                  className="h-10 rounded-xl font-mono tabular-nums font-semibold text-xs" 
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Category</Label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsManageCategoriesOpen(true)}
                      className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                    >
                      <Tag className="h-3 w-3" />
                      <span>Manage</span>
                    </button>
                    <Link
                      href="/settings?tab=master#fixed-overhead-categories"
                      target="_blank"
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:underline flex items-center gap-0.5"
                      title="Open Master Data in Settings"
                    >
                      <span>Master Data</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </Link>
                  </div>
                </div>
                <Select value={category} onValueChange={(val: any) => setCategory(val)}>
                  <SelectTrigger className="h-10 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {availableCategories.map(cat => (
                      <SelectItem key={cat} value={cat} className="text-xs">{cat}</SelectItem>
                    ))}
                    <div className="p-1 border-t border-slate-100 mt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsManageCategoriesOpen(true);
                        }}
                        className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] font-medium text-primary hover:bg-primary/5 rounded-md transition-colors"
                      >
                        <span className="flex items-center gap-1.5">
                          <Plus className="h-3 w-3" />
                          <span>+ Manage Categories</span>
                        </span>
                        <span className="text-[10px] text-slate-400">Master Data</span>
                      </button>
                    </div>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Billing Cycle</Label>
                <Select value={frequency} onValueChange={(val: any) => setFrequency(val)}>
                  <SelectTrigger className="h-10 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="Weekly" className="text-xs">Weekly (हर हफ़्ते)</SelectItem>
                    <SelectItem value="Monthly" className="text-xs">Monthly (मासिक)</SelectItem>
                    <SelectItem value="Quarterly" className="text-xs">Quarterly (त्रैमासिक)</SelectItem>
                    <SelectItem value="Yearly" className="text-xs">Yearly (सालाना)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Cycle Start Date</Label>
                <Input 
                  type="date" 
                  value={startDate} 
                  onChange={(e) => setStartDate(e.target.value)} 
                  className="h-10 rounded-xl font-mono tabular-nums text-xs" 
                />
              </div>
            </div>

            {/* Feature 5: Payee / Landlord & Mobile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Payee / Landlord Name</Label>
                <Input 
                  placeholder="e.g. Sharma Properties / Electricity Board" 
                  value={payeeName} 
                  onChange={(e) => setPayeeName(e.target.value)} 
                  className="h-10 rounded-xl text-xs" 
                />
                {vendorsList && vendorsList.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                    <span className="text-[10px] text-slate-400">Saved Vendors:</span>
                    {vendorsList.slice(0, 3).map((v: any) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => { setPayeeName(v.name); if (v.phone) setPayeePhone(v.phone); }}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                      >
                        {v.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Payee Mobile # (for calls/WhatsApp)</Label>
                <Input 
                  placeholder="e.g. 9876543210" 
                  value={payeePhone} 
                  onChange={(e) => setPayeePhone(e.target.value)} 
                  className="h-10 rounded-xl text-xs font-mono" 
                />
              </div>
            </div>

            {/* Feature 5: Linked Bank Account & Reference */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Default Bank Account / Drawer</Label>
                <Select value={bankAccountName} onValueChange={setBankAccountName}>
                  <SelectTrigger className="h-10 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {DEFAULT_BANK_ACCOUNTS.map(acc => (
                      <SelectItem key={acc} value={acc} className="text-xs">{acc}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Consumer / Policy / CA #</Label>
                <Input 
                  placeholder="e.g. CA-9938472, Meter #8847" 
                  value={referenceNo} 
                  onChange={(e) => setReferenceNo(e.target.value)} 
                  className="h-10 rounded-xl text-xs" 
                />
              </div>
            </div>

            {/* Feature 5: Bill / Agreement Attachment */}
            <div className="space-y-1.5 p-3 rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-slate-500" />
                    Attach Agreement / Bill (रेंट एग्रीमेंट या बिजली बिल)
                  </Label>
                  <p className="text-[11px] text-slate-500">Upload agreement photo or PDF bill for quick future reference.</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 text-xs rounded-lg bg-white"
                >
                  <Upload className="h-3 w-3 mr-1" /> Choose File
                </Button>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={(e) => handleFileUpload(e, false)} 
                  accept="image/*,application/pdf"
                  className="hidden" 
                />
              </div>

              {attachmentName && (
                <div className="flex items-center justify-between text-xs pt-1.5 text-blue-700 font-medium">
                  <span className="truncate">Attached: {attachmentName}</span>
                  <button 
                    type="button" 
                    onClick={() => { setAttachmentUrl(""); setAttachmentName(""); }}
                    className="text-rose-600 hover:underline text-[11px] ml-2"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

            {/* Feature 4: Auto-Posting Switch */}
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-sky-950 flex items-center gap-1.5">
                  <Bot className="h-4 w-4 text-sky-600" />
                  Auto-Post Switch (ऑटो-रिकरिंग)
                </p>
                <p className="text-[11px] text-sky-800">
                  Enable to automatically include in 1-Click Month Close without manual typing.
                </p>
              </div>
              <Switch checked={autoPost} onCheckedChange={setAutoPost} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Notes / Details</Label>
              <Textarea 
                placeholder="Remarks, lease expiry date, or contact person details..." 
                value={notes} 
                onChange={(e) => setNotes(e.target.value)} 
                className="min-h-[60px] rounded-xl border-slate-200 text-xs" 
              />
            </div>
          </div>

          <DialogFooter className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 shrink-0">
            <Button 
              className="w-full h-11 text-xs font-semibold rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-xs" 
              onClick={handleAddExpense}
            >
              Save Recurring Overhead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Edit Overhead (With Feature 4 & 5) */}
      <Dialog open={!!editingExpense} onOpenChange={(open) => !open && setEditingExpense(null)}>
        <DialogContent className="sm:max-w-[540px] rounded-2xl border border-slate-200 bg-white shadow-xl p-0 overflow-hidden text-left flex flex-col max-h-[85vh]">
          <DialogHeader className="p-6 bg-slate-900 text-white shrink-0">
            <DialogTitle className="text-lg font-bold text-white">Edit Overhead Details &amp; Bank</DialogTitle>
            <DialogDescription className="text-slate-300 text-xs mt-1">
              Modify commitment amount, cycle, landlord/vendor, bank account, or attached agreement.
            </DialogDescription>
          </DialogHeader>

          {editingExpense && (
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Expense Title *</Label>
                <Input 
                  value={editingExpense.name} 
                  onChange={(e) => setEditingExpense({ ...editingExpense, name: e.target.value })} 
                  className="h-10 rounded-xl text-xs" 
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Amount ({currencySymbol}) *</Label>
                  <Input 
                    type="number" 
                    value={editingExpense.amount} 
                    onChange={(e) => setEditingExpense({ ...editingExpense, amount: parseFloat(e.target.value) || 0 })} 
                    className="h-10 rounded-xl font-mono tabular-nums text-xs" 
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold text-slate-700">Category</Label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsManageCategoriesOpen(true)}
                        className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                      >
                        <Tag className="h-3 w-3" />
                        <span>Manage</span>
                      </button>
                      <Link
                        href="/settings?tab=master#fixed-overhead-categories"
                        target="_blank"
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:underline flex items-center gap-0.5"
                        title="Open Master Data in Settings"
                      >
                        <span>Master Data</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </Link>
                    </div>
                  </div>
                  <Select 
                    value={editingExpense.category} 
                    onValueChange={(val: any) => setEditingExpense({ ...editingExpense, category: val })}
                  >
                    <SelectTrigger className="h-10 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {availableCategories.map(cat => (
                        <SelectItem key={cat} value={cat} className="text-xs">{cat}</SelectItem>
                      ))}
                      <div className="p-1 border-t border-slate-100 mt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsManageCategoriesOpen(true);
                          }}
                          className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] font-medium text-primary hover:bg-primary/5 rounded-md transition-colors"
                        >
                          <span className="flex items-center gap-1.5">
                            <Plus className="h-3 w-3" />
                            <span>+ Manage Categories</span>
                          </span>
                          <span className="text-[10px] text-slate-400">Master Data</span>
                        </button>
                      </div>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Billing Cycle</Label>
                  <Select 
                    value={editingExpense.frequency} 
                    onValueChange={(val: any) => setEditingExpense({ ...editingExpense, frequency: val })}
                  >
                    <SelectTrigger className="h-10 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="Weekly" className="text-xs">Weekly</SelectItem>
                      <SelectItem value="Monthly" className="text-xs">Monthly</SelectItem>
                      <SelectItem value="Quarterly" className="text-xs">Quarterly</SelectItem>
                      <SelectItem value="Yearly" className="text-xs">Yearly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Next Due Date</Label>
                  <Input 
                    type="date" 
                    value={editingExpense.nextDueDate} 
                    onChange={(e) => setEditingExpense({ ...editingExpense, nextDueDate: e.target.value })} 
                    className="h-10 rounded-xl font-mono tabular-nums text-xs" 
                  />
                </div>
              </div>

              {/* Feature 5: Landlord/Payee & Phone */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Payee / Landlord</Label>
                  <Input 
                    value={editingExpense.payeeName || ""} 
                    onChange={(e) => setEditingExpense({ ...editingExpense, payeeName: e.target.value })} 
                    placeholder="e.g. Landlord Name" 
                    className="h-10 rounded-xl text-xs" 
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Payee Phone #</Label>
                  <Input 
                    value={editingExpense.payeePhone || ""} 
                    onChange={(e) => setEditingExpense({ ...editingExpense, payeePhone: e.target.value })} 
                    placeholder="e.g. 9876543210" 
                    className="h-10 rounded-xl text-xs font-mono" 
                  />
                </div>
              </div>

              {/* Feature 5: Bank Account & Ref */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Bank Account</Label>
                  <Select 
                    value={editingExpense.bankAccountName || "Primary Current A/c (HDFC)"} 
                    onValueChange={(val) => setEditingExpense({ ...editingExpense, bankAccountName: val })}
                  >
                    <SelectTrigger className="h-10 rounded-xl text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {DEFAULT_BANK_ACCOUNTS.map(acc => (
                        <SelectItem key={acc} value={acc} className="text-xs">{acc}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Account / Ref #</Label>
                  <Input 
                    value={editingExpense.referenceNo || ""} 
                    onChange={(e) => setEditingExpense({ ...editingExpense, referenceNo: e.target.value })} 
                    placeholder="e.g. CA-8823" 
                    className="h-10 rounded-xl text-xs" 
                  />
                </div>
              </div>

              {/* Feature 4: Auto-Post Toggle */}
              <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-sky-950 flex items-center gap-1.5">
                    <Bot className="h-4 w-4 text-sky-600" />
                    Auto-Post in Month Close
                  </p>
                  <p className="text-[11px] text-sky-800">
                    Auto-approved in bulk close without manual typing.
                  </p>
                </div>
                <Switch 
                  checked={Boolean(editingExpense.autoPost)} 
                  onCheckedChange={(checked) => setEditingExpense({ ...editingExpense, autoPost: checked })} 
                />
              </div>

              {/* Feature 5: Attachment upload in Edit */}
              <div className="space-y-1.5 p-3 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <Paperclip className="h-3.5 w-3.5 text-slate-500" /> Attached Agreement / Bill
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      {editingExpense.attachmentName ? `Current: ${editingExpense.attachmentName}` : "No file attached"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => editFileInputRef.current?.click()}
                    className="h-8 text-xs rounded-lg bg-white"
                  >
                    <Upload className="h-3 w-3 mr-1" /> Change File
                  </Button>
                  <input 
                    type="file" 
                    ref={editFileInputRef} 
                    onChange={(e) => handleFileUpload(e, true)} 
                    accept="image/*,application/pdf"
                    className="hidden" 
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Notes / Remarks</Label>
                <Textarea 
                  value={editingExpense.notes || ""} 
                  onChange={(e) => setEditingExpense({ ...editingExpense, notes: e.target.value })} 
                  className="min-h-[60px] rounded-xl text-xs" 
                />
              </div>
            </div>
          )}

          <DialogFooter className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 flex items-center gap-2 shrink-0">
            <Button variant="outline" onClick={() => setEditingExpense(null)} className="h-11 rounded-xl text-xs">
              Cancel
            </Button>
            <Button onClick={handleUpdateExpense} className="flex-1 h-11 text-xs font-semibold rounded-xl bg-slate-900 text-white">
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 5: Receipt / Agreement Attachment Viewer Modal (Feature 5) */}
      <Dialog open={!!previewAttachment} onOpenChange={(open) => !open && setPreviewAttachment(null)}>
        <DialogContent className="sm:max-w-[600px] max-h-[85vh] rounded-2xl border border-slate-200 bg-white p-0 overflow-hidden flex flex-col text-left">
          <DialogHeader className="p-5 bg-slate-900 text-white shrink-0">
            <div className="flex items-center gap-2">
              <Paperclip className="h-4 w-4 text-blue-400" />
              <DialogTitle className="text-base font-bold text-white">
                {previewAttachment?.title} - Attached Document
              </DialogTitle>
            </div>
            <DialogDescription className="text-slate-300 text-xs">
              {previewAttachment?.name}
            </DialogDescription>
          </DialogHeader>

          <div className="p-6 overflow-y-auto flex-1 flex flex-col items-center justify-center bg-slate-50 min-h-[300px]">
            {previewAttachment?.url.startsWith("data:image/") || previewAttachment?.url.includes(".png") || previewAttachment?.url.includes(".jpg") ? (
              <img 
                src={previewAttachment.url} 
                alt="Attached Bill / Agreement" 
                className="max-h-[420px] max-w-full rounded-xl object-contain border border-slate-200 shadow-sm"
              />
            ) : (
              <div className="text-center space-y-3 p-6 bg-white rounded-xl border border-slate-200">
                <FileText className="h-12 w-12 text-blue-600 mx-auto" />
                <p className="font-semibold text-slate-800 text-xs">{previewAttachment?.name}</p>
                <Button asChild size="sm" className="text-xs bg-slate-900 text-white">
                  <a href={previewAttachment?.url} download={previewAttachment?.name} target="_blank" rel="noreferrer">
                    Download / Open Document
                  </a>
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="p-3 sm:px-6 bg-white border-t border-slate-200 shrink-0">
            <Button variant="outline" size="sm" onClick={() => setPreviewAttachment(null)} className="h-9 rounded-xl text-xs">
              Close Preview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: Delete Confirmation */}
      <Dialog open={!!deletingExpense} onOpenChange={(open) => !open && setDeletingExpense(null)}>
        <DialogContent className="sm:max-w-[420px] rounded-2xl border border-slate-200 bg-white shadow-xl p-6 text-left">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">Remove Fixed Overhead?</DialogTitle>
              <DialogDescription className="text-xs text-slate-500 mt-0.5">
                Are you sure you want to remove &quot;{deletingExpense?.name}&quot;?
              </DialogDescription>
            </div>
          </div>
          <p className="text-xs text-slate-600 mt-4 bg-slate-50 p-3 rounded-xl border border-slate-200">
            This will stop future recurring reminders and auto-posting. Past cashbook payment entries will remain intact.
          </p>
          <DialogFooter className="mt-5 flex items-center gap-2">
            <Button variant="outline" onClick={() => setDeletingExpense(null)} className="h-10 rounded-xl text-xs">
              Cancel
            </Button>
            <Button onClick={handleConfirmDelete} variant="destructive" className="flex-1 h-10 rounded-xl text-xs font-semibold">
              Delete Overhead
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 7: Manage Overhead Categories (Inline + Master Data Sync) */}
      <Dialog open={isManageCategoriesOpen} onOpenChange={setIsManageCategoriesOpen}>
        <DialogContent className="sm:max-w-[480px] rounded-2xl border border-slate-200 bg-white shadow-xl p-0 overflow-hidden text-left flex flex-col max-h-[85vh]">
          <DialogHeader className="p-5 border-b border-slate-200 bg-slate-50 shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Tag className="h-4 w-4" />
                </div>
                <div>
                  <DialogTitle className="text-sm font-bold text-slate-900">
                    Manage Overhead Categories (खर्च श्रेणियाँ)
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Syncs in real-time with Master Data &amp; expense forms
                  </DialogDescription>
                </div>
              </div>
              <Link
                href="/settings?tab=master#fixed-overhead-categories"
                target="_blank"
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 shrink-0 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-xs"
                title="Open Master Data tab in Settings"
              >
                <span>Master Data</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </DialogHeader>

          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {/* Add New Category Input */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Add New Category / नई श्रेणी जोड़ें</Label>
              <div className="flex gap-2">
                <Input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategory(newCategoryName);
                    }
                  }}
                  placeholder="e.g. Marketing & Ads, Legal, Fuel, Security..."
                  className="h-9 text-xs rounded-lg"
                />
                <Button
                  type="button"
                  onClick={() => handleAddCategory(newCategoryName)}
                  className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium shrink-0 flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </Button>
              </div>
            </div>

            {/* List of Current Categories */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Active Categories ({availableCategories.length})</span>
                <span>Click ✕ to remove</span>
              </div>
              <div className="flex flex-wrap gap-2 max-h-[220px] overflow-y-auto p-2 bg-slate-50 rounded-xl border border-slate-200">
                {availableCategories.map((cat) => {
                  const isDefault = DEFAULT_FIXED_EXPENSE_CATEGORIES.includes(cat);
                  const inUseCount = expenses.filter(e => e.category === cat).length;
                  return (
                    <span
                      key={cat}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 shadow-xs"
                    >
                      <Tag className="h-3 w-3 text-slate-400" />
                      <span>{cat}</span>
                      {inUseCount > 0 && (
                        <span className="text-[10px] text-slate-500 font-mono">({inUseCount})</span>
                      )}
                      {isDefault && (
                        <span className="text-[9px] uppercase px-1 py-0.2 bg-slate-100 text-slate-500 rounded font-bold">
                          Default
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove ${cat}`}
                        onClick={() => handleRemoveCategory(cat)}
                        className="text-slate-400 hover:text-rose-600 transition-colors ml-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl p-3 bg-blue-50/70 border border-blue-200/80 text-xs text-blue-900 flex items-start gap-2.5">
              <Layers className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-blue-950">Centralized Master Data Integration</p>
                <p className="text-blue-800/90 text-[11px] leading-relaxed">
                  Categories added here are automatically saved to your business&apos;s Master Data settings tab (<code className="font-mono bg-blue-100/60 px-1 py-0.5 rounded text-[10px]">/settings?tab=master</code>) and will be available across all devices and recurring entries.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 bg-slate-50 border-t border-slate-200 flex sm:justify-between items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              asChild
              className="text-xs h-9 rounded-xl text-slate-700"
            >
              <Link href="/settings?tab=master#fixed-overhead-categories" target="_blank">
                <ExternalLink className="h-3 w-3 mr-1.5" />
                Go to Settings Master Data
              </Link>
            </Button>
            <Button
              onClick={() => setIsManageCategoriesOpen(false)}
              className="text-xs h-9 px-4 rounded-xl bg-slate-900 text-white font-medium"
            >
              Done / Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
