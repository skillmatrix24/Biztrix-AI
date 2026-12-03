"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  BarChart3,
  PieChart as PieChartIcon,
  TrendingUp,
  TrendingDown,
  Calendar,
  ArrowUpRight,
  ArrowDownLeft,
  FileText,
  Download,
  Eye,
  ChevronRight,
  Info,
  Sparkles,
  RefreshCw,
  Wallet,
  Clock,
  Layers,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  ArrowRight
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  Line,
  ComposedChart,
  ReferenceLine
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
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
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { parseISO } from "date-fns";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

const EXPENSE_PALETTE = [
  "#f43f5e", "#fb923c", "#eab308", "#8b5cf6",
  "#06b6d4", "#ec4899", "#64748b", "#3b82f6"
];

const INCOME_PALETTE = [
  "#10b981", "#0ea5e9", "#6366f1", "#14b8a6",
  "#84cc16", "#f59e0b", "#a855f7", "#06b6d4"
];

interface MonthlyReportViewProps {
  entries: any[];
  historicalEntries?: any[];
  currencySymbol: string;
  business?: any;
  deepRules?: {
    hideDailyRevenue?: boolean;
    hideProfitMargin?: boolean;
    restrictCashbookDelete?: boolean;
  };
  onSelectMonthForDailyView?: (year: number, monthIndex: number) => void;
  fetchLimit: number;
  onIncreaseFetchLimit?: () => void;
}

