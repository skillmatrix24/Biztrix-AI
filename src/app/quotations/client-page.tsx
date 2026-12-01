"use client";

import { useState, useMemo } from "react";
import { 
  FileSpreadsheet, 
  Search, 
  Plus, 
  Trash2, 
  Eye, 
  CheckCircle2, 
  Clock, 
  RefreshCcw, 
  Loader2,
  Printer,
  MessageSquare,
  TrendingUp,
  Info,
  MoreVertical,
  Check,
  AlertCircle
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import { cn, getCurrencySymbol } from "@/lib/utils";
import { 
  useFirestore, 
  useCollection, 
  useMemoFirebase, 
  useUser, 
  useDoc, 
  deleteDocumentNonBlocking,
  updateDocumentNonBlocking 
} from "@/firebase";
import { collection, query, orderBy, doc } from "firebase/firestore";
import Link from "next/link";
import { toast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { useMarketplaceCatalog } from "@/hooks/use-marketplace-catalog";
import { evaluateCoreQuota, isCreatedInCurrentMonth } from "@/lib/marketplace-catalog";
import { CoreQuotaBanner } from "@/components/quota-upgrade-banner";
import { QuotationPreviewModal } from "./components/QuotationPreviewModal";
import { QuickQuoteModal } from "./components/QuickQuoteModal";

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  'draft': { label: 'Draft', color: 'text-slate-700', bg: 'bg-slate-100 border-slate-200' },
  'sent': { label: 'Active Offer', color: 'text-sky-800', bg: 'bg-sky-50 border-sky-200' },
  'accepted': { label: 'Accepted', color: 'text-emerald-800', bg: 'bg-emerald-50 border-emerald-200' },
  'converted': { label: 'Invoiced', color: 'text-purple-800', bg: 'bg-purple-50 border-purple-200' },
  'expired': { label: 'Expired', color: 'text-rose-800', bg: 'bg-rose-50 border-rose-200' },
};

export default function QuotationRegistryPage() {
  const firestore = useFirestore();
  const { user } = useUser();

  const userProfileRef = useMemoFirebase(() => 
    user?.uid ? doc(firestore, 'users', user.uid) : null
  , [firestore, user?.uid]);
  const { data: profile, isLoading: isProfileLoading } = useDoc<any>(userProfileRef);
  const businessId = profile?.businessId;

  const businessRef = useMemoFirebase(() => 
    businessId ? doc(firestore, 'businesses', businessId) : null
  , [firestore, businessId]);
  const { data: business } = useDoc<any>(businessRef);

  const { limits } = useMarketplaceCatalog();
  const quotesQuery = useMemoFirebase(() => 
    businessId ? query(collection(firestore, 'businesses', businessId, 'quotations'), orderBy('createdAt', 'desc')) : null
  , [firestore, businessId]);
  const { data: quotations, isLoading: isQuotesLoading } = useCollection<any>(quotesQuery);

  const monthlyQuotesCount = useMemo(
    () => (quotations || []).filter((q: any) => isCreatedInCurrentMonth(q.createdAt)).length,
    [quotations]
  );

  const quoteQuota = useMemo(
    () => evaluateCoreQuota("quotations", monthlyQuotesCount, { limits, business }),
    [monthlyQuotesCount, limits, business]
  );

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [previewQuote, setPreviewQuote] = useState<any | null>(null);
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState(false);

  const currencySymbol = getCurrencySymbol(business?.currency);

  const filteredQuotes = useMemo(() => {
    return (quotations || []).filter((q: any) => {
      // Status filter
      if (statusFilter !== "all" && (q.status || "draft") !== statusFilter) {
        return false;
      }
      // Search
      const search = searchTerm.toLowerCase().trim();
      if (!search) return true;
      return (
        q.customerName?.toLowerCase().includes(search) ||
        q.customerPhone?.toLowerCase().includes(search) ||
        q.quotationId?.toLowerCase().includes(search)
      );
    });
  }, [quotations, searchTerm, statusFilter]);

  const stats = useMemo(() => {
    const list = quotations || [];
    const total = list.length;
    const active = list.filter(q => (q.status || 'draft') === 'sent' || (q.status || 'draft') === 'draft').length;
    const converted = list.filter(q => q.status === 'converted' || q.status === 'accepted').length;
    const conversionRate = total > 0 ? Math.round((converted / total) * 100) : 0;
    const pipelineWorth = list
      .filter(q => q.status !== 'converted')
      .reduce((sum, q) => sum + Number(q.totals?.finalPayout || 0), 0);
    
    return { active, converted, pipelineWorth, conversionRate, total };
  }, [quotations]);

  const handleDelete = (id: string, quoteName?: string) => {
    if (!businessId) return;
    deleteDocumentNonBlocking(doc(firestore, 'businesses', businessId, 'quotations', id));
    toast({ 
      title: "Quotation Removed", 
      description: `${quoteName || id} removed from registry.`,
      variant: "destructive" 
    });
  };

  const handleUpdateStatus = (quoteId: string, newStatus: string) => {
    if (!businessId) return;
    const qRef = doc(firestore, 'businesses', businessId, 'quotations', quoteId);
    updateDocumentNonBlocking(qRef, { status: newStatus });
    toast({ title: "Status Updated", description: `Quotation marked as ${newStatus.toUpperCase()}` });
  };

  const handleQuickWhatsApp = (quote: any) => {
    const bizName = business?.name || "Our Business";
    const quoteId = quote.quotationId || quote.id;
    const finalPayout = Number(quote.totals?.finalPayout || 0);
    const customerName = quote.customerName || "Customer";
    const phone = (quote.customerPhone || "").replace(/[^0-9]/g, "");

    const msg = `*QUOTATION ESTIMATE: ${quoteId}*\nFrom: *${bizName}*\n\nDear *${customerName}*,\nHere is your quotation estimate for *${currencySymbol}${finalPayout.toLocaleString('en-IN')}*.\n\nPlease check the details and reply to confirm your order. Thank you!`;
    const encoded = encodeURIComponent(msg);
    const waUrl = phone.length >= 10 
      ? `https://wa.me/${phone.startsWith('91') ? phone : `91${phone}`}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(waUrl, "_blank");
  };

  if (isProfileLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin text-primary h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 text-left">
      <CoreQuotaBanner quota={quoteQuota} />

      {/* Header */}
      <PageHeader
        breadcrumb="Command Center / Quotations & Estimates"
        title="Quotation Hub"
        description="Prepare professional sales estimates, preview A4 quotes, share via WhatsApp, and convert to POS invoices."
        icon={FileSpreadsheet}
        actions={
          <div className="flex items-center gap-2">
            <Button
              onClick={() => setIsQuickCreateOpen(true)}
              disabled={quoteQuota.isReached}
              className="h-10 px-4 text-xs font-semibold rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
            >
              <Plus className="mr-1.5 h-4 w-4" /> Quick Estimate
            </Button>
            <Button asChild variant="outline" className="h-10 px-3.5 text-xs font-semibold rounded-xl border-slate-200">
              <Link href="/billing">POS Billing Engine</Link>
            </Button>
          </div>
        }
      />

      {/* 4 KPI Analytics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiStatCard 
          label="Active Offers" 
          value={`${stats.active} Pending`} 
          subtext="Offers awaiting client approval"
          icon={Clock} 
        />
        <KpiStatCard 
          label="Converted to Invoice" 
          value={`${stats.converted} Deals`} 
          subtext="Successfully finalized orders"
          tone="positive" 
          icon={CheckCircle2} 
        />
        <KpiStatCard
          label="Pipeline Worth"
          value={`${currencySymbol}${stats.pipelineWorth.toLocaleString("en-IN")}`}
          subtext="Unconverted quotation potential"
          tone="dark"
          icon={FileSpreadsheet}
        />
        <KpiStatCard
          label="Conversion Win Rate"
          value={`${stats.conversionRate}%`}
          subtext={`${stats.converted} of ${stats.total} converted`}
          tone={stats.conversionRate >= 50 ? "positive" : "default"}
          icon={TrendingUp}
        />
      </div>

      {/* Main Quotations Table Section */}
      <SectionCard
        title="Quotation Registry"
        description={`${(quotations || []).length} total estimates recorded`}
        bodyClassName="p-0"
        headerRight={
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            {/* Search */}
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search customer, phone, or quote ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-9 rounded-xl bg-slate-50 border-slate-200 text-xs w-full"
              />
            </div>
          </div>
        }
      >
        {/* Filter Pills */}
        <div className="p-3 sm:px-6 border-b border-slate-200 bg-slate-50/50 flex items-center gap-1.5 overflow-x-auto text-xs">
          <button
            onClick={() => setStatusFilter("all")}
            className={cn(
              "px-3 py-1.5 rounded-xl font-semibold transition shrink-0",
              statusFilter === "all"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
            )}
          >
            All Quotes ({(quotations || []).length})
          </button>
          {['sent', 'accepted', 'converted', 'draft', 'expired'].map(statusKey => {
            const count = (quotations || []).filter((q: any) => (q.status || 'draft') === statusKey).length;
            const config = STATUS_CONFIG[statusKey];
            if (count === 0 && statusKey !== 'sent') return null;
            return (
              <button
                key={statusKey}
                onClick={() => setStatusFilter(statusKey)}
                className={cn(
                  "px-3 py-1.5 rounded-xl font-semibold transition shrink-0",
                  statusFilter === statusKey
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                )}
              >
                {config.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Table */}
        <div className="overflow-x-auto scrollbar-hide">
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow className="bg-slate-50/80">
                <TableHead className="pl-6 py-3 text-xs font-semibold text-slate-700">Quotation ID</TableHead>
                <TableHead className="text-xs font-semibold text-slate-700">Client / Contact</TableHead>
                <TableHead className="text-center text-xs font-semibold text-slate-700">Status</TableHead>
                <TableHead className="text-right text-xs font-semibold text-slate-700">Estimated Value</TableHead>
                <TableHead className="text-right pr-6 text-xs font-semibold text-slate-700">Quick Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isQuotesLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-48 text-center">
                    <Loader2 className="animate-spin h-6 w-6 mx-auto text-primary opacity-40" />
                  </TableCell>
                </TableRow>
              ) : filteredQuotes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-40 text-center text-sm text-slate-500">
                    <div className="flex flex-col items-center justify-center space-y-1.5">
                      <FileSpreadsheet className="h-8 w-8 text-slate-300" />
                      <p className="font-semibold text-slate-700">No quotations found.</p>
                      <p className="text-xs text-slate-400">Click &quot;Quick Estimate&quot; to prepare your first quote.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredQuotes.map((q) => {
                  const s = STATUS_CONFIG[q.status || 'draft'] || STATUS_CONFIG['draft'];
                  const finalAmount = Number(q.totals?.finalPayout || 0);

                  return (
                    <TableRow key={q.id} className="hover:bg-slate-50/70 transition">
                      {/* Column 1: Quotation ID & Date */}
                      <TableCell className="pl-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center font-bold text-xs shrink-0">
                            Q
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 font-mono">
                              {q.quotationId || q.id}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              {q.createdAt?.toDate ? format(q.createdAt.toDate(), 'dd MMM yyyy') : 'Recently'}
                            </p>
                          </div>
                        </div>
                      </TableCell>

                      {/* Column 2: Client */}
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="text-xs sm:text-sm font-semibold text-slate-900">{q.customerName || "Walk-in Guest"}</p>
                          {q.customerPhone && (
                            <p className="text-[11px] text-slate-500 font-mono">
                              {q.customerPhone}
                            </p>
                          )}
                        </div>
                      </TableCell>

                      {/* Column 3: Status */}
                      <TableCell className="text-center">
                        <Badge variant="outline" className={cn("px-2.5 py-0.5 text-[11px] font-semibold border", s.bg, s.color)}>
                          {s.label}
                        </Badge>
                      </TableCell>

                      {/* Column 4: Value */}
                      <TableCell className="text-right font-mono tabular-nums font-bold text-sm text-slate-900">
                        {currencySymbol}{finalAmount.toLocaleString("en-IN")}
                      </TableCell>

                      {/* Column 5: Actions */}
                      <TableCell className="text-right pr-6">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* View & Print Modal Trigger */}
                          <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => setPreviewQuote(q)}
                            className="h-8 px-2.5 rounded-xl text-xs font-semibold border-slate-200 hover:bg-slate-100"
                          >
                            <Eye className="mr-1 h-3.5 w-3.5 text-slate-600" /> Preview
                          </Button>

                          {/* Quick WhatsApp Share */}
                          <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => handleQuickWhatsApp(q)}
                            className="h-8 px-2.5 rounded-xl text-xs font-semibold border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
                          >
                            <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                          </Button>

                          {/* Convert to Invoice */}
                          <Button 
                            asChild 
                            size="sm" 
                            className="h-8 px-3 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
                          >
                            <Link href={`/billing?quoteId=${q.id}`}>
                              <RefreshCcw className="mr-1 h-3.5 w-3.5" /> Convert
                            </Link>
                          </Button>

                          {/* More Options Dropdown */}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-xl text-slate-400 hover:text-slate-900">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44 rounded-xl">
                              <DropdownMenuLabel className="text-xs">Update Status</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => handleUpdateStatus(q.id, 'sent')} className="text-xs cursor-pointer">
                                Mark as Sent
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleUpdateStatus(q.id, 'accepted')} className="text-xs cursor-pointer text-emerald-700">
                                Mark as Accepted
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleUpdateStatus(q.id, 'expired')} className="text-xs cursor-pointer text-slate-500">
                                Mark as Expired
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem 
                                onClick={() => handleDelete(q.id, q.quotationId)} 
                                className="text-xs text-rose-600 focus:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete Quote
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
        </div>
      </SectionCard>

      {/* Info Banner */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-slate-200 flex items-start gap-3.5 shadow-xs">
        <Info className="h-5 w-5 text-slate-500 shrink-0 mt-0.5" />
        <div className="space-y-1 text-left text-xs">
          <p className="font-bold text-slate-900">Quotations & Inventory Logic</p>
          <p className="text-slate-600 leading-relaxed">
            Quotations are non-accounting estimates. Inventory stock is only deducted and Cashbook entries are only posted when an estimate is finalized and converted into a POS tax invoice.
          </p>
        </div>
      </div>

      {/* MODAL 1: Full Preview & Print Modal */}
      {previewQuote && (
        <QuotationPreviewModal
          quotation={previewQuote}
          business={business}
          currencySymbol={currencySymbol}
          isOpen={!!previewQuote}
          onClose={() => setPreviewQuote(null)}
          onStatusChange={(newStatus) => {
            setPreviewQuote((prev: any) => prev ? { ...prev, status: newStatus } : null);
          }}
        />
      )}

      {/* MODAL 2: Quick Quote Creator Modal */}
      {businessId && (
        <QuickQuoteModal
          businessId={businessId}
          business={business}
          currencySymbol={currencySymbol}
          isOpen={isQuickCreateOpen}
          onClose={() => setIsQuickCreateOpen(false)}
        />
      )}
    </div>
  );
}
