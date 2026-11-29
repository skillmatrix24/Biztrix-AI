'use client';

import React, { useState, useEffect, useMemo, useRef } from "react";
import { 
  Layers, 
  ArrowLeft, 
  Settings, 
  Trash2, 
  Plus, 
  Search, 
  Copy, 
  Calendar, 
  Check, 
  LayoutGrid, 
  Table as TableIcon, 
  Loader2, 
  Building2, 
  CreditCard, 
  User, 
  Tag, 
  FileText,
  DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  ShoppingBag,
  Info
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, SelectSeparator } from "@/components/ui/select";
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useFirestore, useUser, useDoc, useMemoFirebase, updateDocumentNonBlocking, useCollection } from "@/firebase";
import { collection, query, serverTimestamp, doc, runTransaction, increment, where, limit, getDocs, orderBy } from "firebase/firestore";
import { calculateGst } from "@/lib/gst-logic";
import { useMarketplaceCatalog } from "@/hooks/use-marketplace-catalog";
import { evaluateCoreQuota, isCreatedInCurrentMonth } from "@/lib/marketplace-catalog";
import { CoreQuotaBanner } from "@/components/quota-upgrade-banner";
import { resolveTenantCashbookTypes, isDebitOrPurchaseEntry } from "@/lib/cashbook-types";

const FALLBACK_CATEGORIES = ["Sales", "Expense", "Rent", "Salary", "Purchase", "Utility", "Other"];
const DEFAULT_UNITS = ["pcs", "kg", "box", "packet", "unit", "litre", "meter"];
const FALLBACK_PARTICULARS = ["Tea & Snacks", "Conveyance", "Office Cleaning", "Stationery Purchase", "Customer Refund"];

type EntryType = string;

type DraftEntry = { 
  id: string; 
  type: EntryType; 
  particulars: string; 
  rate: string; 
  qty: string; 
  unit: string; 
  amount: number; 
  category: string; 
  addedBy: string; 
  purchasedBy?: string;
  vendorName?: string; 
  remark: string; 
  paymentMethod: string;
  gstRate?: number;
  taxAmount?: number;
  staffId?: string;
};

