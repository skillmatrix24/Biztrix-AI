
"use client";

import React, { useState, useMemo, useEffect } from "react";
import { 
  BookOpenText, 
  Plus, 
  ArrowUpRight, 
  ArrowDownLeft, 
  TrendingUp, 
  TrendingDown, 
  Wallet,
  Search,
  Filter,
  Trash2,
  AlertCircle,
  Tag,
  Loader2,
  X,
  User,
  PlusCircle,
  Calculator,
  Layers,
  Edit2,
  Save,
  Calendar,
  ChevronDown,
  ListTree,
  NotebookPen,
  Settings,
  MessageSquare,
  ChevronUp,
  CornerDownRight,
  Layout,
  Calendar as CalendarIcon,
  FileText,
  Clock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  BarChart3
} from "lucide-react";
import { MonthlyReportView } from "./components/MonthlyReportView";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CustomDateRangePicker } from "@/components/ui/custom-date-range";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue,
  SelectSeparator
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { cn, getCurrencySymbol } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { useFirestore, useCollection, useMemoFirebase, addDocumentNonBlocking, deleteDocumentNonBlocking, updateDocumentNonBlocking, useUser, useDoc } from "@/firebase";
import { collection, query, orderBy, serverTimestamp, doc, where, limit, runTransaction, increment, getDocs, DocumentReference } from "firebase/firestore";
import { Separator } from "@/components/ui/separator";
import { calculateGst } from "@/lib/gst-logic";
import { getStockImpact } from "@/lib/inventory-logic";
import { ScrollArea } from "@/components/ui/scroll-area";
import { subDays, startOfMonth, endOfMonth, isWithinInterval, parseISO, startOfDay, endOfDay, subMonths } from "date-fns";
import { DateRange } from "react-day-picker";
import Link from "next/link";
import { Textarea } from "@/components/ui/textarea";
import { z } from "zod";
import { useMarketplaceCatalog } from "@/hooks/use-marketplace-catalog";
import { evaluateCoreQuota, isCreatedInCurrentMonth } from "@/lib/marketplace-catalog";
import { CoreQuotaBanner } from "@/components/quota-upgrade-banner";
import {
  isStaffAdminRole,
  resolveAccessLevel,
  resolveDeepRules,
} from "@/lib/staff-payroll";
import { useRoleAccess } from "@/hooks/use-role-access";
import { AccessDeniedCard } from "@/components/ui/access-denied-card";

const entrySchema = z.object({
  type: z.enum(['credit', 'debit', 'nc', 'due']),
  particulars: z.string().min(1, "Particulars are required"),
  rate: z.coerce.number().min(0, "Rate must be positive"),
  qty: z.coerce.number().min(0, "Quantity must be positive"),
  amount: z.coerce.number().min(0.01, "Amount must be greater than 0"),
  category: z.string().min(1, "Category is required"),
  unit: z.string().optional(),
  vendorName: z.string().optional(),
  purchasedBy: z.string().optional(),
  gstRate: z.coerce.number().min(0).optional(),
});

const FALLBACK_CATEGORIES = ["Sales", "Expense", "Rent", "Salary", "Purchase", "Utility", "Other"];
const DEFAULT_UNITS = ["pcs", "kg", "box", "packet", "unit", "litre", "meter"];
const FALLBACK_PARTICULARS = ["Tea & Snacks", "Conveyance", "Office Cleaning", "Stationery Purchase", "Customer Refund"];

type DateFilterType = 'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'all' | 'custom';

type DraftEntry = {
  id: string;
  type: 'credit' | 'debit' | 'nc' | 'due';
  particulars: string;
  rate: string;
  qty: string;
  unit: string;
  amount: number; 
  category: string;
  entryBy: string;
  vendorName?: string;
  purchasedBy?: string;
  notes: string;
};

