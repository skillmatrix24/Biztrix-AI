"use client";

import { useState, useMemo, useEffect } from "react";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { 
  Barcode, 
  Printer, 
  Layers, 
  Eye, 
  SlidersHorizontal, 
  RotateCcw, 
  Sparkles, 
  CheckCircle2, 
  AlertCircle,
  Plus,
  Trash2,
  PackageCheck
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import {
  BARCODE_LABEL_PRESETS,
  getLabelPreset,
  generateCode128Svg,
  computeSheetMetrics,
  expandBarcodePrintItems,
  generatePrintDocumentHtml,
  printBarcodeLabelsIsolated,
  type BarcodeLabelPreset,
  type BarcodePrintItem,
} from "@/lib/barcode-engine";

interface BarcodeLabelsModalProps {
  product?: any | null; // Single product shortcut
  products?: any[];     // Multi-SKU selection array
  businessName: string;
  currencySymbol: string;
  isOpen: boolean;
  onClose: () => void;
}

export function BarcodeLabelsModal({
  product,
  products,
  businessName,
  currencySymbol,
  isOpen,
  onClose,
}: BarcodeLabelsModalProps) {
  // Preset format selection
  const [selectedPresetId, setSelectedPresetId] = useState<BarcodeLabelPreset>("a4_24");
  const selectedPreset = useMemo(() => getLabelPreset(selectedPresetId), [selectedPresetId]);

  // Active view tab: "list" for editing quantities, "preview" for sheet inspection
  const [activeTab, setActiveTab] = useState<"list" | "preview">("list");

  // Multi-SKU items state
  const [items, setItems] = useState<BarcodePrintItem[]>([]);

  // Visual label toggles
  const [showBusinessName, setShowBusinessName] = useState(true);
  const [showMrp, setShowMrp] = useState(true);
  const [showPrice, setShowPrice] = useState(true);
  const [showSku, setShowSku] = useState(true);

  // Print in progress state
  const [isPrinting, setIsPrinting] = useState(false);

  // Initialize or re-sync items when modal opens
  useEffect(() => {
    if (!isOpen) return;

    const sourceProducts: any[] = [];
    if (Array.isArray(products) && products.length > 0) {
      sourceProducts.push(...products);
    } else if (product) {
      sourceProducts.push(product);
    }

    if (sourceProducts.length === 0) {
      setItems([]);
      return;
    }

    const defaultCopies = sourceProducts.length === 1 ? 24 : 1;

    const initialItems: BarcodePrintItem[] = sourceProducts.map((p) => {
      const mrp = Number(p.mrp || p.retailPrice || p.price || 0);
      const salePrice = Number(p.retailPrice || p.price || mrp);
      const stock = Math.max(0, Number(p.stock) || 0);

      return {
        id: p.id,
        sku: p.sku || p.barcode || p.id,
        barcode: p.barcode || p.sku || p.id,
        name: p.name || "Product",
        mrp,
        salePrice,
        stock,
        copies: defaultCopies,
      };
    });

    setItems(initialItems);
  }, [isOpen, product, products]);

  // Metrics computation
  const totalStickers = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.copies) || 0), 0),
    [items]
  );

  const sheetMetrics = useMemo(
    () => computeSheetMetrics(totalStickers, selectedPreset.labelsPerPage),
    [totalStickers, selectedPreset.labelsPerPage]
  );

  const expandedStickers = useMemo(
    () => expandBarcodePrintItems(items),
    [items]
  );

  // Handlers for modifying copies
  const handleUpdateCopies = (id: string, copies: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, copies: Math.max(0, copies) } : item
      )
    );
  };

  const handleUpdatePrice = (id: string, newSalePrice: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, salePrice: Math.max(0, newSalePrice) } : item
      )
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  // Quick batch filling actions
  const handleFillFromStock = () => {
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        copies: Math.max(1, item.stock || 1),
      }))
    );
    toast({
      title: "Copies Synced to Stock",
      description: "Each SKU quantity updated to match current inventory count.",
    });
  };

  const handleSetAllCopies = (count: number) => {
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        copies: count,
      }))
    );
  };

  const handleFillExactSheet = () => {
    if (selectedPreset.category !== "a4_sheet" || items.length === 0) return;
    const slotsNeeded = selectedPreset.labelsPerPage;
    const baseEach = Math.floor(slotsNeeded / items.length);
    let remainder = slotsNeeded % items.length;

    setItems((prev) =>
      prev.map((item) => {
        let extra = 0;
        if (remainder > 0) {
          extra = 1;
          remainder -= 1;
        }
        return {
          ...item,
          copies: Math.max(1, baseEach + extra),
        };
      })
    );
    toast({
      title: "Sheet Filled",
      description: `Distributed ${slotsNeeded} labels across ${items.length} selected SKUs.`,
    });
  };

  // Handle Isolated Clean Print
  const handlePrint = async () => {
    if (expandedStickers.length === 0) {
      toast({
        title: "No Stickers Selected",
        description: "Please specify at least 1 sticker quantity to print.",
        variant: "destructive",
      });
      return;
    }

    setIsPrinting(true);

    try {
      const htmlContent = generatePrintDocumentHtml({
        items,
        preset: selectedPreset,
        businessName,
        currencySymbol,
        showBusinessName,
        showMrp,
        showPrice,
        showSku,
      });

      const success = await printBarcodeLabelsIsolated(htmlContent);
      if (success) {
        toast({
          title: "Printing Initiated",
          description: `Dispatched ${totalStickers} labels (${selectedPreset.name}) to printer.`,
        });
      }
    } catch (err) {
      console.error("Print execution failed:", err);
      toast({
        title: "Print Failed",
        description: "Could not open print window. Please allow popups or check browser settings.",
        variant: "destructive",
      });
    } finally {
      setIsPrinting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[840px] max-h-[92vh] rounded-2xl border border-slate-200 bg-white p-0 overflow-hidden flex flex-col text-left">
        {/* Header */}
        <DialogHeader className="p-5 sm:p-6 bg-slate-900 text-white shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-400/20 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
                <Barcode className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  Print Barcode Sticker Labels
                  <Badge className="bg-amber-400 text-slate-950 font-bold text-[10px] px-2 py-0.5">
                    {items.length} {items.length === 1 ? "SKU" : "SKUs"} Selected
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300 mt-0.5">
                  Standards-compliant Code-128 barcodes for A4 adhesive sheets & thermal roll printers
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs text-slate-200 font-mono">
                Total: <strong className="text-white text-sm">{totalStickers}</strong> Labels
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* Configuration Bar */}
        <div className="p-3.5 sm:px-6 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shrink-0 text-xs">
          {/* Preset Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
            <Label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Label Format:
            </Label>
            <Select
              value={selectedPresetId}
              onValueChange={(val: any) => setSelectedPresetId(val)}
            >
              <SelectTrigger className="h-9 rounded-xl bg-white text-xs border-slate-200 flex-1 max-w-sm font-medium">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  A4 Adhesive Sheets (Laser / Inkjet)
                </div>
                {BARCODE_LABEL_PRESETS.filter((p) => p.category === "a4_sheet").map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.name}
                  </SelectItem>
                ))}
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-t border-slate-100 mt-1">
                  Thermal Roll Printers (Zebra / TVS / Xprinter)
                </div>
                {BARCODE_LABEL_PRESETS.filter((p) => p.category === "thermal_roll").map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Quick Preset Badges & Toggles */}
          <div className="flex items-center gap-2 flex-wrap">
            {selectedPreset.category === "a4_sheet" ? (
              <div className="flex items-center gap-1.5 bg-white border border-slate-200 px-2.5 py-1 rounded-lg text-[11px]">
                <Layers className="h-3.5 w-3.5 text-slate-500" />
                <span className="text-slate-600">
                  {sheetMetrics.totalPages} {sheetMetrics.totalPages === 1 ? "Sheet" : "Sheets"}
                </span>
                {sheetMetrics.unusedSlots > 0 ? (
                  <span className="text-amber-700 font-semibold">
                    ({sheetMetrics.unusedSlots} empty slots)
                  </span>
                ) : (
                  <span className="text-emerald-700 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" /> Exact Fit
                  </span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1 bg-white border border-slate-200 px-2.5 py-1 rounded-lg text-[11px] text-slate-600 font-mono">
                Continuous Roll · {totalStickers} Labels
              </div>
            )}

            {selectedPreset.category === "a4_sheet" && sheetMetrics.unusedSlots > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleFillExactSheet}
                className="h-7 px-2 text-[11px] font-semibold border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 rounded-lg gap-1"
                title="Automatically adjust copies so current A4 sheet is 100% filled"
              >
                <Sparkles className="h-3 w-3" /> Fill Sheet
              </Button>
            )}
          </div>
        </div>

        {/* Tab Switcher & Display Switches Bar */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="w-auto">
            <TabsList className="bg-slate-100 h-8 p-0.5 rounded-lg">
              <TabsTrigger value="list" className="text-xs font-semibold px-3 rounded-md gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5" /> SKUs & Quantities ({items.length})
              </TabsTrigger>
              <TabsTrigger value="preview" className="text-xs font-semibold px-3 rounded-md gap-1.5">
                <Eye className="h-3.5 w-3.5" /> Live Preview ({totalStickers})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Toggle Switches */}
          <div className="flex items-center gap-3.5 text-[11px] text-slate-600 flex-wrap">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <Switch checked={showBusinessName} onCheckedChange={setShowBusinessName} className="scale-75" />
              <span>Shop Name</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <Switch checked={showMrp} onCheckedChange={setShowMrp} className="scale-75" />
              <span>MRP</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <Switch checked={showPrice} onCheckedChange={setShowPrice} className="scale-75" />
              <span>Sale Price</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <Switch checked={showSku} onCheckedChange={setShowSku} className="scale-75" />
              <span>Code Text</span>
            </label>
          </div>
        </div>

        {/* Content Body: Scrollable */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-50/60">
          {activeTab === "list" ? (
            /* Tab 1: Multi-SKU Item Table & Quick Modifiers */
            <div className="space-y-4">
              {/* Quick Batch Actions Toolbar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleFillFromStock}
                    className="h-8 px-2.5 rounded-lg text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-100 gap-1"
                  >
                    <PackageCheck className="h-3.5 w-3.5 text-emerald-600" /> Match Current Stock
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleSetAllCopies(1)}
                    className="h-8 px-2.5 rounded-lg text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-100"
                  >
                    1 Each
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleSetAllCopies(24)}
                    className="h-8 px-2.5 rounded-lg text-xs font-semibold border-slate-200 text-slate-700 hover:bg-slate-100"
                  >
                    24 Each
                  </Button>
                </div>

                <div className="text-[11px] text-slate-500 font-medium">
                  {selectedPreset.description}
                </div>
              </div>

              {/* Items Card List */}
              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-xs">
                {items.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-xs">
                    No products selected for barcode printing.
                  </div>
                ) : (
                  items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                    >
                      {/* Product Metadata */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {item.name}
                          </h4>
                          <span className="text-[11px] font-mono text-slate-500 font-semibold bg-slate-100 px-1.5 py-0.5 rounded">
                            {item.sku}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                          <span>
                            Current Stock:{" "}
                            <strong className="text-slate-800">{item.stock ?? 0} units</strong>
                          </span>
                          <span>•</span>
                          <span>
                            MRP:{" "}
                            <strong className="text-slate-800">
                              {currencySymbol}{item.mrp.toFixed(0)}
                            </strong>
                          </span>
                        </div>
                      </div>

                      {/* Overrides & Copies Inputs */}
                      <div className="flex items-center gap-3 shrink-0">
                        {/* Sale Price Override */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Sticker Price
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">
                              {currencySymbol}
                            </span>
                            <Input
                              type="number"
                              min="0"
                              value={item.salePrice}
                              onChange={(e) =>
                                handleUpdatePrice(item.id, parseFloat(e.target.value) || 0)
                              }
                              className="w-24 h-8 pl-6 text-xs font-mono font-bold rounded-lg"
                            />
                          </div>
                        </div>

                        {/* Copies Input */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                            Stickers
                          </label>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleUpdateCopies(item.id, item.copies - 1)}
                              className="h-8 w-8 p-0 rounded-lg text-slate-600"
                              disabled={item.copies <= 0}
                            >
                              -
                            </Button>
                            <Input
                              type="number"
                              min="0"
                              value={item.copies}
                              onChange={(e) =>
                                handleUpdateCopies(item.id, parseInt(e.target.value) || 0)
                              }
                              className="w-16 h-8 text-center text-xs font-mono font-bold rounded-lg"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleUpdateCopies(item.id, item.copies + 1)}
                              className="h-8 w-8 p-0 rounded-lg text-slate-600"
                            >
                              +
                            </Button>
                          </div>
                        </div>

                        {/* Delete from batch button (only if > 1 item) */}
                        {items.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveItem(item.id)}
                            className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 rounded-lg self-end mb-0.5"
                            title="Remove from print batch"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            /* Tab 2: Realistic Vector Barcode Preview */
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                <span>
                  Visual Preview ({expandedStickers.length} Sticker Labels)
                </span>
                <span className="text-[11px] text-slate-400">
                  Barcode Type: <strong>Code 128 (Universal Scanner Compatible)</strong>
                </span>
              </div>

              {expandedStickers.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-xs text-slate-500">
                  Set sticker quantities greater than 0 to view live preview.
                </div>
              ) : (
                <div
                  className={cn(
                    "mx-auto bg-white p-4 shadow-sm rounded-xl border border-slate-200",
                    selectedPreset.category === "a4_sheet"
                      ? "grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-w-[640px]"
                      : "flex flex-col gap-2 max-w-[280px]"
                  )}
                >
                  {expandedStickers.slice(0, 48).map((item, idx) => {
                    const code = item.barcode || item.sku || item.id || "000000";
                    const svgMarkup = generateCode128Svg(code, {
                      height: 24,
                      moduleWidth: 1.4,
                      quietZone: false,
                    });
                    const hasDiscount = item.mrp > item.salePrice;

                    return (
                      <div
                        key={idx}
                        className="border border-dashed border-slate-300 rounded-lg p-2 text-center bg-white flex flex-col justify-between h-[96px] overflow-hidden leading-tight select-none shadow-2xs"
                      >
                        {/* Shop / Business Name */}
                        {showBusinessName && (
                          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500 truncate">
                            {businessName || "RETAIL STORE"}
                          </p>
                        )}

                        {/* Product Name */}
                        <p className="text-[11px] font-bold text-slate-900 truncate px-0.5">
                          {item.name}
                        </p>

                        {/* High-Precision Vector Code 128 SVG Barcode */}
                        <div className="flex flex-col items-center justify-center my-0.5">
                          <div
                            className="w-full flex items-center justify-center px-1"
                            dangerouslySetInnerHTML={{ __html: svgMarkup }}
                          />
                          {showSku && (
                            <span className="text-[9px] font-mono tracking-widest text-slate-800 mt-0.5 font-semibold">
                              *{code}*
                            </span>
                          )}
                        </div>

                        {/* Pricing Line */}
                        <div className="flex items-center justify-center gap-2 text-[10px]">
                          {showMrp && hasDiscount && (
                            <span className="line-through text-slate-400 font-mono text-[9px]">
                              MRP: {currencySymbol}{item.mrp.toFixed(0)}
                            </span>
                          )}
                          {showPrice && (
                            <span className="font-bold text-slate-900 font-mono">
                              SALE: {currencySymbol}{item.salePrice.toFixed(0)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {expandedStickers.length > 48 && (
                <p className="text-center text-[11px] text-slate-400 font-medium">
                  + {expandedStickers.length - 48} more labels will be printed across remaining pages.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-500 leading-tight">
            <span>
              💡 In the browser print dialog, set <strong>Scale to 100% (Actual Size)</strong> and{" "}
              <strong>Margins to None</strong> for pre-cut sticker paper.
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-10 px-4 rounded-xl text-xs font-semibold flex-1 sm:flex-initial"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handlePrint}
              disabled={isPrinting || totalStickers <= 0}
              className="h-10 px-5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs gap-1.5 flex-1 sm:flex-initial justify-center"
            >
              <Printer className="h-4 w-4" />
              {isPrinting ? "Preparing Printer..." : `Print ${totalStickers} Barcodes`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
