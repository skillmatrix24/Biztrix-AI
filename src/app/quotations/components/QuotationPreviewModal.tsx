"use client";

import { useState } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription, 
  DialogFooter 
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { 
  Printer, 
  MessageSquare, 
  RefreshCcw, 
  X, 
  Calendar, 
  Building2, 
  Phone, 
  Mail, 
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  ExternalLink
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { toast } from "@/hooks/use-toast";
import { doc } from "firebase/firestore";
import { useFirestore, updateDocumentNonBlocking } from "@/firebase";
import Link from "next/link";

interface QuotationPreviewModalProps {
  quotation: any | null;
  business: any;
  currencySymbol: string;
  isOpen: boolean;
  onClose: () => void;
  onStatusChange?: (newStatus: string) => void;
}

export function QuotationPreviewModal({
  quotation,
  business,
  currencySymbol,
  isOpen,
  onClose,
  onStatusChange
}: QuotationPreviewModalProps) {
  const firestore = useFirestore();
  const [currentStatus, setCurrentStatus] = useState<string>(quotation?.status || "sent");

  if (!quotation) return null;

  const quoteId = quotation.quotationId || quotation.id;
  const items = Array.isArray(quotation.items) ? quotation.items : [];
  const totals = quotation.totals || {};
  const finalPayout = Number(totals.finalPayout || 0);
  const subtotal = Number(totals.subtotal || totals.grossAmount || 0);
  const taxTotal = Number(totals.taxTotal || 0);
  const customerName = quotation.customerName || "Valued Client";
  const customerPhone = quotation.customerPhone || "";

  const createdDate = quotation.createdAt?.toDate 
    ? format(quotation.createdAt.toDate(), "dd MMM yyyy") 
    : "Recently";

  // Handle WhatsApp Share
  const handleShareWhatsApp = () => {
    const bizName = business?.name || "Our Business";
    const itemsSummary = items.map((it: any) => `• ${it.name || it.productName} (x${it.quantity || 1}) - ${currencySymbol}${Number(it.price || it.unitPrice || 0) * Number(it.quantity || 1)}`).join("\n");

    const message = `*QUOTATION ESTIMATE: ${quoteId}*\nFrom: *${bizName}*\n\nDear *${customerName}*,\nHere is your requested quotation:\n\n${itemsSummary}\n\n*Total Estimate:* ${currencySymbol}${finalPayout.toLocaleString("en-IN")}\nDate: ${createdDate}\nValidity: 15 days from issue\n\nFor queries or confirmation, feel free to reply to this message. Thank you!`;

    const encoded = encodeURIComponent(message);
    const cleanPhone = customerPhone.replace(/[^0-9]/g, "");
    const waUrl = cleanPhone.length >= 10 
      ? `https://wa.me/${cleanPhone.startsWith("91") ? cleanPhone : `91${cleanPhone}`}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;

    window.open(waUrl, "_blank");
  };

  // Handle Status Update
  const handleUpdateStatus = (newStatus: string) => {
    setCurrentStatus(newStatus);
    if (business?.id && quotation?.id) {
      const qRef = doc(firestore, "businesses", business.id, "quotations", quotation.id);
      updateDocumentNonBlocking(qRef, { status: newStatus });
      toast({ title: "Quotation Status Updated", description: `Marked as ${newStatus.toUpperCase()}` });
      if (onStatusChange) onStatusChange(newStatus);
    }
  };

  // Handle Print
  const handlePrint = () => {
    window.print();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] rounded-2xl border border-slate-200 bg-white p-0 overflow-hidden flex flex-col text-left">
        {/* Header Bar */}
        <div className="p-4 sm:px-6 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center text-amber-400">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
                Estimate / Quotation {quoteId}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-300">
                Created on {createdDate}
              </DialogDescription>
            </div>
          </div>

          {/* Status Selector */}
          <div className="flex items-center gap-2">
            <Select value={currentStatus} onValueChange={handleUpdateStatus}>
              <SelectTrigger className="h-8 text-xs font-semibold bg-white/10 border-white/20 text-white rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="draft" className="text-xs">Draft</SelectItem>
                <SelectItem value="sent" className="text-xs">Sent / Active</SelectItem>
                <SelectItem value="accepted" className="text-xs">Accepted</SelectItem>
                <SelectItem value="converted" className="text-xs">Converted</SelectItem>
                <SelectItem value="expired" className="text-xs">Expired</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Printable Quotation Sheet Body */}
        <div id="printable-quotation-sheet" className="p-6 overflow-y-auto space-y-6 flex-1 text-xs text-slate-800">
          {/* Top Info Grid */}
          <div className="grid grid-cols-2 gap-6 border-b border-slate-200 pb-5">
            {/* Sender / Business */}
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Issued By</span>
              <h3 className="text-sm font-bold text-slate-900">{business?.name || "Business Name"}</h3>
              {business?.address && <p className="text-slate-600">{business.address}</p>}
              {business?.gstin && <p className="font-mono text-slate-600 font-semibold">GSTIN: {business.gstin}</p>}
              {business?.phone && <p className="text-slate-600">Phone: {business.phone}</p>}
            </div>

            {/* Recipient / Client */}
            <div className="space-y-1 text-right">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Estimate Prepared For</span>
              <h3 className="text-sm font-bold text-slate-900">{customerName}</h3>
              {customerPhone && <p className="text-slate-600 font-mono">Mobile: {customerPhone}</p>}
              {quotation.customerGstin && <p className="font-mono text-slate-600">GSTIN: {quotation.customerGstin}</p>}
              <p className="text-slate-500 pt-1">
                Validity: <strong>15 Days</strong> from issue
              </p>
            </div>
          </div>

          {/* Items Table */}
          <div className="space-y-2">
            <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wide">Itemized Pricing Breakdown</h4>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-[11px] font-semibold">
                    <th className="p-2.5 pl-3">Item Description</th>
                    <th className="p-2.5 text-center">Qty</th>
                    <th className="p-2.5 text-right">Rate</th>
                    <th className="p-2.5 text-center">GST %</th>
                    <th className="p-2.5 text-right pr-3">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item: any, idx: number) => {
                    const qty = Number(item.quantity || 1);
                    const rate = Number(item.price || item.unitPrice || 0);
                    const gstRate = Number(item.gstRate || 0);
                    const lineTotal = qty * rate * (1 + gstRate / 100);
                    return (
                      <tr key={idx} className="hover:bg-slate-50/50">
                        <td className="p-2.5 pl-3 font-semibold text-slate-900">{item.name || item.productName}</td>
                        <td className="p-2.5 text-center font-mono">{qty} {item.unit || "unit"}</td>
                        <td className="p-2.5 text-right font-mono">{currencySymbol}{rate.toLocaleString("en-IN")}</td>
                        <td className="p-2.5 text-center font-mono">{gstRate}%</td>
                        <td className="p-2.5 text-right pr-3 font-mono font-bold text-slate-900">
                          {currencySymbol}{Math.round(lineTotal).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals Summary */}
          <div className="flex justify-end pt-2">
            <div className="w-64 space-y-2 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (Net):</span>
                <span className="font-mono">{currencySymbol}{Math.round(subtotal).toLocaleString("en-IN")}</span>
              </div>
              {taxTotal > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Applicable GST:</span>
                  <span className="font-mono">{currencySymbol}{Math.round(taxTotal).toLocaleString("en-IN")}</span>
                </div>
              )}
              <Separator />
              <div className="flex justify-between text-sm font-bold text-slate-900">
                <span>Final Estimate:</span>
                <span className="font-mono text-emerald-700">
                  {currencySymbol}{finalPayout.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>

          {/* Terms & Authorized Signatory */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-2 gap-6 items-end text-slate-500 text-[11px]">
            <div className="space-y-1">
              <p className="font-bold text-slate-700">Terms & Conditions:</p>
              <p>1. This estimate is non-binding and valid for 15 days.</p>
              <p>2. Stock availability subject to confirmation upon order placement.</p>
              <p>3. Standard payment terms apply upon invoice conversion.</p>
            </div>
            <div className="text-right space-y-8">
              <p className="text-[10px] uppercase font-semibold text-slate-400">For {business?.name || "Business"}</p>
              <div className="border-t border-slate-300 pt-1 inline-block min-w-[150px] text-center font-semibold text-slate-700">
                Authorized Signatory
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="h-9 px-3 rounded-xl text-xs font-semibold border-slate-200"
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" /> Print A4 Estimate
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleShareWhatsApp}
              className="h-9 px-3 rounded-xl text-xs font-semibold border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
            >
              <MessageSquare className="mr-1.5 h-3.5 w-3.5 text-emerald-600" /> Share on WhatsApp
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button asChild size="sm" className="h-9 px-4 rounded-xl text-xs font-semibold bg-slate-900 text-white">
              <Link href={`/billing?quoteId=${quotation.id}`}>
                <RefreshCcw className="mr-1.5 h-3.5 w-3.5" /> Convert to POS Invoice
              </Link>
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose} className="h-9 rounded-xl text-xs">
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