export default function DailyEntriesPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  // Dynamic Business Resolution
  const userProfileRef = useMemoFirebase(() => 
    !isUserLoading && user?.uid && !user.isAnonymous ? doc(firestore, 'users', user.uid) : null
  , [firestore, user?.uid, isUserLoading, user?.isAnonymous]);
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<any>(userProfileRef);
  const businessId = userProfile?.businessId;

  const businessRef = useMemoFirebase(() => 
    businessId ? doc(firestore, 'businesses', businessId) : null
  , [firestore, businessId]);
  const { data: business } = useDoc<any>(businessRef);
  const { limits } = useMarketplaceCatalog();
  
  const currencySymbol = getCurrencySymbol(business?.currency);
  const dynamicUnits: string[] = business?.baseUnits || DEFAULT_UNITS;
  const dynamicCategories: string[] = business?.cashbookCategories || FALLBACK_CATEGORIES;
  const dynamicParticulars: string[] = business?.commonParticulars || FALLBACK_PARTICULARS;

  // Granular RBAC and Deep Rules via unified useRoleAccess
  const {
    activeRole,
    getAccessLevel,
    canWrite: canWriteModule,
    canDelete: canDeleteModule,
    deepRules,
  } = useRoleAccess();

  const cashbookAccessLevel = getAccessLevel("Daily Cash & Bank Register");
  const canEditCashbook = canWriteModule("Daily Cash & Bank Register");
  const canDeleteCashbook = canDeleteModule("Daily Cash & Bank Register") && !deepRules.restrictCashbookDelete;

  const isPinned = useMemo(() => {
    const layout = (userProfile?.dashboardLayout as any[]) || [];
    return layout.find(w => w.id === 'pulse')?.enabled ?? true;
  }, [userProfile]);

  const toggleDashboardPin = () => {
    if (!userProfileRef || !userProfile) return;
    const currentLayout = [...(userProfile.dashboardLayout || [])];
    const newLayout = currentLayout.map(w => w.id === 'pulse' ? { ...w, enabled: !w.enabled } : w);
    updateDocumentNonBlocking(userProfileRef, { dashboardLayout: newLayout });
    toast({ title: isPinned ? "Unpinned" : "Pinned", description: `Daily Pulse widget ${isPinned ? 'removed from' : 'added to'} Dashboard.` });
  };

  const vendorsQuery = useMemoFirebase(() => 
    businessId ? query(collection(firestore, 'businesses', businessId, 'vendors'), limit(100)) : null
  , [firestore, businessId]);

  const { data: vendorsDataRaw } = useCollection<any>(vendorsQuery);
  const vendorsData = vendorsDataRaw || [];

  const [isAddVendorOpen, setIsAddVendorOpen] = useState(false);
  const [newVendorName, setNewVendorName] = useState("");
  const [newVendorPhone, setNewVendorPhone] = useState("");

  const staffQuery = useMemoFirebase(() => 
    businessId ? query(collection(firestore, 'users'), where('businessId', '==', businessId)) : null
  , [firestore, businessId]);
  const { data: staffListData } = useCollection<any>(staffQuery);
  const staffList = staffListData || [];

  const [filters, setFilters] = useState({
    dateRange: 'today' as DateFilterType,
    particulars: '',
    vendor: 'all',
    category: 'all',
    addedBy: 'all',
    type: 'all',
    minRate: '',
    maxRate: '',
    customDateRange: { from: undefined, to: undefined } as { from: Date | undefined; to: Date | undefined }
  });
  
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [fetchLimit, setFetchLimit] = useState(300);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [sortConfig, setSortConfig] = useState<{key: string, direction: 'asc' | 'desc'} | null>(null);

  // Real-time Firestore Connection
  const entriesQuery = useMemoFirebase(() => {
    if (!businessId) return null;
    return query(
      collection(firestore, 'businesses', businessId, 'cashbook'),
      orderBy('createdAt', 'desc'),
      limit(fetchLimit)
    );
  }, [firestore, businessId, fetchLimit]);
  const { data: entriesData, isLoading: isEntriesLoading } = useCollection<any>(entriesQuery);
  const entries = entriesData || [];

  const isDateInRange = (dateStr: string, range: DateFilterType) => {
    if (!dateStr) return false;
    const entryDate = parseISO(dateStr);
    const now = new Date();
    
    switch (range) {
      case 'today':
        return dateStr === now.toISOString().split('T')[0];
      case 'yesterday':
        const yesterday = subDays(now, 1).toISOString().split('T')[0];
        return dateStr === yesterday;
      case 'last7':
        return isWithinInterval(entryDate, { start: startOfDay(subDays(now, 7)), end: endOfDay(now) });
      case 'last30':
        return isWithinInterval(entryDate, { start: startOfDay(subDays(now, 30)), end: endOfDay(now) });
      case 'thisMonth':
        return isWithinInterval(entryDate, { start: startOfMonth(now), end: endOfMonth(now) });
      case 'lastMonth':
        return isWithinInterval(entryDate, { start: startOfMonth(subMonths(now, 1)), end: endOfMonth(subMonths(now, 1)) });
      case 'all':
        return true;
      case 'custom':
        if (!filters.customDateRange?.from || !filters.customDateRange?.to) return true;
        return isWithinInterval(entryDate, { start: startOfDay(filters.customDateRange.from), end: endOfDay(filters.customDateRange.to) });
      default:
        return true;
    }
  };

  // Historical data for balance calculation (Bounded to 300 recent entries to protect Firestore quota)
  const historicalEntriesQuery = useMemoFirebase(() => {
    if (!businessId) return null;
    return query(
      collection(firestore, 'businesses', businessId, 'cashbook'),
      orderBy('createdAt', 'desc'),
      limit(300)
    );
  }, [firestore, businessId]);
  const { data: historicalEntriesData } = useCollection<any>(historicalEntriesQuery);
  const historicalEntries = historicalEntriesData || [];

  const monthlyEntriesCount = useMemo(
    () =>
      (historicalEntriesData || entriesData || []).filter((e: any) =>
        isCreatedInCurrentMonth(e.date || e.createdAt)
      ).length,
    [historicalEntriesData, entriesData]
  );

  const entriesQuota = useMemo(
    () => evaluateCoreQuota("daily_entries", monthlyEntriesCount, { limits, business }),
    [monthlyEntriesCount, limits, business]
  );

  const [commonDate, setCommonDate] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<DraftEntry | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [expandedReportRows, setExpandedReportRows] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCommonDate(new Date().toISOString().split('T')[0]);
  }, []);

  const [draftEntries, setDraftEntries] = useState<DraftEntry[]>([
    { id: '1', type: 'credit', particulars: '', rate: '', qty: '', unit: dynamicUnits[0] || 'pcs', amount: 0, category: dynamicCategories[0] || 'Sales', entryBy: 'Owner', notes: '' }
  ]);

  const filteredEntries = useMemo(() => {
    let list = entries || [];
    list = list.filter(e => {
      const matchesDate = isDateInRange(e.date, filters.dateRange);
      const matchesParticulars = e.particulars?.toLowerCase().includes(filters.particulars.toLowerCase());
      const matchesVendor = filters.vendor === 'all' || e.vendorName === filters.vendor;
      const matchesCategory = filters.category === 'all' || e.category === filters.category;
      const matchesAddedBy = filters.addedBy === 'all' || (e.entryBy || e.addedBy) === filters.addedBy;
      const matchesType = filters.type === 'all' || e.type === filters.type;
      const matchesRate = 
        (filters.minRate === '' || parseFloat(e.rate) >= parseFloat(filters.minRate)) &&
        (filters.maxRate === '' || parseFloat(e.rate) <= parseFloat(filters.maxRate));
      
      return matchesDate && matchesParticulars && matchesVendor && matchesCategory && matchesAddedBy && matchesType && matchesRate;
    });

    if (sortConfig) {
      list.sort((a, b) => {
        let valA = a[sortConfig.key];
        let valB = b[sortConfig.key];
        
        if (sortConfig.key === 'amount' || sortConfig.key === 'rate') {
            valA = parseFloat(valA) || 0;
            valB = parseFloat(valB) || 0;
        }

        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return list;
  }, [entries, filters, sortConfig]);

  // Reset pagination on filter, sort, or page size changes
  useEffect(() => {
    setCurrentPage(1);
  }, [filters, sortConfig, pageSize]);

  // Dynamically increase fetch limit if user paginates near current limit
  useEffect(() => {
    if (currentPage * pageSize >= fetchLimit - 25 && entries.length >= fetchLimit) {
      setFetchLimit(prev => prev + 200);
    }
  }, [currentPage, pageSize, fetchLimit, entries.length]);

  const totalItems = filteredEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);

  const paginatedEntries = useMemo(() => {
    return filteredEntries.slice(startIndex, endIndex);
  }, [filteredEntries, startIndex, endIndex]);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (safeCurrentPage <= 4) {
      return [1, 2, 3, 4, 5, '...', totalPages];
    }
    if (safeCurrentPage >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, '...', safeCurrentPage - 1, safeCurrentPage, safeCurrentPage + 1, '...', totalPages];
  }, [safeCurrentPage, totalPages]);

  const stats = useMemo(() => {
    const list = entries || [];
    const historicalList = historicalEntries || [];
    const now = new Date();
    
    // Determine the start date of the filter
    let filterStart: Date;
    switch (filters.dateRange) {
      case 'today': filterStart = startOfDay(now); break;
      case 'yesterday': filterStart = startOfDay(subDays(now, 1)); break;
      case 'last7': filterStart = startOfDay(subDays(now, 7)); break;
      case 'last30': filterStart = startOfDay(subDays(now, 30)); break;
      case 'thisMonth': filterStart = startOfMonth(now); break;
      case 'lastMonth': filterStart = startOfMonth(subMonths(now, 1)); break;
      case 'custom': filterStart = filters.customDateRange?.from ? startOfDay(filters.customDateRange.from) : new Date(0); break;
      case 'all': filterStart = new Date(0); break;
      default: filterStart = new Date(0);
    }

    // Calculate sum of all transactions before the filter start
    const historicalBalance = historicalList.reduce((sum, e) => {
      if (!e.date) return sum;
      const entryDate = parseISO(e.date);
      // Use the set opening balance date as the baseline, if not set use filter start
      const balanceStartDate = business?.openingBalanceDate ? parseISO(business.openingBalanceDate) : new Date(0);
      
      if (entryDate >= balanceStartDate && entryDate < filterStart) {
        const amount = parseFloat(e.amount) || 0;
        return e.type === 'credit' ? sum + amount : e.type === 'debit' ? sum - amount : sum;
      }
      return sum;
    }, 0);

    const periodEntries = list.filter(e => isDateInRange(e.date, filters.dateRange));
    
    const credit = periodEntries
      .filter(e => e.type === 'credit')
      .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
    
    const debit = periodEntries
      .filter(e => e.type === 'debit')
      .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);

    const opening = (business?.openingBalance || 0) + historicalBalance;

    return {
      periodCredit: credit,
      periodDebit: debit,
      periodNC: periodEntries
        .filter(e => e.type === 'nc')
        .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0),
      periodDue: periodEntries
        .filter(e => e.type === 'due')
        .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0),
      netBalance: credit - debit,
      openingBalance: opening,
      currentBalance: opening + (credit - debit)
    };
  }, [entries, historicalEntries, filters.dateRange, filters.customDateRange, business?.openingBalance, business?.openingBalanceDate]);

  const batchStats = useMemo(() => {
    const credit = draftEntries.filter(e => e.type === 'credit').reduce((sum, e) => sum + (e.amount || 0), 0);
    const debit = draftEntries.filter(e => e.type === 'debit').reduce((sum, e) => sum + (e.amount || 0), 0);
    const nc = draftEntries.filter(e => e.type === 'nc').reduce((sum, e) => sum + (e.amount || 0), 0);
    const due = draftEntries.filter(e => e.type === 'due').reduce((sum, e) => sum + (e.amount || 0), 0);
    return { credit, debit, nc, due, net: credit - debit };
  }, [draftEntries]);

  const addRow = () => {
    setDraftEntries([...draftEntries, { 
      id: Date.now().toString(), 
      type: 'credit', 
      particulars: '', 
      rate: '', 
      qty: '', 
      unit: dynamicUnits[0] || 'pcs', 
      amount: 0, 
      category: dynamicCategories[0] || 'Sales', 
      entryBy: 'Owner',
      notes: ''
    }]);
  };

  const removeRow = (id: string) => {
    if (draftEntries.length === 1) return;
    setDraftEntries(draftEntries.filter(e => e.id !== id));
  };

  const updateRow = (id: string, key: keyof DraftEntry, value: any) => {
    setDraftEntries(draftEntries.map(e => {
      if (e.id === id) {
        const updated = { ...e, [key]: value };
        if (key === 'rate' || key === 'qty') {
          const r = parseFloat(key === 'rate' ? value : e.rate) || 0;
          const q = parseFloat(key === 'qty' ? value : e.qty) || 0;
          updated.amount = r * q;
        }
        return updated;
      }
      return e;
    }));
  };

  const toggleRowNote = (id: string) => {
    setExpandedRows(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleReportNote = (id: string) => {
    setExpandedReportRows(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveBatch = async () => {
    if (!businessId) return;

    if (!canEditCashbook) {
      toast({
        variant: "destructive",
        title: "Write Permission Restricted",
        description: `Your role (${activeRole}) only has read-only access. Recording entries is not permitted.`,
      });
      return;
    }
    
    const validEntries: z.infer<typeof entrySchema>[] = [];
    for (const entry of draftEntries) {
        if (!entry.particulars && entry.amount === 0) continue; 
        
        const result = entrySchema.safeParse(entry);
        if (!result.success) {
            toast({ variant: "destructive", title: "Validation Error", description: `${entry.particulars || 'Entry'}: ${result.error.issues[0]?.message || 'Invalid entry'}` });
            return;
        }
        validEntries.push(result.data);
    }

    if (validEntries.length === 0) {
      toast({ variant: "destructive", title: "Error", description: "Please fill at least one complete entry." });
      return;
    }

    if (
      entriesQuota.isReached ||
      (!entriesQuota.isUnlocked &&
        entriesQuota.limit < 999999 &&
        entriesQuota.current + validEntries.length > entriesQuota.limit)
    ) {
      toast({
        variant: "destructive",
        title: entriesQuota.isLockedByMode ? "Module Upgrade Required" : "Monthly Cashbook Quota Reached",
        description: entriesQuota.isLockedByMode
          ? `Activate ${entriesQuota.menu.addonLabel} in Marketplace to record daily entries.`
          : `Recording ${validEntries.length} entries exceeds your ${entriesQuota.limit} entries/month quota.`,
      });
      return;
    }

    try {
        const productsRef = collection(firestore, 'businesses', businessId, 'products');
        const productRefMap = new Map<string, DocumentReference>();
        for (const entry of validEntries) {
            if (!productRefMap.has(entry.particulars)) {
                const q = query(productsRef, where('name', '==', entry.particulars), limit(1));
                const querySnapshot = await getDocs(q);
                if (!querySnapshot.empty) {
                    productRefMap.set(entry.particulars, querySnapshot.docs[0].ref);
                }
            }
        }

        await runTransaction(firestore, async (transaction) => {
            const entriesRef = collection(firestore, 'businesses', businessId, 'cashbook');
            const productSnapshots = new Map<string, { ref: DocumentReference; stock: number }>();

            for (const [particulars, prodRef] of productRefMap.entries()) {
                const prodSnap = await transaction.get(prodRef);
                if (prodSnap.exists()) {
                    const pData = prodSnap.data();
                    productSnapshots.set(particulars, { ref: prodRef, stock: Number(pData.stock) || 0 });
                }
            }

            for (const entry of validEntries) {
                const prodInfo = productSnapshots.get(entry.particulars);
                if (prodInfo) {
                    const qty = Number(entry.qty);
                    const impact = getStockImpact(entry.type);
                    
                    if (impact === 'decrease') { // Sale or NC
                        if (prodInfo.stock < qty) {
                            throw new Error(`Insufficient stock for ${entry.particulars}`);
                        }
                        prodInfo.stock -= qty;
                        transaction.update(prodInfo.ref, { stock: increment(-qty) });
                    } else if (impact === 'increase') { // Purchase
                        prodInfo.stock += qty;
                        transaction.update(prodInfo.ref, { stock: increment(qty) });
                    }
                }
            }

            // Fetch vendor info to determine state for tax calc
            const vendorNames = validEntries.map(e => e.vendorName).filter(Boolean) as string[];
            const vendorDocs = await getDocs(query(collection(firestore, 'businesses', businessId, 'vendors'), where('name', 'in', vendorNames)));
            const vendorMap = new Map();
            vendorDocs.forEach(doc => vendorMap.set(doc.data().name, doc.data()));

            validEntries.forEach(entry => {
                const vendor = vendorMap.get(entry.vendorName);
                const partyState = vendor?.state || business?.state || "Maharashtra";

                const gstResult = calculateGst(
                    entry.amount,
                    entry.gstRate || 0,
                    business?.gstMode || 'exclusive',
                    business?.state || "Maharashtra",
                    partyState
                );

                transaction.set(doc(entriesRef), {
                    ...entry,
                    ...gstResult,
                    businessId,
                    entryBy: 'Owner',
                    notes: "",
                    date: commonDate,
                    createdAt: serverTimestamp()
                });
            });
        });
        setIsAddOpen(false);
        resetForm();
        toast({ title: "Batch Recorded", description: `Added ${validEntries.length} entries and updated stock.` });
    } catch (error) {
        console.error("Transaction failed:", error);
        toast({ variant: "destructive", title: "Error", description: "Failed to record batch. Please check stock levels." });
    }
  };

  const resetForm = () => {
    setDraftEntries([{ id: '1', type: 'credit', particulars: '', rate: '', qty: '', unit: dynamicUnits[0] || 'pcs', amount: 0, category: dynamicCategories[0] || 'Sales', entryBy: 'Owner', notes: '' }]);
    setExpandedRows({});
  };

  const handleDelete = () => {
    if (!deleteTarget || !businessId) return;
    if (!canDeleteCashbook || deepRules.restrictCashbookDelete) {
      toast({
        variant: "destructive",
        title: "Delete Restricted",
        description: `Deleting cashbook transactions is restricted for ${activeRole}.`,
      });
      return;
    }
    const docRef = doc(firestore, 'businesses', businessId, 'cashbook', deleteTarget);
    deleteDocumentNonBlocking(docRef);
    setDeleteTarget(null);
    toast({ title: "Deleted", description: "Entry removed successfully." });
  };

  const handleUpdate = () => {
    if (!editTarget || !businessId) return;

    if (!canEditCashbook) {
      toast({
        variant: "destructive",
        title: "Write Permission Restricted",
        description: `Your role (${activeRole}) only has view access. Updating entries is not permitted.`,
      });
      return;
    }

    const result = entrySchema.safeParse(editTarget);
    if (!result.success) {
        toast({ variant: "destructive", title: "Validation Error", description: result.error.issues[0]?.message || "Invalid entry" });
        return;
    }
    
    const docRef = doc(firestore, 'businesses', businessId, 'cashbook', editTarget.id);
    updateDocumentNonBlocking(docRef, {
        ...result.data,
        purchasedBy: editTarget.purchasedBy || "",
        notes: editTarget.notes || "",
    });
    setEditTarget(null);
    toast({ title: "Updated", description: "Entry updated successfully." });
  };

  const handleExport = () => {
    if (filteredEntries.length === 0) return;
    const headers = ["Date", "Type", "Particulars", "Vendor", "Rate", "Qty", "Unit", "Total", "Category", "Payment", "Added By", "Purchased By", "Remark"];
    const csvContent = [
      headers.join(","),
      ...filteredEntries.map(e => [
        e.date,
        e.type,
        `"${e.particulars.replace(/"/g, '""')}"`,
        `"${(e.vendorName || '-').replace(/"/g, '""')}"`,
        e.rate,
        e.qty,
        e.unit || '-',
        e.amount,
        e.category,
        e.paymentMethod || '-',
        e.addedBy || e.entryBy || 'Owner',
        `"${(e.purchasedBy || '-').replace(/"/g, '""')}"`,
        `"${(e.remark || e.notes || '').replace(/"/g, '""')}"`
      ].join(","))
    ].join("\n");
    
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cashbook_export_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast({ title: "Exported", description: "Data exported to CSV successfully." });
  };

  const getDateLabel = () => {
    const now = new Date();
    switch (filters.dateRange) {
      case 'today': return now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      case 'yesterday': return 'Yesterday';
      case 'last7': return 'Last 7 Days';
      case 'last30': return 'Last 30 Days';
      case 'thisMonth': return 'This Month';
      case 'lastMonth': return 'Last Month';
      case 'all': return 'Full History';
      case 'custom': return filters.customDateRange?.from ? `${filters.customDateRange.from.toLocaleDateString('en-IN', {day:'numeric', month:'short'})} - ${filters.customDateRange.to?.toLocaleDateString('en-IN', {day:'numeric', month:'short'}) || '...'}` : 'Select Range';
      default: return 'Filter Date';
    }
  };

  if (isProfileLoading || isUserLoading) return <div className="flex items-center justify-center h-screen"><Loader2 className="animate-spin text-primary" /></div>;

  if (cashbookAccessLevel === "none") {
    return (
      <AccessDeniedCard
        moduleName="Daily Cash & Bank Register"
        roleName={activeRole}
      />
    );
  }

  return (
    <div className="space-y-6 pb-16 text-left">
      <CoreQuotaBanner quota={entriesQuota} />
      {/* Page Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <BookOpenText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Command Center / Daily Entries</p>
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900">Daily Cash Book</h1>
                <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shrink-0">
                  <Layout className="h-3.5 w-3.5 text-slate-500" />
                  <span className="text-[11px] font-medium text-slate-600">Pin</span>
                  <Switch checked={isPinned} onCheckedChange={toggleDashboardPin} className="scale-75 data-[state=checked]:bg-primary" />
                </div>
              </div>
            </div>
          </div>

          <Link href="/batch-entry" passHref>
            <Button className="h-10 px-5 font-semibold text-xs rounded-xl">
              <Plus className="mr-1.5 h-4 w-4" /> Batch Entry
            </Button>
          </Link>
        </div>
        
        <div className="flex flex-wrap items-center gap-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 px-3.5 text-xs font-semibold rounded-xl">
                <Calendar className="mr-1.5 h-3.5 w-3.5 text-primary" />
                <span>{getDateLabel()}</span>
                <ChevronDown className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52 rounded-2xl border border-slate-200 bg-white shadow-lg p-1.5">
              <DropdownMenuLabel className="text-xs font-semibold text-slate-500 px-2.5 py-1.5">Select Period</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setFilters(p => ({...p, dateRange: 'today'}))} className="text-xs font-medium px-2.5 py-2 cursor-pointer rounded-lg">Today</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilters(p => ({...p, dateRange: 'yesterday'}))} className="text-xs font-medium px-2.5 py-2 cursor-pointer rounded-lg">Yesterday</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilters(p => ({...p, dateRange: 'last7'}))} className="text-xs font-medium px-2.5 py-2 cursor-pointer rounded-lg">Last 7 Days</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilters(p => ({...p, dateRange: 'last30'}))} className="text-xs font-medium px-2.5 py-2 cursor-pointer rounded-lg">Last 30 Days</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilters(p => ({...p, dateRange: 'thisMonth'}))} className="text-xs font-medium px-2.5 py-2 cursor-pointer rounded-lg">This Month</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFilters(p => ({...p, dateRange: 'lastMonth'}))} className="text-xs font-medium px-2.5 py-2 cursor-pointer rounded-lg">Last Month</DropdownMenuItem>
              <Separator className="my-1" />
              <DropdownMenuItem onClick={() => setFilters(p => ({...p, dateRange: 'all'}))} className="text-xs font-semibold px-2.5 py-2 cursor-pointer text-primary rounded-lg">Full History</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 px-3.5 text-xs font-semibold rounded-xl">
                <CalendarIcon className="mr-1.5 h-3.5 w-3.5 text-slate-500" />
                <span>Custom Range</span>
                <ChevronDown className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 rounded-2xl border border-slate-200 shadow-lg" align="start">
              <CustomDateRangePicker
                value={{
                  startDate: filters.customDateRange?.from || new Date(),
                  endDate: filters.customDateRange?.to || new Date(),
                  key: 'selection'
                }}
                onChange={(range) => {
                  setFilters(p => ({...p, customDateRange: { from: range.startDate, to: range.endDate }, dateRange: 'custom'}));
                }}
              />
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 px-3.5 text-xs font-semibold rounded-xl">
                <Filter className="mr-1.5 h-3.5 w-3.5 text-slate-500" /> Filters
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 rounded-2xl border border-slate-200 bg-white shadow-lg p-5 space-y-4" align="start">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-600">Particulars Search</Label>
                <Input placeholder="Search..." value={filters.particulars} onChange={(e) => setFilters(p => ({...p, particulars: e.target.value}))} className="h-9 rounded-xl text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Type</Label>
                  <Select value={filters.type} onValueChange={(v) => setFilters(p => ({...p, type: v}))}>
                    <SelectTrigger className="h-9 text-xs rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent className="rounded-xl"><SelectItem value="all">All</SelectItem><SelectItem value="credit">Credit</SelectItem><SelectItem value="debit">Debit</SelectItem><SelectItem value="nc">NC</SelectItem><SelectItem value="due">Due</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Vendor</Label>
                  <Select value={filters.vendor} onValueChange={(v) => setFilters(p => ({...p, vendor: v}))}>
                    <SelectTrigger className="h-9 text-xs rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent className="rounded-xl"><SelectItem value="all">All</SelectItem>{(vendorsData || []).map(v => <SelectItem key={v.id} value={v.name}>{v.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-600">Category</Label>
                <Select value={filters.category} onValueChange={(v) => setFilters(p => ({...p, category: v}))}>
                  <SelectTrigger className="h-9 text-xs rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-xl"><SelectItem value="all">All</SelectItem>{dynamicCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Min Rate</Label>
                  <Input type="number" placeholder="0" value={filters.minRate} onChange={(e) => setFilters(p => ({...p, minRate: e.target.value}))} className="h-9 rounded-xl text-xs font-mono tabular-nums" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Max Rate</Label>
                  <Input type="number" placeholder="0" value={filters.maxRate} onChange={(e) => setFilters(p => ({...p, maxRate: e.target.value}))} className="h-9 rounded-xl text-xs font-mono tabular-nums" />
                </div>
              </div>
            </PopoverContent>
          </Popover>

          <Button variant="outline" size="sm" onClick={handleExport} className="h-9 px-3.5 text-xs font-semibold rounded-xl">
            <FileText className="mr-1.5 h-3.5 w-3.5 text-slate-500" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Consolidated Metrics Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 rounded-2xl border border-slate-200 bg-white divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden">
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 truncate">Opening Balance</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 truncate">
            {deepRules.hideDailyRevenue ? "••••••" : `${currencySymbol}${stats.openingBalance.toLocaleString("en-IN")}`}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 truncate">Current Balance</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 truncate">
            {deepRules.hideDailyRevenue ? "••••••" : `${currencySymbol}${stats.currentBalance.toLocaleString("en-IN")}`}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 truncate">Period Cash In</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 truncate">
            {deepRules.hideDailyRevenue ? "••••••" : `${currencySymbol}${stats.periodCredit.toLocaleString("en-IN")}`}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 truncate">Period Cash Out</p>
          <p className="text-lg font-bold font-mono tabular-nums text-rose-700 truncate">
            {deepRules.hideDailyRevenue ? "••••••" : `${currencySymbol}${stats.periodDebit.toLocaleString("en-IN")}`}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 truncate">Period NC</p>
          <p className="text-lg font-bold font-mono tabular-nums text-amber-700 truncate">{currencySymbol}{stats.periodNC.toLocaleString("en-IN")}</p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 truncate">Period Due</p>
          <p className="text-lg font-bold font-mono tabular-nums text-sky-700 truncate">{currencySymbol}{stats.periodDue.toLocaleString("en-IN")}</p>
        </div>
        <div className="col-span-2 md:col-span-4 lg:col-span-1 p-4 space-y-1 bg-slate-900 text-white">
          <p className="text-xs text-slate-300 truncate">Net Balance</p>
          <p className={cn("text-lg font-bold font-mono tabular-nums truncate", stats.netBalance >= 0 ? "text-emerald-400" : "text-rose-400")}>
            {deepRules.hideDailyRevenue ? "••••••" : `${currencySymbol}${stats.netBalance.toLocaleString("en-IN")}`}
          </p>
        </div>
      </div>

      <Card className="overflow-hidden bg-white rounded-2xl border border-slate-200">
        <div className="hidden md:block overflow-x-auto w-full">
          <Table className="min-w-[1100px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Type</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Particulars</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="text-right">GST %</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead>Added By</TableHead>
                <TableHead>Remark</TableHead>
                <TableHead className="text-center pr-4">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isEntriesLoading ? (
                <TableRow><TableCell colSpan={14} className="h-40 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-primary opacity-40" /></TableCell></TableRow>
              ) : filteredEntries.length === 0 ? (
                <TableRow><TableCell colSpan={14} className="h-40 text-center text-sm text-slate-500">No entries found for this window.</TableCell></TableRow>
              ) : (
                paginatedEntries.map((entry) => (
                  <React.Fragment key={entry.id}>
                    <TableRow 
                      className="cursor-pointer"
                      onClick={() => toggleReportNote(entry.id)}
                    >
                      <TableCell className="pl-6">
                        <span className={cn("inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-semibold capitalize", entry.type === 'credit' ? "bg-emerald-50 text-emerald-700" : entry.type === 'debit' ? "bg-rose-50 text-rose-700" : entry.type === 'nc' ? "bg-amber-50 text-amber-700" : "bg-sky-50 text-sky-700")}>{entry.type}</span>
                      </TableCell>
                      <TableCell className="text-xs font-mono tabular-nums text-slate-500">{new Date(entry.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</TableCell>
                      <TableCell className="text-sm font-semibold text-slate-900">{entry.particulars}</TableCell>
                      <TableCell className="text-xs font-medium text-slate-600">{entry.vendorName || '—'}</TableCell>
                      <TableCell className="text-right text-xs font-mono tabular-nums text-slate-600">{entry.rate}</TableCell>
                      <TableCell className="text-right text-xs font-mono tabular-nums text-slate-600">{entry.qty}</TableCell>
                      <TableCell className="text-xs text-slate-600">{entry.unit || '—'}</TableCell>
                      <TableCell className="text-right text-xs font-mono tabular-nums text-slate-500">{entry.gstRate || 0}%</TableCell>
                      <TableCell className="text-right font-mono tabular-nums font-bold text-sm text-slate-900">{currencySymbol}{entry.amount.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-xs font-medium text-slate-600">{entry.category}</TableCell>
                      <TableCell className="text-xs text-slate-600">{entry.paymentMethod || '—'}</TableCell>
                      <TableCell className="text-xs text-slate-600">
                        <div>{entry.addedBy || entry.entryBy || 'Owner'}</div>
                        {entry.purchasedBy && (
                          <div className="text-[11px] font-medium text-amber-700">By: {entry.purchasedBy}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-slate-500 truncate max-w-[110px]">{entry.remark || entry.notes || '—'}</TableCell>
                      <TableCell className="text-center pr-4">
                        <div className="flex justify-center gap-1">
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            aria-label="Edit entry"
                            className="h-8 w-8 text-slate-500 hover:text-primary rounded-lg" 
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditTarget({...entry, rate: (entry.rate ?? 0).toString(), qty: (entry.qty ?? 0).toString()});
                            }}
                          >
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            aria-label="Delete entry"
                            className="h-8 w-8 text-slate-400 hover:text-destructive rounded-lg" 
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(entry.id);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    {expandedReportRows[entry.id] && entry.notes && (
                      <TableRow className="bg-slate-50/70">
                        <TableCell colSpan={14} className="pl-10 py-3">
                          <div className="flex items-start gap-2.5">
                            <CornerDownRight className="h-4 w-4 text-slate-400 mt-0.5" />
                            <div className="p-3 bg-white rounded-xl border border-slate-200 max-w-2xl">
                              <p className="text-[11px] font-semibold text-slate-500 mb-0.5">Entry Remark</p>
                              <p className="text-xs text-slate-700 leading-relaxed">{entry.notes}</p>
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                ))
              )}
            </TableBody>
          </Table>

          {/* Desktop Pagination Bar */}
          <div className="p-4 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <div>
                Showing{" "}
                <span className="font-bold text-slate-900">
                  {totalItems > 0 ? startIndex + 1 : 0}–{endIndex}
                </span>{" "}
                of <span className="font-bold text-slate-900">{totalItems}</span> entries
              </div>
              <div className="flex items-center gap-2 border-l border-slate-200 pl-4">
                <span className="text-slate-500">Rows per page:</span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(val) => {
                    setPageSize(Number(val));
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 w-[72px] text-xs bg-white rounded-lg border-slate-200">
                    <SelectValue placeholder="25" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {entries.length >= fetchLimit && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFetchLimit(prev => prev + 200)}
                  className="h-8 text-xs text-primary hover:text-primary font-medium"
                >
                  Fetch more from cloud (+200)
                </Button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                aria-label="First page"
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage(1)}
                className="h-8 w-8 rounded-lg bg-white border-slate-200 disabled:opacity-40"
              >
                <ChevronsLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous page"
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                className="h-8 w-8 rounded-lg bg-white border-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <div className="flex items-center gap-1 mx-1">
                {pageNumbers.map((p, idx) => {
                  if (p === '...') {
                    return (
                      <span key={`ellipsis-${idx}`} className="px-1.5 text-xs text-slate-400 select-none">
                        •••
                      </span>
                    );
                  }
                  const pageNum = p as number;
                  const isActive = pageNum === safeCurrentPage;
                  return (
                    <Button
                      key={pageNum}
                      variant={isActive ? "default" : "outline"}
                      size="sm"
                      onClick={() => setCurrentPage(pageNum)}
                      className={cn(
                        "h-8 min-w-[32px] px-2 text-xs rounded-lg font-medium",
                        isActive 
                          ? "bg-slate-900 text-white hover:bg-slate-800 shadow-sm" 
                          : "bg-white text-slate-700 hover:bg-slate-100 border-slate-200"
                      )}
                    >
                      {pageNum}
                    </Button>
                  );
                })}
              </div>

              <Button
                variant="outline"
                size="icon"
                aria-label="Next page"
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                className="h-8 w-8 rounded-lg bg-white border-slate-200 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Last page"
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="h-8 w-8 rounded-lg bg-white border-slate-200 disabled:opacity-40"
              >
                <ChevronsRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        <div className="md:hidden divide-y divide-slate-200">
          {isEntriesLoading ? (
            <div className="p-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="text-xs font-medium text-slate-500">Loading Cash Book...</p>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No matching records found
            </div>
          ) : (
            paginatedEntries.map((entry) => {
              const isCredit = entry.type === 'credit';
              const isDebit = entry.type === 'debit';
              const isNC = entry.type === 'nc';
              const isDue = entry.type === 'due';

              return (
                <div 
                  key={entry.id} 
                  className="p-4 space-y-3 hover:bg-slate-50 transition-colors cursor-pointer bg-white"
                  onClick={() => toggleReportNote(entry.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={cn(
                        "h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border",
                        isCredit && "bg-emerald-50 text-emerald-700 border-emerald-200",
                        isDebit && "bg-rose-50 text-rose-700 border-rose-200",
                        isNC && "bg-amber-50 text-amber-700 border-amber-200",
                        isDue && "bg-sky-50 text-sky-700 border-sky-200"
                      )}>
                        {isCredit && <ArrowUpRight className="h-4 w-4" />}
                        {isDebit && <ArrowDownLeft className="h-4 w-4" />}
                        {isNC && <FileText className="h-4 w-4" />}
                        {isDue && <Clock className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate block">
                            {entry.particulars}
                          </span>
                          {(entry.notes || entry.remark) && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                              Note
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500 tabular-nums">
                          <span>{new Date(entry.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                          <span>·</span>
                          <span>{entry.category}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className={cn(
                        "text-base font-bold font-mono tabular-nums",
                        isCredit && "text-emerald-700",
                        isDebit && "text-rose-700",
                        isNC && "text-amber-700",
                        isDue && "text-sky-700"
                      )}>
                        {isCredit ? '+' : isDebit ? '-' : ''} {currencySymbol}{entry.amount.toLocaleString("en-IN")}
                      </p>
                      <span className="text-[11px] font-medium text-slate-500 capitalize">
                        {entry.type}
                      </span>
                    </div>
                  </div>

                  {(entry.vendorName || entry.paymentMethod || (entry.gstRate || 0) > 0) && (
                    <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600">
                      {entry.vendorName && <span>Vendor: {entry.vendorName}</span>}
                      {entry.paymentMethod && <span>· {entry.paymentMethod}</span>}
                      {(entry.gstRate || 0) > 0 && <span>· GST {entry.gstRate}%</span>}
                    </div>
                  )}

                  {expandedReportRows[entry.id] && (entry.notes || entry.remark) && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-500 mb-1 flex items-center gap-1">
                        <MessageSquare className="h-3 w-3" /> Remark / Note
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {entry.notes || entry.remark}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="flex flex-col min-w-0 tabular-nums">
                      <span className="font-medium text-slate-600 font-mono">
                        {currencySymbol}{entry.rate} × {entry.qty} {entry.unit || 'units'}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        By {entry.addedBy || entry.entryBy || 'Owner'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="h-8 px-2.5 text-slate-600 hover:text-primary rounded-lg text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditTarget({...entry, rate: (entry.rate ?? 0).toString(), qty: (entry.qty ?? 0).toString()});
                        }}
                      >
                        <Edit2 className="h-3.5 w-3.5 mr-1" /> Edit
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        aria-label="Delete entry"
                        className="h-8 w-8 text-rose-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(entry.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {/* Mobile Pagination Controls */}
          <div className="p-3.5 bg-slate-50 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-600 px-1">
              <span>
                Showing <span className="font-bold text-slate-900">{totalItems > 0 ? startIndex + 1 : 0}–{endIndex}</span> of <span className="font-bold text-slate-900">{totalItems}</span>
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 text-[11px]">Rows:</span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(val) => {
                    setPageSize(Number(val));
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-7 w-[64px] text-xs bg-white rounded-lg border-slate-200 px-2">
                    <SelectValue placeholder="25" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="First page"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage(1)}
                  className="h-8 w-8 rounded-lg bg-white border-slate-200 disabled:opacity-40"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  className="h-8 px-2.5 rounded-lg bg-white border-slate-200 text-xs font-semibold disabled:opacity-40 gap-1"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </Button>
              </div>

              <span className="text-xs font-semibold text-slate-700 tabular-nums">
                Page {safeCurrentPage} / {totalPages}
              </span>

              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  className="h-8 px-2.5 rounded-lg bg-white border-slate-200 text-xs font-semibold disabled:opacity-40 gap-1"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Last page"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  className="h-8 w-8 rounded-lg bg-white border-slate-200 disabled:opacity-40"
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {entries.length >= fetchLimit && (
              <div className="text-center pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setFetchLimit(prev => prev + 200)}
                  className="h-7 text-xs text-primary font-medium"
                >
                  Load more entries from cloud (+200)
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>
      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-2xl border border-slate-200 bg-white shadow-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-bold text-slate-900">Confirm Deletion</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">This action cannot be undone. Are you sure you want to permanently remove this entry?</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl text-xs font-semibold">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90 rounded-xl text-xs font-semibold">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!editTarget} onOpenChange={() => setEditTarget(null)}>
        <DialogContent className="rounded-2xl border border-slate-200 bg-white shadow-lg max-w-lg w-[95vw] sm:w-full p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">Edit Entry</DialogTitle>
          </DialogHeader>
          {editTarget && (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-600">Particulars</Label>
                <Input value={editTarget.particulars || ""} onChange={(e) => setEditTarget({...editTarget, particulars: e.target.value})} className="rounded-xl h-10"/>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Rate ({currencySymbol})</Label>
                  <Input type="number" value={editTarget.rate || ""} onChange={(e) => {
                    const rate = parseFloat(e.target.value) || 0;
                    const qty = parseFloat(editTarget.qty) || 0;
                    setEditTarget({...editTarget, rate: e.target.value, amount: rate * qty});
                  }} className="rounded-xl h-10 font-mono tabular-nums"/>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Quantity</Label>
                  <Input type="number" value={editTarget.qty || ""} onChange={(e) => {
                    const rate = parseFloat(editTarget.rate) || 0;
                    const qty = parseFloat(e.target.value) || 0;
                    setEditTarget({...editTarget, qty: e.target.value, amount: rate * qty});
                  }} className="rounded-xl h-10 font-mono tabular-nums"/>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Type</Label>
                  <Select value={editTarget.type} onValueChange={(v) => setEditTarget({...editTarget, type: v as any})}>
                    <SelectTrigger className="rounded-xl h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="credit">Credit (+)</SelectItem>
                      <SelectItem value="debit">Debit (-)</SelectItem>
                      <SelectItem value="nc">NC (Free)</SelectItem>
                      <SelectItem value="due">Due Pay</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Category</Label>
                  <Select value={editTarget.category} onValueChange={(v) => setEditTarget({...editTarget, category: v})}>
                    <SelectTrigger className="rounded-xl h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {dynamicCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Unit</Label>
                  <Select value={editTarget.unit} onValueChange={(v) => setEditTarget({...editTarget, unit: v})}>
                    <SelectTrigger className="rounded-xl h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {dynamicUnits.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-600">Vendor</Label>
                  <Select value={editTarget.vendorName || "none"} onValueChange={(v) => setEditTarget({...editTarget, vendorName: v === "none" ? "" : v})}>
                    <SelectTrigger className="rounded-xl h-10"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {vendorsData.map((v: any) => <SelectItem key={v.id} value={v.name}>{v.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {(editTarget.type === 'debit' || editTarget.category === 'Purchase') && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-amber-800">Purchased By (स्टाफ/खरीददार)</Label>
                  <Select value={editTarget.purchasedBy || "none"} onValueChange={(v) => setEditTarget({...editTarget, purchasedBy: v === "none" ? "" : v})}>
                    <SelectTrigger className="rounded-xl h-10 bg-amber-50/50 border-amber-200 text-slate-800">
                      <SelectValue placeholder="Purchaser..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None / Self (खुद खरीदा)</SelectItem>
                      <SelectItem value="Owner">Owner / Admin</SelectItem>
                      {(staffListData || []).map((s: any) => (
                        <SelectItem key={s.id} value={s.name || s.email}>
                          {s.name || s.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-600">Notes / Remarks</Label>
                <Textarea value={editTarget.notes || ""} onChange={(e) => setEditTarget({...editTarget, notes: e.target.value})} className="rounded-xl min-h-[80px]"/>
              </div>
            </div>
          )}
          <DialogFooter className="pt-4 flex flex-col-reverse sm:flex-row gap-2">
            <Button variant="outline" onClick={() => setEditTarget(null)} className="rounded-xl w-full sm:w-auto h-10 text-xs">Cancel</Button>
            <Button onClick={handleUpdate} className="rounded-xl w-full sm:w-auto h-10 text-xs">Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddVendorOpen} onOpenChange={setIsAddVendorOpen}>
        <DialogContent className="rounded-2xl border border-slate-200 bg-white shadow-lg max-w-lg w-[95vw] sm:w-full p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">Register Supplier</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="space-y-1.5"><Label className="text-xs font-semibold text-slate-600">Full Name *</Label><Input value={newVendorName || ""} onChange={(e) => setNewVendorName(e.target.value)} className="rounded-xl h-10"/></div>
            <div className="space-y-1.5"><Label className="text-xs font-semibold text-slate-600">WhatsApp *</Label><Input value={newVendorPhone || ""} onChange={(e) => setNewVendorPhone(e.target.value)} className="rounded-xl h-10 font-mono tabular-nums"/></div>
            <div className="space-y-1.5"><Label className="text-xs font-semibold text-slate-600">Business Name</Label><Input placeholder="Business Name" className="rounded-xl h-10"/></div>
            <div className="space-y-1.5"><Label className="text-xs font-semibold text-slate-600">GSTIN</Label><Input placeholder="GSTIN" className="rounded-xl h-10 font-mono uppercase"/></div>
            <div className="col-span-1 sm:col-span-2 space-y-1.5"><Label className="text-xs font-semibold text-slate-600">Billing Address</Label><Textarea placeholder="Address" className="rounded-xl"/></div>
            <div className="col-span-1 sm:col-span-2 space-y-1.5"><Label className="text-xs font-semibold text-slate-600">Opening Dues (₹)</Label><Input type="number" defaultValue="0" className="rounded-xl h-10 font-mono tabular-nums"/></div>
          </div>
          <DialogFooter className="pt-3">
            <Button onClick={() => {
                if(!businessId || !newVendorName) return;
                addDocumentNonBlocking(collection(firestore, 'businesses', businessId, 'vendors'), {
                    name: newVendorName,
                    phone: newVendorPhone,
                    createdAt: serverTimestamp()
                });
                setIsAddVendorOpen(false);
                setNewVendorName("");
                setNewVendorPhone("");
                toast({ title: "Vendor Added", description: `${newVendorName} added successfully.` });
            }} className="w-full rounded-xl h-11 text-xs font-semibold">Save Supplier</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
