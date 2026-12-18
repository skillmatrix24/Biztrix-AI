"use client";

import { useEffect, useState } from "react";
import { Heart, Plus, PlusCircle, SmartphoneNfc, UserPlus, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { setDocumentNonBlocking, useFirestore, useAuth } from "@/firebase";
import { doc, serverTimestamp } from "firebase/firestore";
import { recordWhatsAppConsentEventAction } from "@/app/actions/consent-actions";
import { COMPLIANCE_CONSTANTS } from "@/lib/compliance-constants";
import { toast } from "@/hooks/use-toast";

const CUSTOMER_TYPES = ["Regular", "VIP", "Wholesale", "Risky", "B2B"];
const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Judiciary",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi",
  "Chandigarh",
];

interface NewCustomerDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSaveSuccess: (customerId: string) => void;
  businessId: string;
  currencySymbol: string;
  defaultState?: string;
}

export function NewCustomerDialog({
  isOpen,
  onOpenChange,
  onSaveSuccess,
  businessId,
  currencySymbol,
  defaultState,
}: NewCustomerDialogProps) {
  const firestore = useFirestore();
  const auth = useAuth();
  const [activeFormTab, setActiveFormTab] = useState("basic");
  const [isSaving, setIsSaving] = useState(false);
  const [customerFormData, setCustomerFormData] = useState<any>({
    name: "",
    phone: "",
    email: "",
    customerType: "Regular",
    address: "",
    state: "Maharashtra",
    gstin: "",
    openingBalance: 0,
    dob: "",
    gender: "Prefer not to say",
    whatsappOptIn: false,
    evidenceType: "inbound_optin_msg_id",
    evidenceRef: "",
    manualAttestationConfirmed: false,
    isVip: false,
    primaryBirthdayConsent: false,
    events: [],
    customFields: {},
  });
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldValue, setNewFieldValue] = useState("");

  useEffect(() => {
    if (isOpen && !customerFormData.id && defaultState) {
      setCustomerFormData((prev: any) => ({ ...prev, state: defaultState }));
    }
  }, [isOpen, defaultState, customerFormData.id]);

  const handleSaveCustomer = async () => {
    if (!businessId || !customerFormData.name || !customerFormData.phone || isSaving) return;
    const cleanPhone = customerFormData.phone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length < 10) {
      toast({
        variant: "destructive",
        title: "Invalid Phone",
        description: "Please enter a valid 10-digit mobile number.",
      });
      return;
    }

    const customerId = `c_${cleanPhone}`;
    const wantsOptIn = Boolean(customerFormData.whatsappOptIn);
    const selectedEvidenceType = customerFormData.evidenceType || "inbound_optin_msg_id";
    const trimmedEvidenceRef = String(customerFormData.evidenceRef || "").trim();

    if (wantsOptIn) {
      if (trimmedEvidenceRef.length < 4) {
        toast({
          variant: "destructive",
          title: "Consent Evidence Required",
          description: "Enter a valid evidence reference, or switch off marketing opt-in to save with No Valid Consent.",
        });
        return;
      }
      if (selectedEvidenceType === "paper_form_ref" && customerFormData.manualAttestationConfirmed !== true) {
        toast({
          variant: "destructive",
          title: "Staff Attestation Required",
          description: "Confirm the physical consent attestation declaration before recording paper form consent.",
        });
        return;
      }
    }

    setIsSaving(true);
    try {
      // Safe Default: Client writes ALWAYS start with No Valid Consent (opted_out).
      // Only authoritative server verification in recordWhatsAppConsentEventAction may grant whatsappOptIn: true.
      const safeDefaultConsent = {
        whatsappOptIn: false,
        whatsappConsentTimestamp: new Date().toISOString(),
        whatsappConsentSource: "pos_counter",
        whatsappConsentStatus: "opted_out",
        whatsappConsentVerificationLevel: COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.NONE,
        whatsappConsentDigitallyVerified: false,
        whatsappConsentTextVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
      };

      const {
        evidenceType: _omitType,
        evidenceRef: _omitRef,
        manualAttestationConfirmed: _omitAttest,
        ...profileFields
      } = customerFormData;

      setDocumentNonBlocking(
        doc(firestore, "businesses", businessId, "customers", customerId),
        {
          ...profileFields,
          ...safeDefaultConsent,
          id: customerId,
          createdAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (auth?.currentUser && businessId) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          const consentRes = await recordWhatsAppConsentEventAction({
            idToken,
            businessId,
            customerId,
            phone: cleanPhone,
            optIn: wantsOptIn,
            source: "pos_counter",
            textVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
            ...(wantsOptIn
              ? {
                  evidenceType: selectedEvidenceType,
                  evidenceRef: trimmedEvidenceRef,
                  ...(selectedEvidenceType === "paper_form_ref"
                    ? {
                        manualAttestationConfirmed: Boolean(customerFormData.manualAttestationConfirmed),
                        manualAttestationStatement: COMPLIANCE_CONSTANTS.MANUAL_PAPER_ATTESTATION_STATEMENT,
                      }
                    : {}),
                }
              : {}),
          });

          if (wantsOptIn && !consentRes.success) {
            toast({
              variant: "destructive",
              title: "Customer Saved — Opt-In Rejected (No Valid Consent)",
              description:
                consentRes.error ||
                "Consent evidence could not be verified on the server. Customer remains opted out.",
            });
          } else if (wantsOptIn && consentRes.success) {
            const levelLabel =
              consentRes.data?.verificationLevel === COMPLIANCE_CONSTANTS.VERIFICATION_LEVELS.VERIFIED_INBOUND
                ? "Verified Inbound Customer Opt-In"
                : "Manually Attested Physical Consent (Not Digitally Verified)";
            toast({
              title: "Customer & Consent Recorded",
              description: `Consent status: ${levelLabel}.`,
            });
          }
        } catch (err: any) {
          console.warn("POS consent verification notice:", err);
          if (wantsOptIn) {
            toast({
              variant: "destructive",
              title: "Customer Saved — Opt-In Not Verified",
              description:
                "Could not verify consent evidence with the server. Customer defaults to No Valid Consent (opted out).",
            });
          }
        }
      }

      onSaveSuccess(customerId);
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  const addCustomField = () => {
    if (!newFieldName.trim()) return;
    setCustomerFormData((prev: any) => ({
      ...prev,
      customFields: { ...prev.customFields, [newFieldName]: newFieldValue },
    }));
    setNewFieldName("");
    setNewFieldValue("");
  };

  const addEvent = (type: "birthday" | "anniversary" | "other") => {
    setCustomerFormData((prev: any) => ({
      ...prev,
      events: [
        ...(prev.events || []),
        {
          id: Math.random().toString(36).substr(2, 9),
          type,
          label: type === "birthday" ? "Birthday" : type === "anniversary" ? "Anniversary" : "Event",
          date: "",
        },
      ],
    }));
  };

  const removeEvent = (id: string) => {
    setCustomerFormData((prev: any) => ({
      ...prev,
      events: (prev.events || []).filter((e: any) => e.id !== id),
    }));
  };

  const updateEvent = (id: string, key: string, value: string) => {
    setCustomerFormData((prev: any) => ({
      ...prev,
      events: (prev.events || []).map((e: any) => (e.id === id ? { ...e, [key]: value } : e)),
    }));
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[680px] max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl border border-slate-200 w-[95vw] sm:w-full z-[200] bg-white">
        <DialogHeader className="px-6 py-5 bg-slate-900 text-white text-left shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <UserPlus className="h-5 w-5 text-white" />
            </div>
            <div className="text-left">
              <DialogTitle className="text-lg font-bold text-white">New Customer</DialogTitle>
              <DialogDescription className="text-slate-300 text-xs mt-0.5">
                Add customer profile to your business registry
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs value={activeFormTab} onValueChange={setActiveFormTab} className="flex flex-col flex-1 min-h-0">
          <div className="px-6 border-b border-slate-200 bg-slate-50 shrink-0">
            <TabsList className="bg-transparent h-11 p-0 gap-6 border-none overflow-x-auto scrollbar-hide flex">
              <TabsTrigger value="basic" className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 text-xs font-semibold px-0">
                Basic Info
              </TabsTrigger>
              <TabsTrigger value="loyalty" className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 text-xs font-semibold px-0">
                Loyalty
              </TabsTrigger>
              <TabsTrigger value="messages" className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 text-xs font-semibold px-0">
                Occasions &amp; Opt-in
              </TabsTrigger>
              <TabsTrigger value="custom" className="data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-11 text-xs font-semibold px-0">
                Extra Fields
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="p-6 flex-1 min-h-0 overflow-y-auto">
            <TabsContent value="basic" className="m-0 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Full Name *</Label>
                  <Input
                    value={customerFormData.name}
                    onChange={(e) => setCustomerFormData({ ...customerFormData, name: e.target.value })}
                    className="h-10 rounded-lg font-medium"
                    placeholder="Enter customer name"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Mobile Number *</Label>
                  <Input
                    value={customerFormData.phone}
                    onChange={(e) =>
                      setCustomerFormData({
                        ...customerFormData,
                        phone: e.target.value.replace(/\D/g, ""),
                      })
                    }
                    className="h-10 rounded-lg font-mono tabular-nums"
                    placeholder="10-digit mobile"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Customer Type</Label>
                  <Select
                    value={customerFormData.customerType}
                    onValueChange={(v: any) =>
                      setCustomerFormData({ ...customerFormData, customerType: v })
                    }
                  >
                    <SelectTrigger className="h-10 rounded-lg font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[300]">
                      {CUSTOMER_TYPES.map((t) => (
                        <SelectItem key={t} value={t} className="text-xs font-medium">
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">GSTIN (Optional)</Label>
                  <Input
                    value={customerFormData.gstin}
                    onChange={(e) =>
                      setCustomerFormData({
                        ...customerFormData,
                        gstin: e.target.value.toUpperCase(),
                      })
                    }
                    placeholder="27AAAAA0000A1Z5"
                    className="h-10 rounded-lg font-mono text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5 text-left">
                <Label className="text-xs font-semibold text-slate-700">Address</Label>
                <Textarea
                  value={customerFormData.address}
                  onChange={(e) =>
                    setCustomerFormData({ ...customerFormData, address: e.target.value })
                  }
                  className="min-h-[72px] rounded-lg"
                  placeholder="Street, city, PIN code"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">State</Label>
                  <Select
                    value={customerFormData.state}
                    onValueChange={(v) => setCustomerFormData({ ...customerFormData, state: v })}
                  >
                    <SelectTrigger className="h-10 rounded-lg font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-60 z-[300]">
                      {INDIAN_STATES.map((s) => (
                        <SelectItem key={s} value={s} className="text-xs">
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Opening Balance ({currencySymbol})
                  </Label>
                  <Input
                    type="number"
                    value={customerFormData.openingBalance}
                    onChange={(e) =>
                      setCustomerFormData({
                        ...customerFormData,
                        openingBalance: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="h-10 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="loyalty" className="m-0 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Reward Points</Label>
                  <Input
                    type="number"
                    value={customerFormData.rewardPoints || 0}
                    onChange={(e) =>
                      setCustomerFormData({
                        ...customerFormData,
                        rewardPoints: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="h-10 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Wallet Balance ({currencySymbol})
                  </Label>
                  <Input
                    type="number"
                    value={customerFormData.walletBalance || 0}
                    onChange={(e) =>
                      setCustomerFormData({
                        ...customerFormData,
                        walletBalance: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="h-10 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl text-left">
                <span className="text-xs font-semibold text-slate-800">Mark as VIP Customer</span>
                <Switch
                  checked={customerFormData.isVip}
                  onCheckedChange={(v) => setCustomerFormData({ ...customerFormData, isVip: v })}
                />
              </div>
            </TabsContent>

            <TabsContent value="messages" className="m-0 space-y-5">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-left space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <SmartphoneNfc className="h-4 w-4 text-slate-700 shrink-0" />
                    <div>
                      <span className="text-xs font-semibold text-slate-900 block">
                        WhatsApp Promotional &amp; Marketing Opt-in
                      </span>
                      <span className="text-[11px] text-slate-600 leading-tight block">
                        Defaults to No Valid Consent. Requires either a server-verified inbound WhatsApp opt-in message or manually attested physical consent.
                      </span>
                    </div>
                  </div>
                  <Switch
                    checked={customerFormData.whatsappOptIn}
                    onCheckedChange={(v) =>
                      setCustomerFormData({
                        ...customerFormData,
                        whatsappOptIn: v,
                        manualAttestationConfirmed: v ? customerFormData.manualAttestationConfirmed : false,
                      })
                    }
                  />
                </div>

                {customerFormData.whatsappOptIn && (
                  <div className="pt-2.5 border-t border-slate-200 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-800">Evidence Source *</Label>
                        <Select
                          value={customerFormData.evidenceType || "inbound_optin_msg_id"}
                          onValueChange={(val) =>
                            setCustomerFormData({
                              ...customerFormData,
                              evidenceType: val,
                              manualAttestationConfirmed: false,
                            })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs bg-white border-slate-200">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[350]">
                            <SelectItem value="inbound_optin_msg_id" className="text-xs">
                              Verified Inbound WhatsApp Opt-In Message ID
                            </SelectItem>
                            <SelectItem value="paper_form_ref" className="text-xs">
                              Physical Consent Form Ref (Manually Attested)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-800">
                          {customerFormData.evidenceType === "paper_form_ref"
                            ? "Physical Form / Slip Ref *"
                            : "Meta Inbound Message ID (wamid) *"}
                        </Label>
                        <Input
                          placeholder={
                            customerFormData.evidenceType === "paper_form_ref"
                              ? "e.g. FORM-2026-104"
                              : "e.g. wamid.HBgM..."
                          }
                          value={customerFormData.evidenceRef || ""}
                          onChange={(e) =>
                            setCustomerFormData({ ...customerFormData, evidenceRef: e.target.value })
                          }
                          className="h-8 text-xs bg-white border-slate-200 font-mono"
                        />
                      </div>
                    </div>

                    {customerFormData.evidenceType === "inbound_optin_msg_id" ? (
                      <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                        <strong>Server-Verified Inbound Opt-In:</strong> The server verifies that this exact message ID exists in your HMAC-authenticated inbound WhatsApp records, matches this business account and customer phone, and contains an explicit opt-in reply (e.g. YES / OPT IN).
                      </div>
                    ) : (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                        <p className="text-[11px] font-semibold text-amber-950">
                          Manually Attested Physical Consent — Not Independently Digitally Verified
                        </p>
                        <div className="flex items-start gap-2">
                          <Checkbox
                            id="new-cust-paper-attestation"
                            checked={customerFormData.manualAttestationConfirmed === true}
                            onCheckedChange={(checked) =>
                              setCustomerFormData({
                                ...customerFormData,
                                manualAttestationConfirmed: checked === true,
                              })
                            }
                            className="mt-0.5"
                          />
                          <label
                            htmlFor="new-cust-paper-attestation"
                            className="text-[11px] text-amber-900 leading-snug cursor-pointer"
                          >
                            I declare as an authorized representative that this customer gave genuine signed physical permission for WhatsApp promotional messages. I understand Biztrix cannot digitally verify physical forms.
                          </label>
                        </div>
                      </div>
                    )}

                    <p className="text-[10px] text-slate-500">
                      Note: OTP-based marketing consent is currently unavailable (no server-verified OTP consent service is active). Unverified or rejected references default to No Valid Consent.
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-3 text-left">
                <Label className="text-xs font-semibold text-slate-700">Family Occasions</Label>
                <div className="grid grid-cols-3 gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => addEvent("birthday")} className="h-9 text-xs">
                    <Plus className="mr-1 h-3.5 w-3.5" /> Birthday
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => addEvent("anniversary")} className="h-9 text-xs">
                    <Heart className="mr-1 h-3.5 w-3.5" /> Anniversary
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => addEvent("other")} className="h-9 text-xs">
                    <PlusCircle className="mr-1 h-3.5 w-3.5" /> Event
                  </Button>
                </div>
                <div className="space-y-2.5">
                  {customerFormData.events?.map((ev: any) => (
                    <div
                      key={ev.id}
                      className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-end gap-2.5"
                    >
                      <div className="flex-1 w-full space-y-1 text-left">
                        <Label className="text-[11px] text-slate-500">Label</Label>
                        <Input
                          value={ev.label}
                          onChange={(e) => updateEvent(ev.id, "label", e.target.value)}
                          className="h-9 text-xs bg-white"
                        />
                      </div>
                      <div className="w-full sm:w-40 space-y-1 text-left">
                        <Label className="text-[11px] text-slate-500">Date</Label>
                        <Input
                          type="date"
                          value={ev.date}
                          onChange={(e) => updateEvent(ev.id, "date", e.target.value)}
                          className="h-9 text-xs bg-white"
                        />
                      </div>
                      <Button type="button" variant="ghost" size="icon" onClick={() => removeEvent(ev.id)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="custom" className="m-0 space-y-4">
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  placeholder="Field name"
                  value={newFieldName}
                  onChange={(e) => setNewFieldName(e.target.value)}
                  className="h-9 text-xs flex-1"
                />
                <Input
                  placeholder="Value"
                  value={newFieldValue}
                  onChange={(e) => setNewFieldValue(e.target.value)}
                  className="h-9 text-xs flex-1"
                />
                <Button type="button" onClick={addCustomField} variant="secondary" className="h-9 px-3 shrink-0">
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              <div className="space-y-2">
                {Object.entries(customerFormData.customFields || {}).map(([key, value]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200 text-left"
                  >
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500">{key}</p>
                      <p className="text-xs font-medium text-slate-900">{String(value)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = { ...customerFormData.customFields };
                        delete updated[key];
                        setCustomerFormData((prev: any) => ({ ...prev, customFields: updated }));
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </TabsContent>
          </div>
        </Tabs>

        <DialogFooter className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-row gap-3 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="flex-1 h-10 rounded-lg text-xs font-semibold"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!customerFormData.name || !customerFormData.phone || isSaving}
            onClick={handleSaveCustomer}
            className="flex-1 h-10 bg-primary hover:bg-primary/90 text-xs font-bold rounded-lg text-white"
          >
            {isSaving ? "Saving..." : "Save Customer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