export default function BatchEntryPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const router = useRouter();

  const userProfileRef = useMemoFirebase(() => user?.uid ? doc(firestore, 'users', user.uid) : null, [firestore, user?.uid]);
  const { data: userProfile } = useDoc<any>(userProfileRef);
  const businessId = userProfile?.businessId;

  const businessRef = useMemoFirebase(() => businessId ? doc(firestore, 'businesses', businessId) : null, [firestore, businessId]);
  const { data: business } = useDoc<any>(businessRef);
  const { limits } = useMarketplaceCatalog();
  
  const vendorsQuery = useMemoFirebase(() => businessId ? collection(firestore, 'businesses', businessId, 'vendors') : null, [firestore, businessId]);
  const { data: vendorsData = [] } = useCollection<any>(vendorsQuery);

  const recentCashbookQuery = useMemoFirebase(
    () =>
      businessId
        ? query(
            collection(firestore, "businesses", businessId, "cashbook"),
            orderBy("createdAt", "desc"),
            limit(300)
          )
        : null,
    [firestore, businessId]
  );
  const { data: recentCashbookData } = useCollection<any>(recentCashbookQuery);

  const monthlyEntriesCount = useMemo(
    () =>
      (recentCashbookData || []).filter((e: any) =>
        isCreatedInCurrentMonth(e.date || e.createdAt)
      ).length,
    [recentCashbookData]
  );

  const entriesQuota = useMemo(
    () => evaluateCoreQuota("daily_entries", monthlyEntriesCount, { limits, business }),
    [monthlyEntriesCount, limits, business]
  );

  const dynamicParticulars = business?.commonParticulars || FALLBACK_PARTICULARS;
  
  const dynamicUnits = business?.baseUnits || DEFAULT_UNITS;
  const dynamicCategories = business?.cashbookCategories || FALLBACK_CATEGORIES;
  const cashbookTypes = useMemo(
    () => resolveTenantCashbookTypes(business?.cashbookTypes),
    [business?.cashbookTypes]
  );
  const paymentMethods = business?.paymentModes || ["Cash", "UPI", "Card", "Bank Transfer"];
  const currencySymbol = business?.currencySymbol || business?.currency || '₹';

  const staffQuery = useMemoFirebase(() => businessId ? query(collection(firestore, 'users'), where('businessId', '==', businessId)) : null, [firestore, businessId]);
  const { data: staffList = [] } = useCollection<any>(staffQuery);
  
  const allParticulars = useMemo(() => {
    const list = [...dynamicParticulars];
    staffList.forEach((s: any) => {
        list.push(`${s.name} [${s.role || 'Staff'}]`);
    });
    return list;
  }, [dynamicParticulars, staffList]);

  const [draftEntries, setDraftEntries] = useState<DraftEntry[]>([
    { 
      id: '1', 
      type: 'credit', 
      particulars: '', 
      rate: '', 
      qty: '', 
      unit: dynamicUnits[0] || 'pcs', 
      amount: 0, 
      category: dynamicCategories[0] || 'Sales', 
      addedBy: '', 
      purchasedBy: '',
      remark: '', 
      paymentMethod: paymentMethods[0] || 'Cash' 
    }
  ]);
  const [commonDate, setCommonDate] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [activeSearchRowId, setActiveSearchRowId] = useState<string | null>(null);
  const [rowSearchTerms, setRowSearchTerms] = useState<Record<string, string>>({});

  useEffect(() => { 
    setCommonDate(new Date().toISOString().split('T')[0]); 
  }, []);

  // Update dynamic units/categories when business loads if first row still has default
  useEffect(() => {
    if (dynamicUnits.length > 0 && dynamicCategories.length > 0 && paymentMethods.length > 0) {
      setDraftEntries(prev => prev.map(entry => ({
        ...entry,
        unit: entry.unit || dynamicUnits[0],
        category: entry.category || dynamicCategories[0],
        paymentMethod: entry.paymentMethod || paymentMethods[0]
      })));
    }
  }, [business]);

  const updateRow = (id: string, key: keyof DraftEntry, value: any) => {
    setDraftEntries(prev => prev.map(e => {
      if (e.id === id) {
        const updated = { ...e, [key]: value };
        if (key === 'rate' || key === 'qty') {
          const r = parseFloat(key === 'rate' ? value : e.rate) || 0;
          const q = parseFloat(key === 'qty' ? value : e.qty) || 0;
          updated.amount = Math.round(r * q * 100) / 100;
        }
        return updated;
      }
      return e;
    }));
  };

  const addRow = () => {
    const newEntry: DraftEntry = { 
      id: Date.now().toString(), 
      type: 'credit', 
      particulars: '', 
      rate: '', 
      qty: '', 
      unit: dynamicUnits[0] || 'pcs', 
      amount: 0, 
      category: dynamicCategories[0] || 'Sales', 
      addedBy: userProfile?.name || '', 
      purchasedBy: '',
      remark: '', 
      paymentMethod: paymentMethods[0] || 'Cash',
      staffId: ''
    };
    setDraftEntries(prev => [...prev, newEntry]);
  };

  const duplicateRow = (entry: DraftEntry) => {
    const duplicated: DraftEntry = {
      ...entry,
      id: Date.now().toString(),
      purchasedBy: entry.purchasedBy || '',
      remark: entry.remark ? `${entry.remark} (Copy)` : ''
    };
    setDraftEntries(prev => [...prev, duplicated]);
    toast({ title: "Entry Duplicated", description: "Copied entry values to a new row." });
  };

  const removeRow = (id: string) => {
    if (draftEntries.length > 1) {
      setDraftEntries(prev => prev.filter(e => e.id !== id));
    } else {
      toast({ title: "Cannot Remove", description: "At least one row is required." });
    }
  };

  const batchStats = useMemo(() => {
    const credit = draftEntries.filter(e => e.type === 'credit').reduce((sum, e) => sum + (e.amount || 0), 0);
    const debit = draftEntries.filter(e => e.type === 'debit').reduce((sum, e) => sum + (e.amount || 0), 0);
    const nc = draftEntries.filter(e => e.type === 'nc').reduce((sum, e) => sum + (e.amount || 0), 0);
    const due = draftEntries.filter(e => e.type === 'due').reduce((sum, e) => sum + (e.amount || 0), 0);
    return { credit, debit, nc, due, net: credit - debit };
  }, [draftEntries]);

  const handleSaveBatch = async () => {
    if (!businessId) {
      toast({ variant: "destructive", title: "Error", description: "Business account not loaded yet." });
      return;
    }

    const validEntries = draftEntries.filter(e => e.particulars.trim().length > 0);
    if (validEntries.length === 0) {
      toast({ variant: "destructive", title: "Missing Particulars", description: "Please enter particulars for at least one entry." });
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

    setIsSubmitting(true);
    try {
      await runTransaction(firestore, async (transaction) => {
        const entriesRef = collection(firestore, 'businesses', businessId, 'cashbook');
        const productsRef = collection(firestore, 'businesses', businessId, 'products');

        const findProduct = async (name: string) => {
          const q = query(productsRef, where('name', '==', name), limit(1));
          const snapshot = await getDocs(q);
          return snapshot.empty ? null : snapshot.docs[0];
        };

        for (const entry of validEntries) {
          const vendor = vendorsData.find(v => v.name === entry.vendorName);
          const partyState = vendor?.state || business?.state || "Maharashtra";
          
          const gstResult = calculateGst(
            entry.amount,
            entry.gstRate || 0,
            business?.gstMode || 'exclusive',
            business?.state || "Maharashtra",
            partyState
          );

          // Determine stock impact dynamically
          const typeObj = cashbookTypes.find((ct: any) => (typeof ct === 'string' ? ct.toLowerCase() : ct.name.toLowerCase()) === entry.type.toLowerCase());
          let impact = 'none';
          if (typeObj && typeof typeObj !== 'string' && typeObj.impact) {
              impact = typeObj.impact;
          } else {
              // Legacy fallback
              impact = entry.type.toLowerCase() === 'credit' ? 'decrease' : entry.type.toLowerCase() === 'debit' ? 'increase' : 'none';
          }

          if (impact !== 'none') {
            const productDoc = await findProduct(entry.particulars);
            if (productDoc) {
              const productData = productDoc.data();
              const qty = Number(entry.qty) || 0;
              if (qty > 0) {
                if (impact === 'decrease') {
                  if ((productData.stock || 0) < qty) {
                    throw new Error(`Insufficient stock for ${entry.particulars}. Available: ${productData.stock || 0}`);
                  }
                  transaction.update(productDoc.ref, { stock: increment(-qty) });
                } else if (impact === 'increase') {
                  transaction.update(productDoc.ref, { stock: increment(qty) });
                }
              }
            }
          }

          transaction.set(doc(entriesRef), {
            ...entry,
            purchasedBy: entry.purchasedBy || "",
            ...gstResult,
            businessId,
            date: commonDate || new Date().toISOString().split('T')[0],
            createdAt: serverTimestamp()
          });

          if (entry.category === 'Salary' && entry.staffId) {
            transaction.set(doc(collection(firestore, 'businesses', businessId, 'staffSettlements')), {
                staffId: entry.staffId,
                amount: entry.amount,
                date: commonDate || new Date().toISOString().split('T')[0],
                createdAt: serverTimestamp(),
                entryType: 'salary'
            });
          }
        }
      });

      toast({ 
        title: "Entries Recorded Successfully", 
        description: `Successfully added ${validEntries.length} cash entries.` 
      });
      router.push('/daily-entries');
    } catch (error: any) {
      console.error("Batch Transaction failed:", error);
      toast({ 
        variant: "destructive", 
        title: "Record Failed", 
        description: error?.message || "Failed to record cash entries." 
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddQuickParticular = async (particularName: string) => {
    if (!businessRef || !business || !particularName.trim()) return;
    const currentList = dynamicParticulars || [];
    if (currentList.includes(particularName.trim())) return;
    const updatedParticulars = [...currentList, particularName.trim()];
    try {
      await updateDocumentNonBlocking(businessRef, { commonParticulars: updatedParticulars });
      toast({ title: "Master Item Added", description: `"${particularName}" added to master particulars list.` });
    } catch (e) {
      console.error("Error updating particulars:", e);
      toast({ variant: "destructive", title: "Error", description: "Failed to add particular." });
    }
  };

  const getTypeStyle = (type: EntryType) => {
    const t = (type || "").toLowerCase();
    
    // Find the cashbook type object if it exists
    const cashbookType = (cashbookTypes as any[]).find(ct => (typeof ct === 'string' ? ct.toLowerCase() : ct.name.toLowerCase()) === t);
    
    // If a custom color is defined, use it
    if (cashbookType && typeof cashbookType !== 'string' && cashbookType.color) {
      try {
        const colorConfig = typeof cashbookType.color === 'string' ? JSON.parse(cashbookType.color) : cashbookType.color;
        if (colorConfig?.badge) {
          return { badge: colorConfig.badge, dot: colorConfig.dot, label: type, accentBorder: colorConfig.border };
        }
      } catch (err) {
        // Fallback to default styles
      }
    }

    // Hardcoded mappings for defaults
    if (t === 'credit') return { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', label: 'Credit (+)', accentBorder: 'border-l-emerald-500' };
    if (t === 'debit') return { badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500', label: 'Debit (-)', accentBorder: 'border-l-rose-500' };
    if (t === 'nc') return { badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', label: 'NC (Free)', accentBorder: 'border-l-amber-500' };
    if (t === 'due') return { badge: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500', label: 'Due Pay', accentBorder: 'border-l-blue-500' };

    // Color pool for everything else
    const colorPool = [
        { badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-500', accentBorder: 'border-l-indigo-500' },
        { badge: 'bg-violet-50 text-violet-700 border-violet-200', dot: 'bg-violet-500', accentBorder: 'border-l-violet-500' },
        { badge: 'bg-pink-50 text-pink-700 border-pink-200', dot: 'bg-pink-500', accentBorder: 'border-l-pink-500' },
        { badge: 'bg-teal-50 text-teal-700 border-teal-200', dot: 'bg-teal-500', accentBorder: 'border-l-teal-500' },
        { badge: 'bg-orange-50 text-orange-700 border-orange-200', dot: 'bg-orange-500', accentBorder: 'border-l-orange-500' },
        { badge: 'bg-cyan-50 text-cyan-700 border-cyan-200', dot: 'bg-cyan-500', accentBorder: 'border-l-cyan-500' },
        { badge: 'bg-lime-50 text-lime-700 border-lime-200', dot: 'bg-lime-500', accentBorder: 'border-l-lime-500' }
    ];
    
    // Fallback deterministic styling
    const index = (cashbookTypes as any[]).findIndex(ct => (typeof ct === 'string' ? ct.toLowerCase() : ct.name.toLowerCase()) === t);
    const colorIndex = index >= 0 ? index % colorPool.length : t.length % colorPool.length;
    const style = colorPool[colorIndex];
    
    return { ...style, label: type };
  };

  return (
    <div className="h-[calc(100vh-3.5rem)] md:h-[calc(100vh-4rem)] flex flex-col bg-slate-50/70 text-slate-900">
      {(!entriesQuota.isUnlocked || entriesQuota.isReached) && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-3 shrink-0">
          <CoreQuotaBanner quota={entriesQuota} />
        </div>
      )}
      {/* Clean Editorial Header */}
      <header className="bg-white border-b border-slate-200 shrink-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Button 
                variant="outline" 
                size="icon" 
                onClick={() => router.push('/daily-entries')}
                className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl shrink-0 border-slate-200"
                title="Back to Daily Entries"
                aria-label="Back to Daily Entries"
              >
                <ArrowLeft className="h-4 w-4 text-slate-700" />
              </Button>
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <Layers className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
                    Record Cash Entries
                  </h1>
                  <p className="text-xs text-slate-500 truncate">
                    Multi-row rate and quantity cash booking
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 justify-between sm:justify-end">
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                <Calendar className="h-4 w-4 text-slate-500 shrink-0" />
                <span className="text-xs font-medium text-slate-500 hidden md:inline">Date:</span>
                <input 
                  type="date" 
                  value={commonDate} 
                  onChange={(e) => setCommonDate(e.target.value)} 
                  className="bg-transparent text-slate-900 text-xs sm:text-sm font-mono tabular-nums font-medium outline-none cursor-pointer"
                />
              </div>

              <div className="flex items-center bg-slate-100 rounded-xl p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0",
                    viewMode === 'cards' 
                      ? "bg-white text-slate-900 shadow-sm" 
                      : "text-slate-600 hover:text-slate-900"
                  )}
                  title="Card View"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Cards</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0",
                    viewMode === 'table' 
                      ? "bg-white text-slate-900 shadow-sm" 
                      : "text-slate-600 hover:text-slate-900"
                  )}
                  title="Table View"
                >
                  <TableIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Table</span>
                </button>
              </div>

              <Button 
                onClick={addRow}
                size="sm"
                className="font-semibold text-xs h-9 px-3 rounded-xl sm:hidden"
              >
                <Plus className="h-4 w-4 mr-1" /> Add
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto max-w-7xl w-full mx-auto p-3 sm:p-5 lg:p-6 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex items-start sm:items-center justify-between gap-3 text-slate-700">
          <div className="flex items-start sm:items-center gap-2.5">
            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5 sm:mt-0" />
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">Tip:</span> Type any item name or description; rate × quantity computes the row total and syncs matching inventory stock automatically.
            </p>
          </div>
          <Link href="/daily-entries" className="text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0 hidden sm:inline">
            Daily Cash Book →
          </Link>
        </div>

        {/* View Mode 1: Responsive Cards View */}
        {viewMode === 'cards' && (
          <div className="space-y-4">
            {draftEntries.map((entry, idx) => {
              const searchVal = rowSearchTerms[entry.id] || '';
              const filteredParticulars = allParticulars.filter((p: string) => 
                p.toLowerCase().includes(searchVal.toLowerCase())
              );
              const isSearchOpen = activeSearchRowId === entry.id && searchVal.length > 0;
              const isDebitOrPurchase = isDebitOrPurchaseEntry(entry.type, entry.category, cashbookTypes);

              return (
                <div 
                  key={entry.id}
                  className="bg-white rounded-2xl border border-slate-200 overflow-visible"
                >
                  {/* Card Header */}
                  <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 rounded-t-2xl">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1">
                        #{idx + 1}
                      </span>

                      <div className="flex items-center bg-slate-200/70 p-0.5 rounded-xl">
                        {cashbookTypes.map((t) => {
                          const name = typeof t === 'string' ? t : t.name;
                          const lcType = name.toLowerCase();
                          const isActive = entry.type === lcType;
                          const typeStyle = getTypeStyle(lcType);

                          return (
                            <button
                              key={name}
                              type="button"
                              onClick={() => updateRow(entry.id, 'type', lcType)}
                              className={cn(
                                "px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap",
                                isActive ? `${typeStyle.badge} shadow-sm` : "text-slate-600 hover:text-slate-900"
                              )}
                            >
                              {name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div className="text-right">
                        <span className="text-xs text-slate-500 block leading-none">Row Total</span>
                        <span className={cn(
                          "text-base sm:text-lg font-bold font-mono tabular-nums tracking-tight",
                          entry.type === 'credit' ? "text-emerald-700" : entry.type === 'debit' ? "text-rose-600" : entry.type === 'nc' ? "text-amber-700" : "text-blue-700"
                        )}>
                          {currencySymbol}{entry.amount.toLocaleString()}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 pl-2.5 border-l border-slate-200">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => duplicateRow(entry)}
                          className="h-8 w-8 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                          title="Duplicate row"
                          aria-label={`Duplicate entry row ${idx + 1}`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removeRow(entry.id)}
                          disabled={draftEntries.length <= 1}
                          className="h-8 w-8 text-rose-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-30"
                          title="Delete row"
                          aria-label={`Delete entry row ${idx + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 sm:p-5 space-y-4">
                    {/* Row 1: Particulars & Vendor */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5 relative">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                            <span>Particulars / Member</span>
                            <span className="text-rose-500">*</span>
                          </Label>
                          <Link href="/settings?tab=master" className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
                            <Settings className="h-3 w-3" /> Master List
                          </Link>
                        </div>
                        <div className="relative">
                          <Input 
                            placeholder="Particulars (e.g., Tea & Snacks) or Member Name..." 
                            value={entry.particulars} 
                            onChange={(e) => {
                              updateRow(entry.id, 'particulars', e.target.value);
                              setRowSearchTerms(prev => ({ ...prev, [entry.id]: e.target.value }));
                              setActiveSearchRowId(entry.id);
                            }}
                            onFocus={() => {
                              setActiveSearchRowId(entry.id);
                              setRowSearchTerms(prev => ({ ...prev, [entry.id]: entry.particulars || '' }));
                            }}
                            className="pr-10 text-xs sm:text-sm h-10 rounded-xl bg-white border-slate-200"
                          />
                          {entry.particulars && !dynamicParticulars.includes(entry.particulars) && !entry.particulars.endsWith(" [Staff]") && (
                            <button
                              type="button"
                              onClick={() => handleAddQuickParticular(entry.particulars)}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-600 hover:bg-emerald-50 p-1 rounded-md transition-colors"
                              title="Add to Master Particulars"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        {isSearchOpen && (
                          <div className="absolute left-0 right-0 z-50 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden max-h-48 overflow-y-auto">
                            <div className="px-3 py-1.5 text-xs font-semibold text-slate-500 bg-slate-50 border-b border-slate-100">
                              Suggested Particulars
                            </div>
                            {filteredParticulars.length > 0 ? (
                              filteredParticulars.map((item: string) => (
                                <button
                                  key={item}
                                  type="button"
                                  onClick={() => {
                                    const suffixMatch = item.match(/ \[(.+)\]$/);
                                    const isStaff = !!suffixMatch;
                                    const name = isStaff ? item.replace(/ \[(.+)\]$/, "") : item;
                                    const staff = isStaff ? staffList.find((s: any) => s.name === name) : null;
                                    
                                    updateRow(entry.id, 'particulars', name);
                                    if (isStaff && staff) {
                                        updateRow(entry.id, 'staffId', staff.id);
                                        updateRow(entry.id, 'category', 'Salary');
                                    }
                                    setActiveSearchRowId(null);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-medium hover:bg-slate-50 hover:text-primary transition-colors flex items-center justify-between"
                                >
                                  <span>{item}</span>
                                  <span className="text-xs text-slate-400">Select</span>
                                </button>
                              ))
                            ) : (
                              <div className="p-3 text-xs text-slate-500 text-center">
                                No exact matches. Click <span className="font-semibold text-emerald-600">+</span> to save as master particular.
                              </div>
                            )}
                            <div className="p-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                              <Link href="/settings?tab=master" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
                                <Settings className="h-3 w-3" /> Manage Master Particulars
                              </Link>
                              <button
                                type="button"
                                onClick={() => setActiveSearchRowId(null)}
                                className="text-xs font-medium text-slate-500 hover:text-slate-800"
                              >
                                Close
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 text-slate-400" /> Vendor / Supplier
                          </Label>
                          <Link href="/vendors" className="text-xs font-medium text-primary hover:underline">
                            + Vendors
                          </Link>
                        </div>
                        <Select 
                          value={entry.vendorName || "none"} 
                          onValueChange={(v) => updateRow(entry.id, 'vendorName', v === "none" ? "" : v)}
                        >
                          <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200">
                            <SelectValue placeholder="Select Vendor (Optional)" />
                          </SelectTrigger>
                          <SelectContent className="max-h-64 rounded-xl">
                            <SelectItem value="none" className="text-xs text-slate-500">None / General</SelectItem>
                            {(vendorsData || []).map((v: any) => (
                              <SelectItem key={v.id} value={v.name} className="text-xs font-medium">{v.name}</SelectItem>
                            ))}
                            <SelectSeparator />
                            <div 
                              className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                              onClick={() => router.push('/vendors')}
                            >
                              <Settings className="h-3 w-3" /> Manage Vendors Directory
                            </div>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Row 2: Rate, Quantity, Unit, GST, Total */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600">
                          Rate ({currencySymbol})
                        </Label>
                        <Input 
                          type="number" 
                          step="any"
                          placeholder="0.00" 
                          value={entry.rate} 
                          onChange={(e) => updateRow(entry.id, 'rate', e.target.value)} 
                          className="h-10 text-xs sm:text-sm font-mono tabular-nums font-medium rounded-xl bg-white border-slate-200 text-right"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600">
                          Qty
                        </Label>
                        <Input 
                          type="number" 
                          step="any"
                          placeholder="0" 
                          value={entry.qty} 
                          onChange={(e) => updateRow(entry.id, 'qty', e.target.value)} 
                          className="h-10 text-xs sm:text-sm font-mono tabular-nums font-medium rounded-xl bg-white border-slate-200 text-right"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600">
                          Unit
                        </Label>
                        <Select value={entry.unit} onValueChange={(v) => updateRow(entry.id, 'unit', v)}>
                          <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {dynamicUnits.map((u: string) => (
                              <SelectItem key={u} value={u} className="text-xs">{u}</SelectItem>
                            ))}
                            <SelectSeparator />
                            <div 
                              className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                              onClick={() => router.push('/settings?tab=master')}
                            >
                              <Settings className="h-3 w-3" /> Manage Units
                            </div>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600">
                          GST %
                        </Label>
                        <Select value={(entry.gstRate || 0).toString()} onValueChange={(v) => updateRow(entry.id, 'gstRate', parseFloat(v))}>
                          <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200">
                            <SelectValue placeholder="0%" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {(business?.gstSlabs || [0, 5, 12, 18, 28]).map((slab: number) => (
                              <SelectItem key={slab} value={slab.toString()} className="text-xs">{slab}%</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600">
                          Total Amount
                        </Label>
                        <div className="h-10 px-3 flex items-center justify-end rounded-xl bg-slate-50 text-slate-900 font-mono tabular-nums font-bold text-sm border border-slate-200">
                          {currencySymbol}{entry.amount.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {/* Row 3: Category, Payment Mode, Added By, Purchased By (Debit), Remark */}
                    <div className={cn(
                      "grid grid-cols-1 sm:grid-cols-2 gap-3",
                      isDebitOrPurchase ? "lg:grid-cols-5" : "lg:grid-cols-4"
                    )}>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                          <Tag className="h-3 w-3 text-slate-400" /> Category
                        </Label>
                        <Select value={entry.category} onValueChange={(v) => updateRow(entry.id, 'category', v)}>
                          <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {dynamicCategories.map((c: string) => (
                              <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>
                            ))}
                            <SelectSeparator />
                            <div 
                              className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                              onClick={() => router.push('/settings?tab=master')}
                            >
                              <Settings className="h-3 w-3" /> Manage Categories
                            </div>
                          </SelectContent>
                        </Select>
                      </div>

                      {entry.category === 'Salary' && (
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                            <User className="h-3 w-3 text-slate-400" /> Staff Member
                          </Label>
                          <Select value={entry.staffId || ""} onValueChange={(v) => updateRow(entry.id, 'staffId', v)}>
                            <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200">
                              <SelectValue placeholder="Select Staff..." />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {staffList.map((s: any) => (
                                <SelectItem key={s.id} value={s.id} className="text-xs">{s.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                          <CreditCard className="h-3 w-3 text-slate-400" /> Payment Mode
                        </Label>
                        <Select value={entry.paymentMethod} onValueChange={(v) => updateRow(entry.id, 'paymentMethod', v)}>
                          <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200">
                            <SelectValue placeholder="Payment Mode" />
                          </SelectTrigger>
                          <SelectContent className="max-h-64 rounded-xl">
                            {(paymentMethods || []).map((p: string) => (
                              <SelectItem key={p} value={p} className="text-xs">{p}</SelectItem>
                            ))}
                            <SelectSeparator />
                            <div 
                              className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                              onClick={() => router.push('/settings?tab=payments')}
                            >
                              <Settings className="h-3 w-3" /> Manage Payment Modes
                            </div>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                          <User className="h-3 w-3 text-slate-400" /> Added By / Staff
                        </Label>
                        <Select value={entry.addedBy || "Owner"} onValueChange={(v) => updateRow(entry.id, 'addedBy', v)}>
                          <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200">
                            <SelectValue placeholder="Staff..." />
                          </SelectTrigger>
                          <SelectContent className="max-h-64 rounded-xl">
                            <SelectItem value="Owner" className="text-xs">Owner / Admin</SelectItem>
                            {(staffList || []).map((s: any) => (
                              <SelectItem key={s.id} value={s.name || s.email} className="text-xs">
                                {s.name || s.email}
                              </SelectItem>
                            ))}
                            <SelectSeparator />
                            <div 
                              className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                              onClick={() => router.push('/settings?tab=team')}
                            >
                              <Settings className="h-3 w-3" /> Manage Staff Members
                            </div>
                          </SelectContent>
                        </Select>
                      </div>

                      {isDebitOrPurchase && (
                        <div className="space-y-1.5 animate-in fade-in-50 duration-200">
                          <Label className="text-xs font-semibold text-amber-800 flex items-center gap-1">
                            <ShoppingBag className="h-3 w-3 text-amber-600" /> Purchased By (स्टाफ/खरीददार)
                          </Label>
                          <Select 
                            value={entry.purchasedBy || "none"} 
                            onValueChange={(v) => updateRow(entry.id, 'purchasedBy', v === "none" ? "" : v)}
                          >
                            <SelectTrigger className="h-10 text-xs sm:text-sm rounded-xl bg-amber-50/60 border-amber-300 text-slate-900 focus-visible:ring-amber-500">
                              <SelectValue placeholder="किसने खरीदा..." />
                            </SelectTrigger>
                            <SelectContent className="max-h-64 rounded-xl">
                              <SelectItem value="none" className="text-xs text-slate-400">None / Self (खुद खरीदा)</SelectItem>
                              <SelectItem value="Owner" className="text-xs font-medium">Owner / Admin</SelectItem>
                              {(staffList || []).map((s: any) => (
                                <SelectItem key={s.id} value={s.name || s.email} className="text-xs font-medium">
                                  {s.name || s.email} {s.role ? `[${s.role}]` : ''}
                                </SelectItem>
                              ))}
                              <SelectSeparator />
                              <div 
                                className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                                onClick={() => router.push('/settings?tab=team')}
                              >
                                <Settings className="h-3 w-3" /> Manage Staff Members
                              </div>
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                          <FileText className="h-3 w-3 text-slate-400" /> Remark / Note
                        </Label>
                        <Input 
                          placeholder="Optional note..." 
                          value={entry.remark} 
                          onChange={(e) => updateRow(entry.id, 'remark', e.target.value)} 
                          className="h-10 text-xs sm:text-sm rounded-xl bg-white border-slate-200"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* View Mode 2: Spreadsheet Table View */}
        {viewMode === 'table' && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-visible">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1300px]">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="p-3 w-12 text-center">#</th>
                    <th className="p-3 w-28">Type</th>
                    <th className="p-3 min-w-[220px]">Particulars</th>
                    <th className="p-3 w-36">Vendor</th>
                    <th className="p-3 w-24 text-right">Rate ({currencySymbol})</th>
                    <th className="p-3 w-20 text-right">Qty</th>
                    <th className="p-3 w-24">Unit</th>
                    <th className="p-3 w-24 text-right">GST %</th>
                    <th className="p-3 w-28 text-right">Total ({currencySymbol})</th>
                    <th className="p-3 w-32">Category</th>
                    <th className="p-3 w-32">Payment</th>
                    <th className="p-3 w-32">Added By</th>
                    <th className="p-3 w-36">Purchased By</th>
                    <th className="p-3 min-w-[150px]">Remark</th>
                    <th className="p-3 w-20 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {draftEntries.map((entry, idx) => {
                    const searchVal = rowSearchTerms[entry.id] || '';
                    const filteredParticulars = allParticulars.filter((p: string) => 
                      p.toLowerCase().includes(searchVal.toLowerCase())
                    );
                    const isSearchOpen = activeSearchRowId === entry.id && searchVal.length > 0;
                    const isDebitOrPurchase = isDebitOrPurchaseEntry(entry.type, entry.category, cashbookTypes);

                    return (
                      <tr key={entry.id} className="bg-white hover:bg-slate-50/70 transition-colors">
                        <td className="p-2.5 text-center font-mono font-semibold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="p-2.5">
                          <Select value={entry.type} onValueChange={(v) => updateRow(entry.id, 'type', v)}>
                            <SelectTrigger className={cn(
                              "h-9 text-xs font-semibold rounded-lg border",
                              getTypeStyle(entry.type).badge
                            )}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {cashbookTypes.map((t) => {
                                const name = typeof t === 'string' ? t : t.name;
                                return (
                                  <SelectItem key={name} value={name.toLowerCase()} className="font-medium">{name}</SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-2.5 relative">
                          <div className="relative">
                            <Input 
                              placeholder="Particulars..." 
                              value={entry.particulars} 
                              onChange={(e) => {
                                updateRow(entry.id, 'particulars', e.target.value);
                                setRowSearchTerms(prev => ({ ...prev, [entry.id]: e.target.value }));
                                setActiveSearchRowId(entry.id);
                              }}
                              onFocus={() => {
                                setActiveSearchRowId(entry.id);
                                setRowSearchTerms(prev => ({ ...prev, [entry.id]: entry.particulars || '' }));
                              }}
                              className="h-9 text-xs rounded-lg pr-7"
                            />
                            {entry.particulars && !dynamicParticulars.includes(entry.particulars) && (
                              <button 
                                type="button" 
                                onClick={() => handleAddQuickParticular(entry.particulars)}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-emerald-600 hover:bg-emerald-50 p-0.5 rounded"
                                title="Add to Master"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          {isSearchOpen && (
                            <div className="absolute left-0 right-0 z-[100] mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto w-full">
                              {filteredParticulars.length > 0 ? (
                                filteredParticulars.map((item: string) => (
                                  <div 
                                    key={item} 
                                    onClick={() => {
                                      const suffixMatch = item.match(/ \[(.+)\]$/);
                                      const isStaff = !!suffixMatch;
                                      const name = isStaff ? item.replace(/ \[(.+)\]$/, "") : item;
                                      const staff = isStaff ? staffList.find((s: any) => s.name === name) : null;
                                      
                                      updateRow(entry.id, 'particulars', name);
                                      if (isStaff && staff) {
                                          updateRow(entry.id, 'staffId', staff.id);
                                          updateRow(entry.id, 'category', 'Salary');
                                      }
                                      setActiveSearchRowId(null);
                                    }}
                                    className="px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer border-b border-slate-100"
                                  >
                                    {item}
                                  </div>
                                ))
                              ) : (
                                <div className="p-2 text-xs text-slate-400 text-center">No matches</div>
                              )}
                              <Link href="/settings?tab=master" className="flex items-center gap-2 p-2.5 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer border-t border-slate-100">
                                <Settings className="h-3 w-3" /> Manage Particulars
                              </Link>
                            </div>
                          )}
                        </td>
                        <td className="p-2.5">
                          <Select value={entry.vendorName || "none"} onValueChange={(v) => updateRow(entry.id, 'vendorName', v === "none" ? "" : v)}>
                            <SelectTrigger className="h-9 text-xs rounded-lg">
                              <SelectValue placeholder="Vendor..." />
                            </SelectTrigger>
                            <SelectContent className="max-h-60 rounded-xl">
                              <SelectItem value="none" className="text-xs text-slate-400">None</SelectItem>
                              {(vendorsData || []).map((v: any) => (
                                <SelectItem key={v.id} value={v.name} className="text-xs">{v.name}</SelectItem>
                              ))}
                              <SelectSeparator />
                              <div 
                                className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                                onClick={() => router.push('/vendors')}
                              >
                                <Settings className="h-3 w-3" /> Manage Vendors
                              </div>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-2.5">
                          <Input 
                            type="number" 
                            step="any"
                            placeholder="0" 
                            value={entry.rate} 
                            onChange={(e) => updateRow(entry.id, 'rate', e.target.value)} 
                            className="h-9 w-24 text-xs font-mono tabular-nums font-medium text-right rounded-lg"
                          />
                        </td>
                        <td className="p-2.5">
                          <Input 
                            type="number" 
                            step="any"
                            placeholder="1" 
                            value={entry.qty} 
                            onChange={(e) => updateRow(entry.id, 'qty', e.target.value)} 
                            className="h-9 w-20 text-xs font-mono tabular-nums font-medium text-right rounded-lg"
                          />
                        </td>
                        <td className="p-2.5">
                          <Select value={entry.unit} onValueChange={(v) => updateRow(entry.id, 'unit', v)}>
                            <SelectTrigger className="h-9 text-xs rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {dynamicUnits.map((u: string) => (
                                <SelectItem key={u} value={u} className="text-xs">{u}</SelectItem>
                              ))}
                              <SelectSeparator />
                              <div 
                                className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                                onClick={() => router.push('/settings?tab=master')}
                              >
                                <Settings className="h-3 w-3" /> Manage Units
                              </div>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-2.5">
                          <Select value={(entry.gstRate || 0).toString()} onValueChange={(v) => updateRow(entry.id, 'gstRate', parseFloat(v))}>
                            <SelectTrigger className="h-9 w-20 text-xs font-mono rounded-lg">
                              <SelectValue placeholder="0%" />
                            </SelectTrigger>
                            <SelectContent className="max-h-60 rounded-xl">
                              {(business?.gstSlabs || [0, 5, 12, 18, 28]).map((slab: number) => (
                                <SelectItem key={slab} value={slab.toString()} className="text-xs font-mono">{slab}%</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {currencySymbol}{entry.amount.toLocaleString()}
                        </td>
                        <td className="p-2.5">
                          <Select value={entry.category} onValueChange={(v) => updateRow(entry.id, 'category', v)}>
                            <SelectTrigger className="h-9 text-xs rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {dynamicCategories.map((c: string) => (
                                <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>
                              ))}
                              <SelectSeparator />
                              <div 
                                className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                                onClick={() => router.push('/settings?tab=master')}
                              >
                                <Settings className="h-3 w-3" /> Manage Categories
                              </div>
                            </SelectContent>
                          </Select>
                          {entry.category === 'Salary' && (
                            <Select value={entry.staffId || ""} onValueChange={(v) => updateRow(entry.id, 'staffId', v)}>
                              <SelectTrigger className="h-9 mt-1 text-xs rounded-lg w-full">
                                <SelectValue placeholder="Staff..." />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl">
                                {staffList.map((s: any) => (
                                  <SelectItem key={s.id} value={s.id} className="text-xs">{s.name}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </td>
                        <td className="p-2.5">
                          <Select value={entry.paymentMethod} onValueChange={(v) => updateRow(entry.id, 'paymentMethod', v)}>
                            <SelectTrigger className="h-9 text-xs rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {(paymentMethods || []).map((p: string) => (
                                <SelectItem key={p} value={p} className="text-xs">{p}</SelectItem>
                              ))}
                              <SelectSeparator />
                              <div 
                                className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                                onClick={() => router.push('/settings?tab=payments')}
                              >
                                <Settings className="h-3 w-3" /> Manage Payments
                              </div>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-2.5">
                          <Select value={entry.addedBy || "Owner"} onValueChange={(v) => updateRow(entry.id, 'addedBy', v)}>
                            <SelectTrigger className="h-9 text-xs rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              <SelectItem value="Owner" className="text-xs">Owner</SelectItem>
                              {(staffList || []).map((s: any) => (
                                <SelectItem key={s.id} value={s.name || s.email} className="text-xs">{s.name || s.email}</SelectItem>
                              ))}
                              <SelectSeparator />
                              <div 
                                className="px-2 py-2 text-xs font-semibold text-primary hover:bg-slate-50 cursor-pointer flex items-center gap-2" 
                                onClick={() => router.push('/settings?tab=team')}
                              >
                                <Settings className="h-3 w-3" /> Manage Team
                              </div>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-2.5">
                          {isDebitOrPurchase ? (
                            <Select 
                              value={entry.purchasedBy || "none"} 
                              onValueChange={(v) => updateRow(entry.id, 'purchasedBy', v === "none" ? "" : v)}
                            >
                              <SelectTrigger className="h-9 text-xs rounded-lg bg-amber-50/60 border-amber-300 text-slate-900">
                                <SelectValue placeholder="Purchaser..." />
                              </SelectTrigger>
                              <SelectContent className="max-h-60 rounded-xl">
                                <SelectItem value="none" className="text-xs text-slate-400">None / Self</SelectItem>
                                <SelectItem value="Owner" className="text-xs font-medium">Owner</SelectItem>
                                {(staffList || []).map((s: any) => (
                                  <SelectItem key={s.id} value={s.name || s.email} className="text-xs font-medium">
                                    {s.name || s.email}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span className="text-xs text-slate-300 block text-center">—</span>
                          )}
                        </td>
                        <td className="p-2.5">
                          <Input 
                            placeholder="Remark..." 
                            value={entry.remark} 
                            onChange={(e) => updateRow(entry.id, 'remark', e.target.value)} 
                            className="h-9 text-xs rounded-lg"
                          />
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => duplicateRow(entry)} 
                              className="h-7 w-7 text-slate-500 hover:text-slate-800 rounded-md"
                              title="Duplicate"
                              aria-label={`Duplicate row ${idx + 1}`}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => removeRow(entry.id)} 
                              disabled={draftEntries.length <= 1}
                              className="h-7 w-7 text-rose-500 hover:text-rose-600 rounded-md disabled:opacity-30"
                              title="Delete"
                              aria-label={`Delete row ${idx + 1}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Add Row Button */}
        <div className="pt-2">
          <Button 
            onClick={addRow} 
            variant="outline" 
            className="w-full h-11 border-dashed border-slate-300 text-slate-700 hover:bg-white hover:border-slate-400 font-semibold text-xs rounded-2xl transition-colors flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" /> Add Another Entry (Row #{draftEntries.length + 1})
          </Button>
        </div>
      </main>

      {/* Persistent Footer */}
      <footer className="shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200 p-3 sm:p-4 z-30">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 sm:gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3 w-full md:w-auto">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 sm:p-2.5 text-center">
              <span className="text-xs font-medium text-slate-500 block">Credit</span>
              <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700">{currencySymbol}{batchStats.credit.toLocaleString()}</span>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 sm:p-2.5 text-center">
              <span className="text-xs font-medium text-slate-500 block">Debit</span>
              <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-rose-600">{currencySymbol}{batchStats.debit.toLocaleString()}</span>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 sm:p-2.5 text-center hidden sm:block">
              <span className="text-xs font-medium text-slate-500 block">NC Total</span>
              <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700">{currencySymbol}{batchStats.nc.toLocaleString()}</span>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 sm:p-2.5 text-center hidden sm:block">
              <span className="text-xs font-medium text-slate-500 block">Due Total</span>
              <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-blue-700">{currencySymbol}{batchStats.due.toLocaleString()}</span>
            </div>
            <div className={cn(
              "col-span-2 sm:col-span-1 rounded-xl p-2 sm:p-2.5 text-center border",
              batchStats.net >= 0 ? "bg-slate-900 border-slate-900 text-white" : "bg-rose-50 border-rose-200 text-rose-700"
            )}>
              <span className={cn("text-xs font-medium block", batchStats.net >= 0 ? "text-slate-300" : "text-rose-600")}>Net Total</span>
              <span className="text-sm sm:text-base font-bold font-mono tabular-nums">{currencySymbol}{batchStats.net.toLocaleString()}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 w-full md:w-auto">
            <Button
              onClick={handleSaveBatch}
              disabled={isSubmitting}
              className="w-full md:w-auto min-w-[220px] h-11 bg-primary hover:bg-primary/90 text-white rounded-xl font-semibold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Recording Entries...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  Post {draftEntries.filter(e => e.particulars.trim().length > 0).length} Entries ({currencySymbol}{batchStats.net.toLocaleString()})
                </>
              )}
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
