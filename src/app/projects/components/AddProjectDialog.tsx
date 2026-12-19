"use client";

import { suggestProjectTasksAction } from "@/app/actions/ai-actions";
import { useEffect, useState, useMemo } from "react";
import { Plus, Zap, Sparkles, Loader2, Users, ChevronDown, X, Check, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";

import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { TeamAssigneeSelect } from "@/components/team/TeamAssigneeSelect";
import { useFirestore, getClientIdToken } from "@/firebase";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";

interface AddProjectDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: any) => void;
  customersList: any[];
  leadsList: any[];
  businessUsers: any[];
  initialLead?: any | null;
  businessId?: string;
}

interface TempTask {
  id: string;
  title: string;
  description: string;
  section: string;
  priority: "high" | "medium" | "low";
}

export function AddProjectDialog({
  isOpen,
  onOpenChange,
  onSubmit,
  customersList,
  leadsList,
  businessUsers,
  initialLead,
  businessId,
}: AddProjectDialogProps) {
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    clientType: "customer" as "customer" | "lead",
    clientId: "",
    deadline: "",
    team: [] as string[],
  });

  const firestore = useFirestore();
  const [clientSearch, setClientSearch] = useState("");
  const [isClientPickerOpen, setIsClientPickerOpen] = useState(false);
  const [isQuickAddCustomerOpen, setIsQuickAddCustomerOpen] = useState(false);
  const [quickCustData, setQuickCustData] = useState({
    name: "",
    phone: "",
    businessName: "",
    email: "",
  });
  const [isSavingQuickCust, setIsSavingQuickCust] = useState(false);
  const [localExtraCustomers, setLocalExtraCustomers] = useState<any[]>([]);

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessId) {
      toast({
        variant: "destructive",
        title: "Missing Business ID",
        description: "Cannot identify business workspace.",
      });
      return;
    }
    if (!quickCustData.name.trim() || !quickCustData.phone.trim()) {
      toast({
        variant: "destructive",
        title: "Missing Details",
        description: "Customer Name and Mobile Phone are required.",
      });
      return;
    }

    const cleanPhone = quickCustData.phone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length < 10) {
      toast({
        variant: "destructive",
        title: "Invalid Phone",
        description: "Please enter a valid 10-digit mobile number.",
      });
      return;
    }

    setIsSavingQuickCust(true);
    try {
      const customerId = `c_${cleanPhone}`;
      const newCustomer = {
        id: customerId,
        tenantId: businessId,
        name: quickCustData.name.trim(),
        phone: quickCustData.phone.trim(),
        normalizedPhone: cleanPhone,
        businessName: quickCustData.businessName.trim(),
        email: quickCustData.email.trim(),
        customerType: "Regular",
        createdAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      };

      const custDocRef = doc(firestore, "businesses", businessId, "customers", customerId);
      await setDoc(custDocRef, newCustomer, { merge: true });

      setLocalExtraCustomers((prev) => [newCustomer, ...prev.filter((c) => c.id !== customerId)]);
      setFormData((prev) => ({
        ...prev,
        clientType: "customer",
        clientId: customerId,
      }));

      toast({
        title: "Customer Added & Selected",
        description: `${quickCustData.name} has been registered and selected for this project.`,
      });

      setQuickCustData({ name: "", phone: "", businessName: "", email: "" });
      setIsQuickAddCustomerOpen(false);
      setIsClientPickerOpen(false);
    } catch (err: any) {
      console.error("Failed to add customer:", err);
      toast({
        variant: "destructive",
        title: "Failed to Add Customer",
        description: err.message || "Could not register customer.",
      });
    } finally {
      setIsSavingQuickCust(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !initialLead) return;
    setFormData((prev) => ({
      ...prev,
      title:
        prev.title ||
        `${initialLead.name || "Client"}${initialLead.interest ? ` — ${initialLead.interest}` : " Project"}`,
      description: prev.description || initialLead.notes || initialLead.interest || "",
      clientType: initialLead.convertedCustomerId ? "customer" : "lead",
      clientId: initialLead.convertedCustomerId || initialLead.id || "",
      team:
        prev.team.length > 0
          ? prev.team
          : initialLead.assignedTo
            ? [initialLead.assignedTo]
            : [],
    }));
  }, [isOpen, initialLead]);

  const toggleTeamMember = (id: string) => {
    setFormData((prev) => {
      const exists = prev.team.includes(id);
      return {
        ...prev,
        team: exists ? prev.team.filter((item) => item !== id) : [...prev.team, id],
      };
    });
  };

  const removeTeamMember = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      team: prev.team.filter((item) => item !== id),
    }));
  };

  const selectAllTeam = () => {
    setFormData((prev) => ({
      ...prev,
      team: businessUsers.map((u) => u.id),
    }));
  };

  const clearAllTeam = () => {
    setFormData((prev) => ({
      ...prev,
      team: [],
    }));
  };

  const [deepResearch, setDeepResearch] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [suggestedTasks, setSuggestedTasks] = useState<TempTask[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [whatsAppSync] = useState(true);

  const handleSuggestTasks = async () => {
    if (!formData.title.trim()) {
      toast({
        variant: "destructive",
        title: "Project Name Required",
        description: "Please enter a project name first.",
      });
      return;
    }
    setIsAiLoading(true);
    try {
      const result = await suggestProjectTasksAction(await getClientIdToken(), {
        title: formData.title,
        description: formData.description,
        deepResearch,
      });
      const tasksWithIds = result.tasks.map((t) => ({
        ...t,
        id: Math.random().toString(36).substr(2, 9),
      }));
      setSuggestedTasks(tasksWithIds);
      setSelectedTaskIds(tasksWithIds.map((t) => t.id));
      toast({
        title: "Tasks Generated",
        description: `Suggested ${result.tasks.length} tasks.`,
      });
    } catch (e) {
      console.error(e);
      toast({
        variant: "destructive",
        title: "AI Error",
        description: "Could not generate suggestions.",
      });
    } finally {
      setIsAiLoading(false);
    }
  };

  const toggleTask = (id: string) => {
    setSelectedTaskIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedTaskIds.length === suggestedTasks.length) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(suggestedTasks.map((t) => t.id));
    }
  };

  const handleMergeSelected = () => {
    if (selectedTaskIds.length < 2) return;

    const tasksToMerge = suggestedTasks.filter((t) => selectedTaskIds.includes(t.id));
    const mergedTask: TempTask = {
      id: Math.random().toString(36).substr(2, 9),
      title: "Merged: " + tasksToMerge[0].title,
      description: tasksToMerge.map((t) => `• ${t.title}: ${t.description}`).join("\n"),
      section: tasksToMerge[0].section,
      priority: tasksToMerge.some((t) => t.priority === "high") ? "high" : "medium",
    };

    const remainingTasks = suggestedTasks.filter((t) => !selectedTaskIds.includes(t.id));
    setSuggestedTasks([...remainingTasks, mergedTask]);
    setSelectedTaskIds([mergedTask.id]);
    toast({ title: "Tasks Merged" });
  };

  const handleSubmit = () => {
    const finalTasks = suggestedTasks
      .filter((t) => selectedTaskIds.includes(t.id))
      .map((t) => ({
        ...t,
        dueDate: formData.deadline || new Date().toISOString().split("T")[0],
        remindWhatsApp: whatsAppSync,
      }));

    onSubmit({ ...formData, initialTasks: finalTasks });
    setFormData({
      title: "",
      description: "",
      clientType: "customer",
      clientId: "",
      deadline: "",
      team: [],
    });
    setSuggestedTasks([]);
    setSelectedTaskIds([]);
    setDeepResearch(false);
  };

  const isFormValid = useMemo(() => {
    return (
      formData.title.trim().length > 0 &&
      formData.clientId.length > 0 &&
      formData.deadline.length > 0 &&
      formData.team.length > 0
    );
  }, [formData]);

  const groupedTasks = useMemo(() => {
    const groups: Record<string, TempTask[]> = {};
    suggestedTasks.forEach((t) => {
      const sec = t.section || "General";
      if (!groups[sec]) groups[sec] = [];
      groups[sec].push(t);
    });
    return groups;
  }, [suggestedTasks]);

  const mergedCustomersList = useMemo(() => {
    const map = new Map<string, any>();
    // Prepend locally added customers first so they appear at the top
    localExtraCustomers.forEach((c) => {
      if (c) {
        const key = c.id || c.phone;
        if (key) map.set(key, c);
      }
    });
    (customersList || []).forEach((c) => {
      if (c) {
        const key = c.id || c.phone;
        if (key && !map.has(key)) {
          map.set(key, c);
        }
      }
    });
    return Array.from(map.values());
  }, [customersList, localExtraCustomers]);

  const activeClientList = useMemo(() => {
    const rawList = formData.clientType === "customer" ? mergedCustomersList : leadsList || [];
    return rawList
      .map((item: any, idx: number) => {
        const cleanId = item.id || (item.phone ? `c_${String(item.phone).replace(/\D/g, "").slice(-10)}` : `client_${idx}`);
        const displayName = item.name || item.customerName || item.businessName || (item.phone ? `Customer (${item.phone})` : "Unnamed Client");
        return {
          ...item,
          id: cleanId,
          displayName,
          displayPhone: item.phone || item.normalizedPhone || "",
          displayCompany: item.businessName || "",
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [formData.clientType, mergedCustomersList, leadsList]);

  const filteredClientList = useMemo(() => {
    if (!clientSearch.trim()) return activeClientList;
    const q = clientSearch.toLowerCase().trim();
    return activeClientList.filter((c) => {
      const name = (c.displayName || "").toLowerCase();
      const phone = (c.displayPhone || "").toLowerCase();
      const email = (c.email || "").toLowerCase();
      const company = (c.displayCompany || "").toLowerCase();
      return name.includes(q) || phone.includes(q) || email.includes(q) || company.includes(q);
    });
  }, [activeClientList, clientSearch]);

  const selectedClient = useMemo(() => {
    return activeClientList.find((c) => c.id === formData.clientId);
  }, [activeClientList, formData.clientId]);

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button className="w-full sm:w-auto bg-slate-900 hover:bg-slate-800 text-white h-10 px-4 font-semibold text-xs rounded-xl gap-2">
            <Plus className="h-4 w-4" /> New Project
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-[680px] rounded-2xl border border-slate-200 bg-white p-0 overflow-hidden w-[95vw] sm:w-full">
          <DialogHeader className="p-6 bg-slate-900 text-white text-left">
            <div className="flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-xl bg-white/10 flex items-center justify-center border border-white/15 shrink-0">
                <Zap className="h-5 w-5 text-white" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-white">
                  Create New Project
                </DialogTitle>
                <DialogDescription className="text-slate-300 text-xs mt-0.5">
                  Link a client, deadline, team owner, and optional starter checklist.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="p-6 space-y-5 max-h-[62vh] overflow-y-auto">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Project Name *</Label>
                <Input
                  placeholder="e.g. Office Renovation, Solar Installation..."
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="h-10 rounded-xl border-slate-300 bg-white text-sm shadow-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Description / Scope Notes</Label>
                <Textarea
                  placeholder="Scope, key milestones, deliverables, or client notes..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="min-h-[84px] rounded-xl border-slate-300 bg-white p-3.5 text-sm shadow-xs"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Switch
                    id="deep-research"
                    checked={deepResearch}
                    onCheckedChange={setDeepResearch}
                  />
                  <Label htmlFor="deep-research" className="text-xs font-semibold text-slate-700 cursor-pointer">
                    Detailed Task Breakdown
                  </Label>
                </div>
                <Button
                  type="button"
                  disabled={isAiLoading || !formData.title.trim()}
                  onClick={handleSuggestTasks}
                  variant="outline"
                  className="h-9 rounded-xl border-slate-200 bg-white text-slate-900 font-semibold text-xs gap-1.5 w-full sm:w-auto"
                >
                  {isAiLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  )}
                  Suggest Starter Tasks
                </Button>
              </div>

              {suggestedTasks.length > 0 && (
                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Suggested Tasks
                    </h4>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs font-medium"
                        onClick={toggleSelectAll}
                      >
                        Toggle All
                      </Button>
                      {selectedTaskIds.length >= 2 && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleMergeSelected}
                          className="h-7 text-xs font-medium bg-amber-100 text-amber-800"
                        >
                          Merge Selected
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
                    {Object.entries(groupedTasks).map(([section, tasks]) => (
                      <div key={section} className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-500">{section}</p>
                        <div className="space-y-2">
                          {tasks.map((task) => (
                            <div
                              key={task.id}
                              className={cn(
                                "flex items-start gap-3 p-3.5 rounded-xl border transition-all",
                                selectedTaskIds.includes(task.id)
                                  ? "bg-white border-slate-900/40 shadow-xs ring-1 ring-slate-900/10"
                                  : "bg-white border-slate-200 hover:border-slate-300"
                              )}
                            >
                              <Checkbox
                                checked={selectedTaskIds.includes(task.id)}
                                onCheckedChange={() => toggleTask(task.id)}
                                className="mt-0.5"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-slate-900 truncate">
                                  {task.title}
                                </p>
                                <p className="text-xs text-slate-500 line-clamp-1">
                                  {task.description}
                                </p>
                              </div>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[11px] capitalize shrink-0",
                                  task.priority === "high"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : "bg-slate-100 text-slate-600 border-slate-200"
                                )}
                              >
                                {task.priority}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <Separator />

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Client Category</Label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, clientType: "customer", clientId: "" }))}
                  className={cn(
                    "py-2 text-xs font-semibold rounded-lg transition-all",
                    formData.clientType === "customer"
                      ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  Existing Customer ({customersList?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, clientType: "lead", clientId: "" }))}
                  className={cn(
                    "py-2 text-xs font-semibold rounded-lg transition-all",
                    formData.clientType === "lead"
                      ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  Inbound Lead ({leadsList?.length || 0})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    {formData.clientType === "customer" ? "Customer *" : "Lead *"}
                  </Label>
                  {formData.clientType === "customer" && (
                    <button
                      type="button"
                      onClick={() => setIsQuickAddCustomerOpen(true)}
                      className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <UserPlus className="h-3 w-3" /> + New Customer
                    </button>
                  )}
                </div>

                <Popover open={isClientPickerOpen} onOpenChange={setIsClientPickerOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full h-10 rounded-xl border-slate-300 bg-white justify-between px-3 text-left font-normal shadow-xs hover:bg-slate-50"
                    >
                      {selectedClient ? (
                        <div className="flex items-center gap-2 truncate">
                          <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold text-xs text-slate-900 truncate">
                            {selectedClient.displayName}
                          </span>
                          {selectedClient.displayPhone && (
                            <span className="text-[11px] font-mono text-slate-500 shrink-0">
                              ({selectedClient.displayPhone})
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {activeClientList.length > 0 ? "Select Client from Directory..." : "No records found"}
                        </span>
                      )}
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0 ml-2" />
                    </Button>
                  </PopoverTrigger>

                  <PopoverContent className="w-[320px] sm:w-[360px] p-2 rounded-2xl shadow-xl border border-slate-200 bg-white z-50" align="start">
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <Input
                          placeholder="Search by name, phone, company..."
                          value={clientSearch}
                          onChange={(e) => setClientSearch(e.target.value)}
                          className="h-8 pl-8 text-xs rounded-lg border-slate-200 bg-slate-50 focus-visible:ring-1 focus-visible:ring-slate-900"
                          autoFocus
                        />
                      </div>

                      <ScrollArea className="max-h-56 overflow-y-auto">
                        <div className="space-y-0.5 p-0.5">
                          {filteredClientList.length === 0 ? (
                            <div className="p-4 text-center space-y-2">
                              <p className="text-xs text-slate-500">
                                {clientSearch
                                  ? "No matching records found."
                                  : `No ${formData.clientType === "customer" ? "customers" : "leads"} in directory.`}
                              </p>
                              {formData.clientType === "customer" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setIsClientPickerOpen(false);
                                    setIsQuickAddCustomerOpen(true);
                                  }}
                                  className="h-8 text-xs rounded-lg gap-1.5 border-slate-200"
                                >
                                  <UserPlus className="h-3.5 w-3.5 text-primary" /> + Quick Add Customer
                                </Button>
                              )}
                            </div>
                          ) : (
                            filteredClientList.map((item) => {
                              const isSelected = item.id === formData.clientId;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => {
                                    setFormData((prev) => ({ ...prev, clientId: item.id }));
                                    setIsClientPickerOpen(false);
                                    setClientSearch("");
                                  }}
                                  className={cn(
                                    "w-full text-left p-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors",
                                    isSelected
                                      ? "bg-slate-900 text-white font-semibold"
                                      : "hover:bg-slate-100 text-slate-700"
                                  )}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate">{item.displayName}</span>
                                      {item.displayCompany && item.displayCompany !== item.displayName && (
                                        <span className={cn(
                                          "text-[10px] px-1.5 py-0.2 rounded shrink-0",
                                          isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600 border border-slate-200"
                                        )}>
                                          {item.displayCompany}
                                        </span>
                                      )}
                                    </div>
                                    {item.displayPhone && (
                                      <p className={cn("text-[11px] font-mono", isSelected ? "text-slate-300" : "text-slate-500")}>
                                        {item.displayPhone}
                                      </p>
                                    )}
                                  </div>
                                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </ScrollArea>

                      {formData.clientType === "customer" && (
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                          <span className="text-[11px] text-slate-500 font-mono">
                            {activeClientList.length} total
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setIsClientPickerOpen(false);
                              setIsQuickAddCustomerOpen(true);
                            }}
                            className="h-7 text-xs font-semibold text-primary px-2 hover:bg-slate-100"
                          >
                            <UserPlus className="h-3 w-3 mr-1" /> Quick Add Customer
                          </Button>
                        </div>
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Target Deadline *</Label>
                <Input
                  type="date"
                  value={formData.deadline}
                  onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                  className="h-10 rounded-xl border-slate-300 bg-white font-mono text-sm shadow-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-slate-500" />
                  Responsible Team Owner *
                  <span className="text-[11px] font-normal text-slate-500">
                    (Multiple Assign)
                  </span>
                </Label>
                <span className="text-[11px] font-mono font-medium text-slate-500">
                  {formData.team.length} selected
                </span>
              </div>

              <TeamAssigneeSelect
                businessId={businessId}
                initialMembers={businessUsers}
                selectedIds={formData.team}
                onChange={(ids) => setFormData((prev) => ({ ...prev, team: ids }))}
                placeholder="Select Team Owners / Assignees..."
                mode="multiple"
              />
            </div>
          </div>

          <DialogFooter className="p-5 bg-slate-50 border-t border-slate-200 flex flex-row gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="flex-1 h-10 rounded-xl text-xs font-semibold"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="flex-1 h-10 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl"
              onClick={handleSubmit}
              disabled={!isFormValid}
            >
              Create Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Add Customer Modal */}
      <Dialog open={isQuickAddCustomerOpen} onOpenChange={setIsQuickAddCustomerOpen}>
        <DialogContent className="sm:max-w-[440px] rounded-2xl bg-white border border-slate-200 p-0 overflow-hidden w-[95vw] sm:w-full z-50">
          <DialogHeader className="p-5 bg-slate-900 text-white text-left">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/15 shrink-0">
                <UserPlus className="h-5 w-5 text-white" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Add New Customer
                </DialogTitle>
                <DialogDescription className="text-slate-300 text-xs mt-0.5">
                  Instantly register and select this customer for the project.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleQuickAddCustomer} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Customer Name *</Label>
              <Input
                placeholder="e.g. Ramesh Sharma"
                value={quickCustData.name}
                onChange={(e) => setQuickCustData({ ...quickCustData, name: e.target.value })}
                className="h-10 rounded-xl border-slate-300 text-xs"
                required
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Mobile Phone * (10 digits)</Label>
              <Input
                placeholder="e.g. 9876543210"
                value={quickCustData.phone}
                onChange={(e) => setQuickCustData({ ...quickCustData, phone: e.target.value })}
                className="h-10 rounded-xl border-slate-300 font-mono text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Business / Company Name (Optional)</Label>
              <Input
                placeholder="e.g. Sharma Enterprises"
                value={quickCustData.businessName}
                onChange={(e) => setQuickCustData({ ...quickCustData, businessName: e.target.value })}
                className="h-10 rounded-xl border-slate-300 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Email Address (Optional)</Label>
              <Input
                type="email"
                placeholder="e.g. ramesh@example.com"
                value={quickCustData.email}
                onChange={(e) => setQuickCustData({ ...quickCustData, email: e.target.value })}
                className="h-10 rounded-xl border-slate-300 text-xs"
              />
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100 flex flex-row gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1 h-9 rounded-xl text-xs"
                onClick={() => setIsQuickAddCustomerOpen(false)}
                disabled={isSavingQuickCust}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSavingQuickCust || !quickCustData.name.trim() || !quickCustData.phone.trim()}
                className="flex-1 h-9 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold gap-1.5"
              >
                {isSavingQuickCust ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" /> Save & Select
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