export function MonthlyReportView({
  entries,
  historicalEntries = [],
  currencySymbol,
  business,
  deepRules,
  onSelectMonthForDailyView,
  fetchLimit,
  onIncreaseFetchLimit
}: MonthlyReportViewProps) {
  const [mounted, setMounted] = useState(false);
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [activeQuarter, setActiveQuarter] = useState<string>("all"); // 'all' | 'q1' | 'q2' | 'q3' | 'q4'
  const [chartViewMode, setChartViewMode] = useState<"comparison" | "net" | "categories">("comparison");
  const [inspectMonthIndex, setInspectMonthIndex] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Combine and deduplicate entries from current fetch and historical entries
  const allAvailableEntries = useMemo(() => {
    const map = new Map<string, any>();
    [...historicalEntries, ...entries].forEach((item) => {
      if (item && item.id) {
        map.set(item.id, item);
      }
    });
    return Array.from(map.values());
  }, [entries, historicalEntries]);

  // Extract available years from entries
  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();
    yearsSet.add(currentYear);
    yearsSet.add(currentYear - 1);

    allAvailableEntries.forEach((e) => {
      const dateStr = e.date || (e.createdAt && typeof e.createdAt === "string" ? e.createdAt : null);
      if (dateStr) {
        try {
          const d = parseISO(dateStr);
          if (!isNaN(d.getFullYear())) {
            yearsSet.add(d.getFullYear());
          }
        } catch {}
      }
    });

    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [allAvailableEntries, currentYear]);

  // Extract unique categories for filter
  const allCategories = useMemo(() => {
    const cats = new Set<string>();
    allAvailableEntries.forEach((e) => {
      if (e.category) cats.add(e.category);
    });
    return Array.from(cats).sort();
  }, [allAvailableEntries]);

  // Filter entries for selected year and category
  const yearEntries = useMemo(() => {
    return allAvailableEntries.filter((e) => {
      let entryDate: Date | null = null;
      if (e.date) {
        try {
          const d = parseISO(e.date);
          if (!isNaN(d.getTime())) entryDate = d;
        } catch {}
      } else if (e.createdAt) {
        try {
          if (typeof e.createdAt.toDate === "function") {
            entryDate = e.createdAt.toDate();
          } else {
            const d = new Date(e.createdAt);
            if (!isNaN(d.getTime())) entryDate = d;
          }
        } catch {}
      }

      if (!entryDate) return false;
      if (entryDate.getFullYear() !== selectedYear) return false;
      if (selectedCategory !== "all" && e.category !== selectedCategory) return false;

      return true;
    });
  }, [allAvailableEntries, selectedYear, selectedCategory]);

  // Build Month-by-Month aggregation for all 12 months of selected year
  const monthlyData = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => {
      return {
        monthIndex: i,
        monthName: MONTH_NAMES[i],
        shortMonth: SHORT_MONTHS[i],
        year: selectedYear,
        credit: 0,
        debit: 0,
        nc: 0,
        due: 0,
        net: 0,
        count: 0,
        categoryExpenses: {} as Record<string, number>,
        categoryIncomes: {} as Record<string, number>,
        entries: [] as any[]
      };
    });

    yearEntries.forEach((e) => {
      let entryDate: Date | null = null;
      if (e.date) {
        try {
          const d = parseISO(e.date);
          if (!isNaN(d.getTime())) entryDate = d;
        } catch {}
      } else if (e.createdAt) {
        try {
          if (typeof e.createdAt.toDate === "function") {
            entryDate = e.createdAt.toDate();
          } else {
            const d = new Date(e.createdAt);
            if (!isNaN(d.getTime())) entryDate = d;
          }
        } catch {}
      }

      if (!entryDate) return;
      const mIdx = entryDate.getMonth();
      if (mIdx < 0 || mIdx > 11) return;

      const amt = parseFloat(e.amount) || 0;
      const type = e.type || "debit";
      const cat = e.category || "Uncategorized";

      months[mIdx].count += 1;
      months[mIdx].entries.push(e);

      if (type === "credit") {
        months[mIdx].credit += amt;
        months[mIdx].categoryIncomes[cat] = (months[mIdx].categoryIncomes[cat] || 0) + amt;
      } else if (type === "debit") {
        months[mIdx].debit += amt;
        months[mIdx].categoryExpenses[cat] = (months[mIdx].categoryExpenses[cat] || 0) + amt;
      } else if (type === "nc") {
        months[mIdx].nc += amt;
      } else if (type === "due") {
        months[mIdx].due += amt;
      }
    });

    // Compute net for each month
    months.forEach((m) => {
      m.net = m.credit - m.debit;
    });

    return months;
  }, [yearEntries, selectedYear]);

  // Filtered monthly data based on quarter selection for charts
  const displayMonthlyData = useMemo(() => {
    if (activeQuarter === "q1") return monthlyData.slice(0, 3);
    if (activeQuarter === "q2") return monthlyData.slice(3, 6);
    if (activeQuarter === "q3") return monthlyData.slice(6, 9);
    if (activeQuarter === "q4") return monthlyData.slice(9, 12);
    return monthlyData;
  }, [monthlyData, activeQuarter]);

  // Overall Annual KPIs
  const annualSummary = useMemo(() => {
    let totalCredit = 0;
    let totalDebit = 0;
    let totalNC = 0;
    let totalDue = 0;
    let totalTxCount = 0;
    let activeMonthsCount = 0;

    monthlyData.forEach((m) => {
      totalCredit += m.credit;
      totalDebit += m.debit;
      totalNC += m.nc;
      totalDue += m.due;
      totalTxCount += m.count;
      if (m.count > 0 || m.credit > 0 || m.debit > 0) {
        activeMonthsCount += 1;
      }
    });

    const netCashflow = totalCredit - totalDebit;
    const effectiveMonths = Math.max(1, activeMonthsCount);
    const avgMonthlyInflow = totalCredit / effectiveMonths;
    const avgMonthlyOutflow = totalDebit / effectiveMonths;
    const avgMonthlyNet = netCashflow / effectiveMonths;
    const savingsRate = totalCredit > 0 ? Math.round(((totalCredit - totalDebit) / totalCredit) * 100) : 0;

    // Find best performing month
    const activeMonths = monthlyData.filter((m) => m.count > 0);
    const bestMonth =
      activeMonths.length > 0
        ? [...activeMonths].sort((a, b) => b.net - a.net)[0]
        : null;
    const peakExpenseMonth =
      activeMonths.length > 0
        ? [...activeMonths].sort((a, b) => b.debit - a.debit)[0]
        : null;

    return {
      totalCredit,
      totalDebit,
      netCashflow,
      totalNC,
      totalDue,
      totalTxCount,
      activeMonthsCount,
      avgMonthlyInflow,
      avgMonthlyOutflow,
      avgMonthlyNet,
      savingsRate,
      bestMonth,
      peakExpenseMonth
    };
  }, [monthlyData]);

  // Category breakdowns for pie charts across selected year
  const annualCategoryExpenses = useMemo(() => {
    const agg: Record<string, number> = {};
    yearEntries.forEach((e) => {
      if (e.type === "debit") {
        const cat = e.category || "Other";
        agg[cat] = (agg[cat] || 0) + (parseFloat(e.amount) || 0);
      }
    });

    const sorted = Object.entries(agg)
      .map(([name, amount], index) => ({
        name,
        amount,
        color: EXPENSE_PALETTE[index % EXPENSE_PALETTE.length]
      }))
      .sort((a, b) => b.amount - a.amount);

    return sorted;
  }, [yearEntries]);

  const annualCategoryIncomes = useMemo(() => {
    const agg: Record<string, number> = {};
    yearEntries.forEach((e) => {
      if (e.type === "credit") {
        const cat = e.category || "Sales";
        agg[cat] = (agg[cat] || 0) + (parseFloat(e.amount) || 0);
      }
    });

    const sorted = Object.entries(agg)
      .map(([name, amount], index) => ({
        name,
        amount,
        color: INCOME_PALETTE[index % INCOME_PALETTE.length]
      }))
      .sort((a, b) => b.amount - a.amount);

    return sorted;
  }, [yearEntries]);

  // Inspected Month Details
  const inspectedMonth = useMemo(() => {
    if (inspectMonthIndex === null) return null;
    return monthlyData[inspectMonthIndex] || null;
  }, [inspectMonthIndex, monthlyData]);

  // Export Month-wise Summary to CSV
  const handleExportMonthlyCsv = () => {
    if (monthlyData.length === 0) return;

    const headers = [
      "Month",
      "Year",
      "Cash Inflow (Credit)",
      "Cash Outflow (Debit)",
      "Net Balance",
      "Non-Cash (NC)",
      "Pending Due",
      "Total Entries",
      "Health Status"
    ];

    const rows = monthlyData.map((m) => {
      const status =
        m.count === 0
          ? "No Activity"
          : m.net > 0
          ? "Surplus"
          : m.net < 0
          ? "Deficit"
          : "Balanced";

      return [
        `"${m.monthName}"`,
        m.year,
        m.credit.toFixed(2),
        m.debit.toFixed(2),
        m.net.toFixed(2),
        m.nc.toFixed(2),
        m.due.toFixed(2),
        m.count,
        `"${status}"`
      ].join(",");
    });

    // Add Summary Row
    rows.push(
      [
        `"TOTAL (${selectedYear})"`,
        selectedYear,
        annualSummary.totalCredit.toFixed(2),
        annualSummary.totalDebit.toFixed(2),
        annualSummary.netCashflow.toFixed(2),
        annualSummary.totalNC.toFixed(2),
        annualSummary.totalDue.toFixed(2),
        annualSummary.totalTxCount,
        `"${annualSummary.netCashflow >= 0 ? "Annual Surplus" : "Annual Deficit"}"`
      ].join(",")
    );

    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `cashbook_monthly_report_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: "Monthly Report Exported",
      description: `Downloaded ${selectedYear} month-wise summary CSV.`
    });
  };

  return (
    <div className="space-y-6 text-left">
      {/* Top Controls Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              Monthly Cash Book Report
              <Badge variant="outline" className="text-xs font-semibold bg-slate-50 border-slate-200">
                FY {selectedYear}
              </Badge>
            </h2>
            <p className="text-xs text-slate-500">
              महीने-वार आय, खर्च, शुद्ध रोकड़ शेष व विज़ुअल विश्लेषण
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Year Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 hidden sm:inline">Year:</span>
            <Select
              value={String(selectedYear)}
              onValueChange={(val) => setSelectedYear(Number(val))}
            >
              <SelectTrigger className="h-9 w-[100px] text-xs font-bold bg-white rounded-xl border-slate-200">
                <Calendar className="mr-1.5 h-3.5 w-3.5 text-primary" />
                <SelectValue placeholder={String(currentYear)} />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                {availableYears.map((yr) => (
                  <SelectItem key={yr} value={String(yr)} className="text-xs font-medium">
                    {yr}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Category Filter */}
          <Select value={selectedCategory} onValueChange={setSelectedCategory}>
            <SelectTrigger className="h-9 w-[130px] text-xs font-medium bg-white rounded-xl border-slate-200">
              <Layers className="mr-1.5 h-3.5 w-3.5 text-slate-400" />
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="all" className="text-xs font-medium">All Categories</SelectItem>
              {allCategories.map((cat) => (
                <SelectItem key={cat} value={cat} className="text-xs font-medium">
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Export CSV */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportMonthlyCsv}
            className="h-9 px-3 text-xs font-semibold rounded-xl border-slate-200 hover:bg-slate-50"
          >
            <Download className="mr-1.5 h-3.5 w-3.5 text-slate-500" /> Export CSV
          </Button>

          {/* Fetch More Data Button */}
          {allAvailableEntries.length >= fetchLimit && onIncreaseFetchLimit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onIncreaseFetchLimit}
              className="h-9 px-2.5 text-xs font-medium text-primary hover:bg-primary/5 rounded-xl gap-1"
              title="Fetch more historical entries from cloud"
            >
              <RefreshCw className="h-3 w-3" /> More Data
            </Button>
          )}
        </div>
      </div>

      {/* Annual Summary KPI Cards Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Inflow */}
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm overflow-hidden">
          <CardContent className="p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">Total Inflow (आय)</span>
              <div className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <ArrowUpRight className="h-4 w-4" />
              </div>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600">
                {deepRules?.hideDailyRevenue
                  ? "••••••"
                  : `${currencySymbol}${annualSummary.totalCredit.toLocaleString("en-IN")}`}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Avg: {currencySymbol}{Math.round(annualSummary.avgMonthlyInflow).toLocaleString("en-IN")} / month
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Total Outflow */}
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm overflow-hidden">
          <CardContent className="p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">Total Outflow (खर्च)</span>
              <div className="h-7 w-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-rose-600">
                {deepRules?.hideDailyRevenue
                  ? "••••••"
                  : `${currencySymbol}${annualSummary.totalDebit.toLocaleString("en-IN")}`}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Avg: {currencySymbol}{Math.round(annualSummary.avgMonthlyOutflow).toLocaleString("en-IN")} / month
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Net Cash Flow */}
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm overflow-hidden">
          <CardContent className="p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">Net Cashflow (शुद्ध बचत)</span>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-bold px-1.5 py-0.5",
                  annualSummary.netCashflow >= 0
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                )}
              >
                {annualSummary.netCashflow >= 0 ? "+Surplus" : "-Deficit"}
              </Badge>
            </div>
            <div>
              <p
                className={cn(
                  "text-xl sm:text-2xl font-bold font-mono tabular-nums",
                  annualSummary.netCashflow >= 0 ? "text-emerald-700" : "text-rose-700"
                )}
              >
                {deepRules?.hideDailyRevenue
                  ? "••••••"
                  : `${annualSummary.netCashflow >= 0 ? "+" : ""}${currencySymbol}${annualSummary.netCashflow.toLocaleString("en-IN")}`}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Retention Rate: <span className="font-semibold text-slate-700">{annualSummary.savingsRate}%</span>
              </p>
            </div>
          </CardContent>
        </Card>

        {/* NC, Dues & Activity */}
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm overflow-hidden">
          <CardContent className="p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">Dues & Non-Cash</span>
              <div className="h-7 w-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                {currencySymbol}{(annualSummary.totalDue + annualSummary.totalNC).toLocaleString("en-IN")}
              </p>
              <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500">
                <span>Due: {currencySymbol}{annualSummary.totalDue.toLocaleString("en-IN")}</span>
                <span>·</span>
                <span>{annualSummary.totalTxCount} entries</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Graphical Visualizations Container */}
      <Card className="rounded-2xl border-slate-200 bg-white shadow-sm overflow-hidden">
        <CardHeader className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50/50">
          <div>
            <CardTitle className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" /> Visual Analytics & Trends ({selectedYear})
            </CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              मासिक आय, खर्च, शुद्ध बचत और कैटेगरी वितरण का ग्राफिकल चार्ट
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Quarter Filter */}
            <div className="flex items-center bg-slate-200/70 p-0.5 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setActiveQuarter("all")}
                className={cn(
                  "px-2.5 py-1 rounded-lg font-medium transition-colors",
                  activeQuarter === "all" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                )}
              >
                All 12M
              </button>
              <button
                type="button"
                onClick={() => setActiveQuarter("q1")}
                className={cn(
                  "px-2 py-1 rounded-lg font-medium transition-colors",
                  activeQuarter === "q1" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                )}
              >
                Q1
              </button>
              <button
                type="button"
                onClick={() => setActiveQuarter("q2")}
                className={cn(
                  "px-2 py-1 rounded-lg font-medium transition-colors",
                  activeQuarter === "q2" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                )}
              >
                Q2
              </button>
              <button
                type="button"
                onClick={() => setActiveQuarter("q3")}
                className={cn(
                  "px-2 py-1 rounded-lg font-medium transition-colors",
                  activeQuarter === "q3" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                )}
              >
                Q3
              </button>
              <button
                type="button"
                onClick={() => setActiveQuarter("q4")}
                className={cn(
                  "px-2 py-1 rounded-lg font-medium transition-colors",
                  activeQuarter === "q4" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                )}
              >
                Q4
              </button>
            </div>

            {/* View Mode Switcher */}
            <Select
              value={chartViewMode}
              onValueChange={(val: any) => setChartViewMode(val)}
            >
              <SelectTrigger className="h-8 w-[145px] text-xs font-semibold bg-white rounded-xl border-slate-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="comparison" className="text-xs font-medium">
                  Inflow vs Outflow
                </SelectItem>
                <SelectItem value="net" className="text-xs font-medium">
                  Net Cashflow Margin
                </SelectItem>
                <SelectItem value="categories" className="text-xs font-medium">
                  Category Breakdown
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6">
          {!mounted ? (
            <div className="h-[300px] flex items-center justify-center text-slate-400 text-xs">
              Loading visual analytics...
            </div>
          ) : chartViewMode === "comparison" ? (
            /* Main Dual Bar + Net Line Comparison Chart */
            <div className="space-y-4">
              <div className="h-[320px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={displayMonthlyData}
                    margin={{ top: 15, right: 15, left: 0, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis
                      dataKey="shortMonth"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#64748b", fontSize: 12 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#64748b", fontSize: 11 }}
                      tickFormatter={(val) => {
                        if (val >= 100000) return `${currencySymbol}${(val / 100000).toFixed(1)}L`;
                        if (val >= 1000) return `${currencySymbol}${(val / 1000).toFixed(0)}k`;
                        return `${currencySymbol}${val}`;
                      }}
                    />
                    <RechartsTooltip
                      formatter={(val: number, name: string) => [
                        `${currencySymbol}${Number(val || 0).toLocaleString("en-IN")}`,
                        name === "credit"
                          ? "Cash In (आय)"
                          : name === "debit"
                          ? "Cash Out (खर्च)"
                          : "Net Balance (शुद्ध बचत)"
                      ]}
                      labelFormatter={(label) => `${label} ${selectedYear}`}
                      contentStyle={{
                        borderRadius: "14px",
                        border: "1px solid #e2e8f0",
                        backgroundColor: "#ffffff",
                        boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)",
                        fontSize: "12px",
                        fontWeight: 500
                      }}
                    />
                    <Legend
                      verticalAlign="top"
                      align="right"
                      wrapperStyle={{ paddingBottom: "10px", fontSize: "12px" }}
                      formatter={(value) => (
                        <span className="text-xs font-medium text-slate-700">
                          {value === "credit"
                            ? "Cash Inflow"
                            : value === "debit"
                            ? "Cash Outflow"
                            : "Net Cashflow"}
                        </span>
                      )}
                    />
                    <Bar
                      dataKey="credit"
                      name="credit"
                      fill="#10b981"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    />
                    <Bar
                      dataKey="debit"
                      name="debit"
                      fill="#f43f5e"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    />
                    <Line
                      type="monotone"
                      dataKey="net"
                      name="net"
                      stroke="#4f46e5"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#4f46e5", strokeWidth: 1, stroke: "#ffffff" }}
                      activeDot={{ r: 6 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-emerald-500 inline-block" /> Cash In (Credit)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded bg-rose-500 inline-block" /> Cash Out (Debit)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-4 bg-indigo-600 inline-block rounded-full" /> Net Trend
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Click on any month in the table below to inspect individual records
                </div>
              </div>
            </div>
          ) : chartViewMode === "net" ? (
            /* Net Cashflow Margin (Surplus / Deficit Waterfall) */
            <div className="space-y-4">
              <div className="h-[320px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={displayMonthlyData}
                    margin={{ top: 15, right: 15, left: 0, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                    <XAxis
                      dataKey="shortMonth"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#64748b", fontSize: 12 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "#64748b", fontSize: 11 }}
                      tickFormatter={(val) => {
                        const abs = Math.abs(val);
                        const prefix = val < 0 ? "-" : "";
                        if (abs >= 100000) return `${prefix}${currencySymbol}${(abs / 100000).toFixed(1)}L`;
                        if (abs >= 1000) return `${prefix}${currencySymbol}${(abs / 1000).toFixed(0)}k`;
                        return `${prefix}${currencySymbol}${abs}`;
                      }}
                    />
                    <ReferenceLine y={0} stroke="#94a3b8" strokeWidth={1.5} />
                    <RechartsTooltip
                      formatter={(val: number) => [
                        `${currencySymbol}${Number(val || 0).toLocaleString("en-IN")}`,
                        val >= 0 ? "Surplus (+)" : "Deficit (-)"
                      ]}
                      labelFormatter={(label) => `${label} ${selectedYear} Net`}
                      contentStyle={{
                        borderRadius: "14px",
                        border: "1px solid #e2e8f0",
                        backgroundColor: "#ffffff",
                        boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)",
                        fontSize: "12px",
                        fontWeight: 500
                      }}
                    />
                    <Bar dataKey="net" radius={[6, 6, 6, 6]} maxBarSize={42}>
                      {displayMonthlyData.map((entry, index) => (
                        <Cell
                          key={`net-cell-${index}`}
                          fill={entry.net >= 0 ? "#10b981" : "#f43f5e"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5 text-emerald-700 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Positive Cashflow (Surplus)
                  </span>
                  <span className="flex items-center gap-1.5 text-rose-700 font-medium">
                    <AlertTriangle className="h-3.5 w-3.5" /> Negative Cashflow (Burn/Deficit)
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Reference zero-line indicates cashflow break-even
                </div>
              </div>
            </div>
          ) : (
            /* Category Distribution Donuts */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              {/* Expense Category Donut */}
              <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <PieChartIcon className="h-3.5 w-3.5 text-rose-500" /> Expense Categories ({selectedYear})
                  </h4>
                  <span className="text-xs font-bold font-mono text-rose-600">
                    {currencySymbol}{annualSummary.totalDebit.toLocaleString("en-IN")}
                  </span>
                </div>

                <div className="h-[220px] relative">
                  {annualCategoryExpenses.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No expense records recorded in {selectedYear}
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={annualCategoryExpenses}
                          innerRadius={55}
                          outerRadius={85}
                          paddingAngle={3}
                          dataKey="amount"
                          nameKey="name"
                        >
                          {annualCategoryExpenses.map((entry, index) => (
                            <Cell key={`exp-cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip
                          formatter={(val: number) => [
                            `${currencySymbol}${Number(val).toLocaleString("en-IN")}`,
                            "Annual Expense"
                          ]}
                          contentStyle={{
                            borderRadius: "12px",
                            border: "1px solid #e2e8f0",
                            fontSize: "12px"
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                  {annualSummary.totalDebit > 0 && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                      <span className="text-[10px] uppercase font-semibold text-slate-400">Total Out</span>
                      <span className="text-sm font-bold font-mono text-slate-900">
                        {currencySymbol}{Math.round(annualSummary.totalDebit).toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Legend list */}
                <div className="max-h-[100px] overflow-y-auto space-y-1 text-xs pr-1">
                  {annualCategoryExpenses.slice(0, 6).map((c) => {
                    const pct = annualSummary.totalDebit > 0
                      ? Math.round((c.amount / annualSummary.totalDebit) * 100)
                      : 0;
                    return (
                      <div key={c.name} className="flex items-center justify-between text-slate-600">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                          <span className="truncate">{c.name}</span>
                        </div>
                        <span className="font-mono tabular-nums text-slate-700 shrink-0 font-medium">
                          {currencySymbol}{c.amount.toLocaleString("en-IN")} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Income Category Donut */}
              <div className="p-4 rounded-xl border border-slate-100 bg-slate-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <PieChartIcon className="h-3.5 w-3.5 text-emerald-500" /> Income Categories ({selectedYear})
                  </h4>
                  <span className="text-xs font-bold font-mono text-emerald-600">
                    {currencySymbol}{annualSummary.totalCredit.toLocaleString("en-IN")}
                  </span>
                </div>

                <div className="h-[220px] relative">
                  {annualCategoryIncomes.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      No income records recorded in {selectedYear}
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={annualCategoryIncomes}
                          innerRadius={55}
                          outerRadius={85}
                          paddingAngle={3}
                          dataKey="amount"
                          nameKey="name"
                        >
                          {annualCategoryIncomes.map((entry, index) => (
                            <Cell key={`inc-cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip
                          formatter={(val: number) => [
                            `${currencySymbol}${Number(val).toLocaleString("en-IN")}`,
                            "Annual Income"
                          ]}
                          contentStyle={{
                            borderRadius: "12px",
                            border: "1px solid #e2e8f0",
                            fontSize: "12px"
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                  {annualSummary.totalCredit > 0 && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                      <span className="text-[10px] uppercase font-semibold text-slate-400">Total In</span>
                      <span className="text-sm font-bold font-mono text-slate-900">
                        {currencySymbol}{Math.round(annualSummary.totalCredit).toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Legend list */}
                <div className="max-h-[100px] overflow-y-auto space-y-1 text-xs pr-1">
                  {annualCategoryIncomes.slice(0, 6).map((c) => {
                    const pct = annualSummary.totalCredit > 0
                      ? Math.round((c.amount / annualSummary.totalCredit) * 100)
                      : 0;
                    return (
                      <div key={c.name} className="flex items-center justify-between text-slate-600">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                          <span className="truncate">{c.name}</span>
                        </div>
                        <span className="font-mono tabular-nums text-slate-700 shrink-0 font-medium">
                          {currencySymbol}{c.amount.toLocaleString("en-IN")} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Month-by-Month Detailed Table */}
      <Card className="rounded-2xl border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Month-by-Month Financial Ledger ({selectedYear})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              प्रत्येक महीने का विस्तृत क्रेडिट, डेबिट, शुद्ध अंतर और लेन-देन का ब्योरा
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-medium">
              Showing 12 Months
            </span>
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto w-full">
          <Table className="min-w-[950px]">
            <TableHeader>
              <TableRow className="bg-slate-50/70">
                <TableHead className="pl-6 w-[180px]">Month</TableHead>
                <TableHead className="text-right">Cash In (Credit)</TableHead>
                <TableHead className="text-right">Cash Out (Debit)</TableHead>
                <TableHead className="text-right">Net Flow (बचत)</TableHead>
                <TableHead className="text-right">NC</TableHead>
                <TableHead className="text-right">Due</TableHead>
                <TableHead className="text-center">Entries</TableHead>
                <TableHead className="w-[140px]">Cash Retention</TableHead>
                <TableHead className="text-center pr-6">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {monthlyData.map((m) => {
                const isCurrentMonth =
                  selectedYear === currentYear && m.monthIndex === new Date().getMonth();
                const isSurplus = m.net > 0;
                const isDeficit = m.net < 0;
                const hasActivity = m.count > 0;
                const retentionPct = m.credit > 0
                  ? Math.max(0, Math.min(100, Math.round((m.net / m.credit) * 100)))
                  : 0;

                return (
                  <TableRow
                    key={m.monthName}
                    className={cn(
                      "hover:bg-slate-50/80 transition-colors cursor-pointer",
                      isCurrentMonth && "bg-sky-50/30 font-medium"
                    )}
                    onClick={() => setInspectMonthIndex(m.monthIndex)}
                  >
                    {/* Month Name */}
                    <TableCell className="pl-6">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900">
                          {m.monthName}
                        </span>
                        {isCurrentMonth && (
                          <Badge variant="secondary" className="text-[10px] font-bold px-1.5 py-0 bg-sky-100 text-sky-800 border-none">
                            Current
                          </Badge>
                        )}
                        {!hasActivity && (
                          <span className="text-[10px] text-slate-400">Empty</span>
                        )}
                      </div>
                    </TableCell>

                    {/* Cash In */}
                    <TableCell className="text-right font-mono tabular-nums text-sm font-semibold text-emerald-700">
                      {deepRules?.hideDailyRevenue
                        ? "••••••"
                        : m.credit > 0
                        ? `${currencySymbol}${m.credit.toLocaleString("en-IN")}`
                        : "—"}
                    </TableCell>

                    {/* Cash Out */}
                    <TableCell className="text-right font-mono tabular-nums text-sm font-semibold text-rose-700">
                      {deepRules?.hideDailyRevenue
                        ? "••••••"
                        : m.debit > 0
                        ? `${currencySymbol}${m.debit.toLocaleString("en-IN")}`
                        : "—"}
                    </TableCell>

                    {/* Net Flow */}
                    <TableCell className="text-right font-mono tabular-nums text-sm font-bold">
                      {deepRules?.hideDailyRevenue ? (
                        "••••••"
                      ) : (
                        <span
                          className={cn(
                            isSurplus && "text-emerald-700",
                            isDeficit && "text-rose-700",
                            !hasActivity && "text-slate-400 font-normal"
                          )}
                        >
                          {hasActivity
                            ? `${m.net > 0 ? "+" : ""}${currencySymbol}${m.net.toLocaleString("en-IN")}`
                            : "—"}
                        </span>
                      )}
                    </TableCell>

                    {/* NC */}
                    <TableCell className="text-right font-mono tabular-nums text-xs text-amber-700">
                      {m.nc > 0 ? `${currencySymbol}${m.nc.toLocaleString("en-IN")}` : "—"}
                    </TableCell>

                    {/* Due */}
                    <TableCell className="text-right font-mono tabular-nums text-xs text-sky-700">
                      {m.due > 0 ? `${currencySymbol}${m.due.toLocaleString("en-IN")}` : "—"}
                    </TableCell>

                    {/* Entries Count */}
                    <TableCell className="text-center text-xs font-mono tabular-nums text-slate-600">
                      {m.count > 0 ? (
                        <Badge variant="outline" className="text-[11px] font-mono px-2 py-0 border-slate-200">
                          {m.count}
                        </Badge>
                      ) : (
                        "—"
                      )}
                    </TableCell>

                    {/* Retention Progress */}
                    <TableCell>
                      {m.credit > 0 ? (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                isSurplus ? "bg-emerald-500" : "bg-rose-500"
                              )}
                              style={{ width: `${Math.max(5, retentionPct)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {retentionPct}% saved
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="text-center pr-6" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setInspectMonthIndex(m.monthIndex)}
                          className="h-8 px-2.5 text-xs text-slate-600 hover:text-primary rounded-lg"
                        >
                          <Eye className="h-3.5 w-3.5 mr-1 text-slate-400" /> View
                        </Button>
                        {onSelectMonthForDailyView && hasActivity && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onSelectMonthForDailyView(selectedYear, m.monthIndex)}
                            className="h-8 px-2.5 text-xs text-slate-700 hover:text-primary rounded-lg border-slate-200"
                            title="Open entries in Daily Cash Book"
                          >
                            Entries <ArrowRight className="h-3 w-3 ml-1" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}

              {/* Total Footer Row */}
              <TableRow className="bg-slate-100/90 font-bold border-t-2 border-slate-300">
                <TableCell className="pl-6 text-sm text-slate-900">
                  Full Year {selectedYear}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-sm text-emerald-800">
                  {deepRules?.hideDailyRevenue
                    ? "••••••"
                    : `${currencySymbol}${annualSummary.totalCredit.toLocaleString("en-IN")}`}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-sm text-rose-800">
                  {deepRules?.hideDailyRevenue
                    ? "••••••"
                    : `${currencySymbol}${annualSummary.totalDebit.toLocaleString("en-IN")}`}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-sm">
                  {deepRules?.hideDailyRevenue ? (
                    "••••••"
                  ) : (
                    <span
                      className={cn(
                        annualSummary.netCashflow >= 0 ? "text-emerald-800" : "text-rose-800"
                      )}
                    >
                      {annualSummary.netCashflow >= 0 ? "+" : ""}
                      {currencySymbol}{annualSummary.netCashflow.toLocaleString("en-IN")}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-xs text-amber-800">
                  {currencySymbol}{annualSummary.totalNC.toLocaleString("en-IN")}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-xs text-sky-800">
                  {currencySymbol}{annualSummary.totalDue.toLocaleString("en-IN")}
                </TableCell>
                <TableCell className="text-center font-mono tabular-nums text-xs text-slate-800">
                  {annualSummary.totalTxCount}
                </TableCell>
                <TableCell className="text-xs text-slate-700 font-mono">
                  {annualSummary.savingsRate}% overall
                </TableCell>
                <TableCell className="text-center pr-6">
                  <Badge variant="outline" className="text-[10px] bg-white border-slate-300">
                    Summary
                  </Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        {/* Mobile Month Card List */}
        <div className="md:hidden divide-y divide-slate-200">
          {monthlyData.map((m) => {
            const isCurrentMonth =
              selectedYear === currentYear && m.monthIndex === new Date().getMonth();
            const isSurplus = m.net > 0;
            const hasActivity = m.count > 0;

            return (
              <div
                key={m.monthName}
                className={cn(
                  "p-4 space-y-2.5 bg-white hover:bg-slate-50 transition-colors cursor-pointer",
                  isCurrentMonth && "bg-sky-50/20"
                )}
                onClick={() => setInspectMonthIndex(m.monthIndex)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{m.monthName}</span>
                    {isCurrentMonth && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-sky-100 text-sky-800 border-none">
                        Current
                      </Badge>
                    )}
                  </div>
                  <div className="text-right font-mono font-bold text-sm">
                    {hasActivity ? (
                      <span className={isSurplus ? "text-emerald-700" : "text-rose-700"}>
                        {m.net > 0 ? "+" : ""}{currencySymbol}{m.net.toLocaleString("en-IN")}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs font-normal">No activity</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-emerald-50/50 border border-emerald-100/60">
                    <span className="text-[10px] text-emerald-700 font-medium block">Cash In (Credit)</span>
                    <span className="font-mono font-bold text-emerald-800">
                      {currencySymbol}{m.credit.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-rose-50/50 border border-rose-100/60">
                    <span className="text-[10px] text-rose-700 font-medium block">Cash Out (Debit)</span>
                    <span className="font-mono font-bold text-rose-800">
                      {currencySymbol}{m.debit.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                  <span>{m.count} entries recorded</span>
                  {onSelectMonthForDailyView && hasActivity && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectMonthForDailyView(selectedYear, m.monthIndex);
                      }}
                      className="h-7 px-2 text-xs text-primary font-semibold"
                    >
                      View Entries <ChevronRight className="h-3 w-3 ml-0.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Month Inspect Modal */}
      <Dialog
        open={inspectMonthIndex !== null}
        onOpenChange={(open) => !open && setInspectMonthIndex(null)}
      >
        <DialogContent className="rounded-2xl border border-slate-200 bg-white shadow-xl max-w-xl w-[95vw] sm:w-full p-6 text-left">
          {inspectedMonth && (
            <div className="space-y-5">
              <DialogHeader className="text-left">
                <div className="flex items-center justify-between">
                  <div>
                    <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-primary" />
                      {inspectedMonth.monthName} {selectedYear} Breakdown
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500 mt-0.5">
                      इस महीने का कुल वित्तीय सारांश और प्रमुख लेन-देन
                    </DialogDescription>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-bold px-2 py-0.5",
                      inspectedMonth.net >= 0
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    )}
                  >
                    {inspectedMonth.net >= 0 ? "Surplus" : "Deficit"}
                  </Badge>
                </div>
              </DialogHeader>

              {/* Month Mini KPIs */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                  <p className="text-[10px] font-semibold text-emerald-700">Cash In</p>
                  <p className="text-base font-bold font-mono text-emerald-800 mt-0.5">
                    {currencySymbol}{inspectedMonth.credit.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100">
                  <p className="text-[10px] font-semibold text-rose-700">Cash Out</p>
                  <p className="text-base font-bold font-mono text-rose-800 mt-0.5">
                    {currencySymbol}{inspectedMonth.debit.toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
                  <p className="text-[10px] font-semibold text-slate-600">Net Balance</p>
                  <p
                    className={cn(
                      "text-base font-bold font-mono mt-0.5",
                      inspectedMonth.net >= 0 ? "text-emerald-700" : "text-rose-700"
                    )}
                  >
                    {inspectedMonth.net > 0 ? "+" : ""}
                    {currencySymbol}{inspectedMonth.net.toLocaleString("en-IN")}
                  </p>
                </div>
              </div>

              {/* Category Breakdown in Inspected Month */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Top Expenses this Month
                </h4>
                {Object.keys(inspectedMonth.categoryExpenses).length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No expenses recorded</p>
                ) : (
                  <div className="space-y-1.5">
                    {Object.entries(inspectedMonth.categoryExpenses)
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 5)
                      .map(([cat, amt]) => {
                        const pct = inspectedMonth.debit > 0
                          ? Math.round((amt / inspectedMonth.debit) * 100)
                          : 0;
                        return (
                          <div
                            key={cat}
                            className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-100"
                          >
                            <span className="font-medium text-slate-800">{cat}</span>
                            <span className="font-mono tabular-nums text-slate-700 font-semibold">
                              {currencySymbol}{amt.toLocaleString("en-IN")} ({pct}%)
                            </span>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
                <span className="text-xs text-slate-500 font-medium">
                  Total {inspectedMonth.count} entries recorded
                </span>
                {onSelectMonthForDailyView && (
                  <Button
                    onClick={() => {
                      const mIdx = inspectedMonth.monthIndex;
                      setInspectMonthIndex(null);
                      onSelectMonthForDailyView(selectedYear, mIdx);
                    }}
                    className="h-9 px-4 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 gap-1.5"
                  >
                    Open Month in Cash Book <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
