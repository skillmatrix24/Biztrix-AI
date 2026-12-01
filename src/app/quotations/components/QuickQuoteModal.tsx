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
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, FileSpreadsheet, Loader2, Check } from "lucide-react";
import { doc, collection, serverTimestamp } from "firebase/firestore";
import { useFirestore, addDocumentNonBlocking, useUser } from "@/firebase";
import { toast } from "@/hooks/use-toast";

interface LineItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
  gstRate: number;
}

interface QuickQuoteModalProps {
  businessId: string;
  business: any;
  currencySymbol: string;
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (quoteId: string) => void;
}

export function QuickQuoteModal({
  businessId,
  business,
  currencySymbol,
  isOpen,
  onClose,
  onCreated
}: QuickQuoteModalProps) {
  const firestore = useFirestore();
  const { user } = useUser();

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<LineItem[]>([
    { id: "1", name: "", quantity: 1, price: 0, gstRate: 18 }
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Totals calculations
  const subtotal = items.reduce((sum, item) => sum + (item.quantity * item.price), 0);
  const taxTotal = items.reduce((sum, item) => sum + (item.quantity * item.price * (item.gstRate / 100)), 0);
  const finalPayout = Math.round(subtotal + taxTotal);

  const handleAddItem = () => {
    setItems([
      ...items,
      { id: String(Date.now()), name: "", quantity: 1, price: 0, gstRate: 18 }
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems(items.filter(it => it.id !== id));
  };

  const handleUpdateItem = (id: string, field: keyof LineItem, value: any) => {
    setItems(items.map(it => {
      if (it.id === id) {
        return { ...it, [field]: value };
      }
      return it;
    }));
  };

  const handleSubmit = async () => {
    if (!customerName.trim()) {
      toast({ variant: "destructive", title: "Customer Name Required", description: "Please enter customer or company name." });
      return;
    }

    const validItems = items.filter(it => it.name.trim() && it.price > 0);
    if (validItems.length === 0) {
      toast({ variant: "destructive", title: "Items Required", description: "Please add at least one item with a valid price." });
      return;
    }

    setIsSubmitting(true);
    try {
      const quoteNumber = `Q-${Math.floor(1000 + Math.random() * 9000)}`;
      const quoteDoc = {
        id: quoteNumber,
        quotationId: quoteNumber,
        businessId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || undefined,
        items: validItems.map(it => ({
          name: it.name.trim(),
          quantity: Number(it.quantity) || 1,
          price: Number(it.price) || 0,
          gstRate: Number(it.gstRate) || 0,
        })),
        totals: {
          subtotal: Math.round(subtotal),
          taxTotal: Math.round(taxTotal),
          finalPayout,
        },
        notes: notes.trim() || undefined,
        status: "sent",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const quotesRef = collection(firestore, "businesses", businessId, "quotations");
      addDocumentNonBlocking(quotesRef, quoteDoc);

      toast({
        title: "Quotation Generated",
        description: `Quotation ${quoteNumber} for ${customerName} saved (${currencySymbol}${finalPayout.toLocaleString('en-IN')}).`
      });

      if (onCreated) onCreated(quoteNumber);
      handleReset();
      onClose();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error Creating Quotation", description: err?.message || "Failed to save." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setCustomerName("");
    setCustomerPhone("");
    setNotes("");
    setItems([{ id: "1", name: "", quantity: 1, price: 0, gstRate: 18 }]);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[620px] max-h-[85vh] rounded-2xl border border-slate-200 bg-white p-0 overflow-hidden flex flex-col text-left">
        <DialogHeader className="p-6 bg-slate-900 text-white shrink-0">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-amber-400" />
            <DialogTitle className="text-lg font-bold text-white">Create Quick Quotation</DialogTitle>
          </div>
          <DialogDescription className="text-slate-300 text-xs mt-1">
            Generate a fast price estimate for your client. Quotations do not deduct inventory.
          </DialogDescription>
        </DialogHeader>

        <div className="p-6 overflow-y-auto space-y-4 flex-1 text-xs">
          {/* Customer Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Client / Customer Name *</Label>
              <Input
                placeholder="e.g. Ramesh Enterprises"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="h-10 rounded-xl text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Client Mobile (for WhatsApp)</Label>
              <Input
                placeholder="e.g. 9876543210"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="h-10 rounded-xl text-xs font-mono"
              />
            </div>
          </div>

          {/* Items Section */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Items / Services *
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddItem}
                className="h-7 text-xs rounded-lg px-2.5"
              >
                <Plus className="h-3 w-3 mr-1" /> Add Row
              </Button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div key={item.id} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <div className="col-span-5">
                    <Input
                      placeholder={`Item #${idx + 1} name`}
                      value={item.name}
                      onChange={(e) => handleUpdateItem(item.id, "name", e.target.value)}
                      className="h-9 rounded-lg text-xs bg-white"
                    />
                  </div>
                  <div className="col-span-2">
                    <Input
                      type="number"
                      placeholder="Qty"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => handleUpdateItem(item.id, "quantity", parseFloat(e.target.value) || 1)}
                      className="h-9 rounded-lg text-xs text-center font-mono bg-white"
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number"
                      placeholder={`Rate (${currencySymbol})`}
                      value={item.price || ""}
                      onChange={(e) => handleUpdateItem(item.id, "price", parseFloat(e.target.value) || 0)}
                      className="h-9 rounded-lg text-xs text-right font-mono font-semibold bg-white"
                    />
                  </div>
                  <div className="col-span-2 flex items-center justify-end gap-1">
                    <Select 
                      value={String(item.gstRate)} 
                      onValueChange={(val) => handleUpdateItem(item.id, "gstRate", parseInt(val))}
                    >
                      <SelectTrigger className="h-9 w-14 rounded-lg text-[10px] font-mono bg-white px-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        {[0, 5, 12, 18, 28].map(r => (
                          <SelectItem key={r} value={String(r)} className="text-xs">{r}%</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5 pt-2">
            <Label className="text-xs font-semibold text-slate-700">Remarks / Validity Terms</Label>
            <Textarea
              placeholder="e.g. Delivery within 5 days. 50% advance payment terms."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[60px] rounded-xl text-xs"
            />
          </div>

          {/* Summary Box */}
          <div className="rounded-xl bg-slate-900 text-white p-4 flex items-center justify-between">
            <div className="space-y-0.5 text-xs">
              <p className="text-slate-300">
                Subtotal: {currencySymbol}{Math.round(subtotal).toLocaleString("en-IN")} • GST: {currencySymbol}{Math.round(taxTotal).toLocaleString("en-IN")}
              </p>
              <p className="text-[11px] text-slate-400">Total payable upon conversion</p>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase font-bold text-amber-400">Estimate Total</span>
              <p className="text-xl font-bold font-mono tabular-nums">
                {currencySymbol}{finalPayout.toLocaleString("en-IN")}
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="p-4 sm:px-6 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <Button variant="outline" onClick={onClose} className="h-10 rounded-xl text-xs">
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="h-10 px-5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white shadow-xs"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Saving...
              </>
            ) : (
              <>
                <Check className="h-4 w-4 mr-1.5" /> Save Quotation
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
