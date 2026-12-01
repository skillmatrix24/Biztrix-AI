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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { Barcode, Printer, Tag, X, Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface BarcodeLabelsModalProps {
  product: any | null;
  businessName: string;
  currencySymbol: string;
  isOpen: boolean;
  onClose: () => void;
}

export function BarcodeLabelsModal({
  product,
  businessName,
  currencySymbol,
  isOpen,
  onClose
}: BarcodeLabelsModalProps) {
  const [copies, setCopies] = useState<number>(24);
  const [layoutMode, setLayoutMode] = useState<"a4_sheet" | "thermal_roll">("a4_sheet");
  const [customPrice, setCustomPrice] = useState<string>("");

  if (!product) return null;

  const code = product.barcode || product.sku || product.id || "890123456789";
  const name = product.name || "Product Name";
  const mrp = Number(product.mrp || product.retailPrice || product.price || 0);
  const displayPrice = customPrice ? Number(customPrice) : Number(product.retailPrice || product.price || mrp);

  const handlePrint = () => {
    window.print();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[720px] max-h-[90vh] rounded-2xl border border-slate-200 bg-white p-0 overflow-hidden flex flex-col text-left">
        {/* Header */}
        <DialogHeader className="p-5 sm:p-6 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center text-amber-400">
              <Barcode className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-white">
                Print Barcode Sticker Labels
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-300">
                Generate high-density barcode labels for retail shelves, packaging, and scanner POS.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Configuration Bar */}
        <div className="p-4 sm:px-6 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0 text-xs">
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-slate-600">Label Format</Label>
            <Select value={layoutMode} onValueChange={(val: any) => setLayoutMode(val)}>
              <SelectTrigger className="h-8 rounded-lg bg-white text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="a4_sheet" className="text-xs">A4 Sheet (24 Labels · 3x8)</SelectItem>
                <SelectItem value="thermal_roll" className="text-xs">Thermal Roll (50mm x 25mm)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-slate-600">Sticker Copies</Label>
            <Select value={String(copies)} onValueChange={(val) => setCopies(parseInt(val))}>
              <SelectTrigger className="h-8 rounded-lg bg-white text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="6" className="text-xs">6 Stickers</SelectItem>
                <SelectItem value="12" className="text-xs">12 Stickers</SelectItem>
                <SelectItem value="24" className="text-xs">24 Stickers (1 Full A4)</SelectItem>
                <SelectItem value="48" className="text-xs">48 Stickers (2 A4 Sheets)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-slate-600">Override Sticker Price</Label>
            <Input
              type="number"
              placeholder={`${currencySymbol}${displayPrice}`}
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              className="h-8 rounded-lg bg-white text-xs font-mono"
            />
          </div>
        </div>

        {/* Preview Scroll Area */}
        <div className="p-6 overflow-y-auto flex-1 bg-slate-100/60">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3 text-center">
            Print Preview ({copies} Copies · {layoutMode === "a4_sheet" ? "A4 Grid" : "Continuous Thermal"})
          </p>

          {/* Barcode Grid Container */}
          <div 
            id="printable-barcode-sheet"
            className={cn(
              "mx-auto bg-white p-4 shadow-sm rounded-xl border border-slate-200",
              layoutMode === "a4_sheet" 
                ? "grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-w-[640px]" 
                : "flex flex-col gap-2 max-w-[280px]"
            )}
          >
            {Array.from({ length: copies }).map((_, idx) => (
              <div
                key={idx}
                className="border border-dashed border-slate-300 rounded-lg p-2 text-center bg-white flex flex-col justify-between h-[96px] overflow-hidden leading-tight select-none"
              >
                {/* Shop / Business Name */}
                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  {businessName || "BIZTRIX STORE"}
                </p>

                {/* Product Name */}
                <p className="text-[11px] font-bold text-slate-900 truncate px-0.5">
                  {name}
                </p>

                {/* Fake High-Density SVG Barcode */}
                <div className="flex flex-col items-center justify-center my-0.5">
                  <div className="flex items-center justify-center gap-[1.5px] h-6 px-1">
                    {code.split("").map((char, cIdx) => {
                      const codeNum = char.charCodeAt(0);
                      const width = codeNum % 3 === 0 ? "w-[2.5px]" : codeNum % 2 === 0 ? "w-[1.5px]" : "w-[1px]";
                      return (
                        <div
                          key={cIdx}
                          className={cn("bg-black h-full", width)}
                        />
                      );
                    })}
                    {/* Trailing guard bars */}
                    <div className="bg-black w-[2px] h-full" />
                    <div className="bg-transparent w-[1px] h-full" />
                    <div className="bg-black w-[1px] h-full" />
                    <div className="bg-transparent w-[2px] h-full" />
                    <div className="bg-black w-[2px] h-full" />
                  </div>
                  <span className="text-[9px] font-mono tracking-widest text-slate-800">
                    *{code}*
                  </span>
                </div>

                {/* Pricing Line */}
                <div className="flex items-center justify-center gap-2 text-[10px]">
                  {mrp > displayPrice && (
                    <span className="line-through text-slate-400 font-mono text-[9px]">
                      MRP: {currencySymbol}{mrp}
                    </span>
                  )}
                  <span className="font-bold text-slate-900 font-mono">
                    SALE: {currencySymbol}{displayPrice}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <DialogFooter className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <p className="text-[11px] text-slate-500">
            Ensure printer scale is set to <strong>100% (Actual Size)</strong> in print dialog.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose} className="h-9 rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handlePrint}
              className="h-9 px-4 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" /> Print {copies} Labels
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
