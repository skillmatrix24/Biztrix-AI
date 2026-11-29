"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Search,
  Check,
  X,
  ChevronDown,
  ExternalLink,
  Mail,
  Phone,
  Shield,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  useFirestore,
  useUser,
  useDoc,
  useCollection,
  useMemoFirebase,
  addDocumentNonBlocking,
  setDocumentNonBlocking,
} from "@/firebase";
import { collection, doc, query, where, serverTimestamp } from "firebase/firestore";
import { getDynamicRoleOptions } from "@/lib/staff-payroll";

export interface TeamMemberItem {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role?: string;
  status?: string;
  isInvite?: boolean;
}

interface TeamAssigneeSelectProps {
  businessId?: string;
  selectedIds: string[];
  onChange: (selectedIds: string[]) => void;
  placeholder?: string;
  mode?: "multiple" | "single";
  initialMembers?: any[];
  onMembersResolved?: (members: TeamMemberItem[]) => void;
  className?: string;
  triggerClassName?: string;
  showBadgesBelow?: boolean;
  disabled?: boolean;
}

const DEFAULT_ROLES = [
  "Staff",
  "Admin",
  "Manager",
  "Project Lead",
  "Lead Engineer",
  "Designer",
  "Technician",
  "Sales Representative",
  "Accountant",
];

export function TeamAssigneeSelect({
  businessId: propBusinessId,
  selectedIds = [],
  onChange,
  placeholder = "Select Team Owners / Assignees...",
  mode = "multiple",
  initialMembers,
  onMembersResolved,
  className,
  triggerClassName,
  showBadgesBelow = true,
  disabled = false,
}: TeamAssigneeSelectProps) {
  const firestore = useFirestore();
  const { user } = useUser();

  // Internal states
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  // Quick Add Member form state
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState("Staff");
  const [isSubmittingMember, setIsSubmittingMember] = useState(false);

  // Business and profile resolution if businessId was not directly passed
  const userProfileRef = useMemoFirebase(
    () => (user?.uid ? doc(firestore, "users", user.uid) : null),
    [firestore, user?.uid]
  );
  const { data: userProfile } = useDoc<any>(userProfileRef);
  const resolvedBusinessId = propBusinessId || userProfile?.businessId;

  const businessRef = useMemoFirebase(
    () => (resolvedBusinessId ? doc(firestore, "businesses", resolvedBusinessId) : null),
    [firestore, resolvedBusinessId]
  );
  const { data: business } = useDoc<any>(businessRef);

  // 1. Query verified users in this business
  const usersQuery = useMemoFirebase(() => {
    if (!resolvedBusinessId) return null;
    return query(collection(firestore, "users"), where("businessId", "==", resolvedBusinessId));
  }, [firestore, resolvedBusinessId]);
  const { data: usersRaw = [], isLoading: isUsersLoading } = useCollection<any>(usersQuery);

  // 2. Query pending invites for this business
  const invitesQuery = useMemoFirebase(() => {
    if (!resolvedBusinessId) return null;
    return collection(firestore, "businesses", resolvedBusinessId, "invites");
  }, [firestore, resolvedBusinessId]);
  const { data: invitesRaw = [] } = useCollection<any>(invitesQuery);

  // Dynamic roles calculation
  const dynamicRoles = useMemo(() => {
    const custom = getDynamicRoleOptions(business?.staffRoles);
    const combined = Array.from(new Set([...DEFAULT_ROLES, ...custom]));
    return combined;
  }, [business?.staffRoles]);

  // Aggregate and deduplicate all directory members
  const allMembers = useMemo<TeamMemberItem[]>(() => {
    const memberMap = new Map<string, TeamMemberItem>();

    // Step A: Add initial members prop if provided
    if (initialMembers && Array.isArray(initialMembers)) {
      for (const m of initialMembers) {
        if (!m?.id) continue;
        memberMap.set(m.id, {
          id: m.id,
          name: m.name || m.displayName || m.email || "Team Member",
          email: m.email || "",
          phone: m.phone || "",
          role: m.role || "Staff",
          status: m.status || "active",
        });
      }
    }

    // Step B: Add users from Firestore
    for (const u of usersRaw || []) {
      if (!u?.id) continue;
      const cleanEmail = (u?.email || "").trim().toLowerCase();
      memberMap.set(u.id, {
        id: u.id,
        name: u.name || u.displayName || cleanEmail || "Team Member",
        email: cleanEmail,
        phone: u.phone || "",
        role: u.role || "Staff",
        status: u.status || "active",
        isInvite: false,
      });
    }

    // Step C: Include workspace owner if not yet present
    if (business?.ownerId && !memberMap.has(business.ownerId)) {
      memberMap.set(business.ownerId, {
        id: business.ownerId,
        name: business.ownerName || "Workspace Owner",
        email: (business.ownerEmail || "").toLowerCase(),
        phone: business.ownerPhone || "",
        role: "Owner",
        status: "active",
        isInvite: false,
      });
    }

    // Step D: Include current logged in user if part of business
    if (user?.uid && userProfile && !memberMap.has(user.uid)) {
      memberMap.set(user.uid, {
        id: user.uid,
        name: userProfile.name || user.displayName || userProfile.email || "You",
        email: (userProfile.email || user.email || "").toLowerCase(),
        phone: userProfile.phone || "",
        role: userProfile.role || "Admin",
        status: "active",
        isInvite: false,
      });
    }

    // Step E: Include pending invites if email is not already mapped
    const existingEmails = new Set(
      Array.from(memberMap.values())
        .map((m) => m.email?.toLowerCase())
        .filter(Boolean)
    );

    for (const inv of invitesRaw || []) {
      const invEmail = (inv.email || inv.id || "").trim().toLowerCase();
      if (!invEmail || existingEmails.has(invEmail)) continue;

      const inviteId = inv.id || `invite_${invEmail}`;
      memberMap.set(inviteId, {
        id: inviteId,
        name: inv.name || invEmail,
        email: invEmail,
        phone: inv.phone || "",
        role: inv.role || "Staff",
        status: "pending",
        isInvite: true,
      });
      existingEmails.add(invEmail);
    }

    const list = Array.from(memberMap.values());
    list.sort((a, b) => {
      // Prioritize owner and admins
      const isOwnerA = a.role?.toLowerCase() === "owner" ? -1 : 0;
      const isOwnerB = b.role?.toLowerCase() === "owner" ? -1 : 0;
      if (isOwnerA !== isOwnerB) return isOwnerA - isOwnerB;
      return a.name.localeCompare(b.name);
    });

    if (onMembersResolved) {
      onMembersResolved(list);
    }

    return list;
  }, [initialMembers, usersRaw, business, user, userProfile, invitesRaw, onMembersResolved]);

  // Filtered members based on real-time search
  const filteredMembers = useMemo(() => {
    if (!searchTerm.trim()) return allMembers;
    const term = searchTerm.toLowerCase().trim();
    return allMembers.filter(
      (m) =>
        m.name?.toLowerCase().includes(term) ||
        m.role?.toLowerCase().includes(term) ||
        m.email?.toLowerCase().includes(term) ||
        m.phone?.includes(term)
    );
  }, [allMembers, searchTerm]);

  // Selected member objects
  const selectedMembers = useMemo(() => {
    return allMembers.filter((m) => selectedIds.includes(m.id));
  }, [allMembers, selectedIds]);

  // Toggle selection
  const handleToggle = (id: string) => {
    if (mode === "single") {
      onChange([id]);
      setIsPopoverOpen(false);
      return;
    }

    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const handleSelectAll = () => {
    onChange(allMembers.map((m) => m.id));
  };

  const handleClearAll = () => {
    onChange([]);
  };

  const handleRemove = (id: string) => {
    onChange(selectedIds.filter((item) => item !== id));
  };

  // Submit Quick Add Member modal
  const handleAddMemberSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const cleanName = newName.trim();
    const cleanEmail = newEmail.trim().toLowerCase();
    const cleanPhone = newPhone.trim();
    const cleanRole = newRole.trim() || "Staff";

    if (!cleanName) {
      toast({
        variant: "destructive",
        title: "Name Required",
        description: "Please enter the member's full name.",
      });
      return;
    }

    if (!cleanEmail || !cleanEmail.includes("@")) {
      toast({
        variant: "destructive",
        title: "Valid Email Required",
        description: "Please enter a valid email address.",
      });
      return;
    }

    if (!resolvedBusinessId) {
      toast({
        variant: "destructive",
        title: "Missing Business ID",
        description: "Unable to associate member with current business.",
      });
      return;
    }

    setIsSubmittingMember(true);
    try {
      const nowIso = new Date().toISOString();

      // 1. Create member in users collection
      const userDocData = {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        role: cleanRole,
        businessId: resolvedBusinessId,
        businessName: business?.name || "Business",
        status: "active",
        createdAt: nowIso,
        invitedAt: nowIso,
        invitedBy: user?.uid || "",
      };

      const userDocRef = await addDocumentNonBlocking(
        collection(firestore, "users"),
        userDocData
      );

      // 2. Also record an invite document for parity with Team Directory
      const invitePayload = {
        businessId: resolvedBusinessId,
        businessName: business?.name || "Workspace",
        email: cleanEmail,
        name: cleanName,
        role: cleanRole,
        phone: cleanPhone,
        invitedBy: user?.uid || "",
        status: "pending",
        updatedAt: serverTimestamp(),
      };
      setDocumentNonBlocking(
        doc(firestore, "businesses", resolvedBusinessId, "invites", cleanEmail),
        invitePayload,
        { merge: true }
      );

      // 3. Auto-select the newly added member in the form
      const newMemberId = userDocRef?.id || cleanEmail;
      if (mode === "single") {
        onChange([newMemberId]);
      } else {
        onChange([...selectedIds, newMemberId]);
      }

      toast({
        title: "Team Member Added & Assigned",
        description: `${cleanName} (${cleanRole}) is now assigned to this record.`,
      });

      // Reset form and close dialog
      setNewName("");
      setNewEmail("");
      setNewPhone("");
      setNewRole("Staff");
      setIsAddModalOpen(false);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Failed to Add Member",
        description: err?.message || "An unexpected error occurred.",
      });
    } finally {
      setIsSubmittingMember(false);
    }
  };

  // Helper initials
  const getInitials = (name?: string) => {
    if (!name) return "U";
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <div className={cn("space-y-2 text-left", className)}>
      <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className={cn(
              "h-10 w-full rounded-xl border-slate-300 bg-white text-xs font-medium shadow-xs justify-between hover:bg-slate-50 transition-colors",
              triggerClassName
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <Users className="h-4 w-4 text-slate-400 shrink-0" />
              {selectedIds.length === 0 ? (
                <span className="text-slate-400">{placeholder}</span>
              ) : selectedIds.length === 1 ? (
                <span className="text-slate-800 font-semibold truncate flex items-center gap-1.5">
                  <span className="h-4 w-4 rounded-full bg-slate-900 text-white font-mono text-[9px] flex items-center justify-center font-bold shrink-0">
                    {getInitials(selectedMembers[0]?.name)}
                  </span>
                  {selectedMembers[0]?.name || "1 Member Selected"}
                  {selectedMembers[0]?.role && (
                    <span className="text-[10px] font-normal text-slate-500">
                      ({selectedMembers[0].role})
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-slate-800 font-semibold flex items-center gap-1.5">
                  <span className="h-4 w-4 rounded-full bg-slate-900 text-white font-mono text-[9px] flex items-center justify-center font-bold shrink-0">
                    {selectedIds.length}
                  </span>
                  {selectedIds.length} Team Members Assigned
                </span>
              )}
            </span>
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0 ml-2" />
          </Button>
        </PopoverTrigger>

        <PopoverContent
          className="w-[320px] sm:w-[380px] p-0 rounded-2xl border-slate-200 shadow-2xl overflow-hidden text-left bg-white flex flex-col z-[80]"
          align="start"
        >
          {/* Header with Title and Search */}
          <div className="shrink-0 p-3 bg-slate-50 border-b border-slate-200 space-y-2 text-left">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-primary" />
                  Team Directory Members
                </p>
                <p className="text-[10px] text-slate-500">
                  {allMembers.length} members available in workspace
                </p>
              </div>

              {mode === "multiple" && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[10px] px-2 text-slate-600 hover:text-slate-900 font-semibold"
                    onClick={handleSelectAll}
                  >
                    All
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[10px] px-2 text-rose-600 hover:text-rose-700 font-semibold"
                    onClick={handleClearAll}
                  >
                    Clear
                  </Button>
                </div>
              )}
            </div>

            {/* Live Search Input */}
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name, role, email..."
                className="h-8 pl-8 pr-7 text-xs rounded-lg border-slate-200 bg-white"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Members List */}
          <div
            className="max-h-64 overflow-y-auto overscroll-contain p-2 space-y-1 touch-pan-y divide-y-0 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-slate-300 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-slate-400"
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            style={{ WebkitOverflowScrolling: "touch" }}
          >
            {isUsersLoading && allMembers.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
                <span>Loading directory members...</span>
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="p-4 text-center space-y-2">
                <p className="text-xs text-slate-500">No matching members found.</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs rounded-lg border-dashed"
                  onClick={() => {
                    setIsPopoverOpen(false);
                    setIsAddModalOpen(true);
                    setNewName(searchTerm);
                  }}
                >
                  <UserPlus className="h-3 w-3 mr-1 text-primary" />
                  Add &quot;{searchTerm}&quot; as New Member
                </Button>
              </div>
            ) : (
              filteredMembers.map((member) => {
                const isSelected = selectedIds.includes(member.id);
                return (
                  <div
                    key={member.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggle(member.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleToggle(member.id);
                      }
                    }}
                    className={cn(
                      "flex items-center gap-2.5 p-2 rounded-xl text-left cursor-pointer transition-colors group",
                      isSelected
                        ? "bg-slate-100 text-slate-900 font-semibold"
                        : "hover:bg-slate-50 text-slate-700"
                    )}
                  >
                    {mode === "multiple" ? (
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => handleToggle(member.id)}
                        className="rounded-md"
                      />
                    ) : (
                      <div
                        className={cn(
                          "h-4 w-4 rounded-full border flex items-center justify-center shrink-0",
                          isSelected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white"
                        )}
                      >
                        {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </div>
                    )}

                    {/* Avatar initial */}
                    <div className="h-6 w-6 rounded-full bg-slate-900 text-white font-mono font-bold text-[9px] flex items-center justify-center shrink-0">
                      {getInitials(member.name)}
                    </div>

                    {/* Name and Role details */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <p className="text-xs font-semibold truncate leading-tight">
                          {member.name}
                        </p>
                        {member.status === "pending" && (
                          <span className="text-[9px] font-mono px-1 py-0.2 bg-amber-50 text-amber-700 border border-amber-200 rounded shrink-0">
                            Invited
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-500 leading-tight">
                        <span className="capitalize font-medium text-slate-600">
                          {member.role || "Staff"}
                        </span>
                        {member.email && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="truncate max-w-[130px] font-mono">
                              {member.email}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {isSelected && mode === "multiple" && (
                      <Check className="h-3.5 w-3.5 text-slate-900 shrink-0" />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Popover Footer: Add Member & Link to Directory */}
          <div className="shrink-0 p-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="default"
              size="sm"
              className="h-8 text-xs font-semibold px-3 rounded-lg bg-slate-900 text-white hover:bg-slate-800 shadow-xs"
              onClick={() => {
                setIsPopoverOpen(false);
                setIsAddModalOpen(true);
              }}
            >
              <UserPlus className="h-3.5 w-3.5 mr-1.5" />
              Add Member
            </Button>

            <Link
              href="/team"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 py-1 px-2 rounded-lg hover:bg-slate-200/60 transition-colors"
              title="Open full Team Directory in a new tab without losing form progress"
            >
              <span>Team Directory</span>
              <ExternalLink className="h-3 w-3 text-slate-500" />
            </Link>
          </div>
        </PopoverContent>
      </Popover>

      {/* Selected Members Badges Row */}
      {showBadgesBelow && selectedMembers.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {selectedMembers.map((member) => (
            <Badge
              key={member.id}
              variant="outline"
              className="gap-1.5 pl-1.5 pr-2 py-1 text-[11px] font-semibold bg-slate-50 border-slate-200 text-slate-800 rounded-lg group"
            >
              <div className="h-4 w-4 rounded-full bg-slate-900 text-white font-bold text-[9px] flex items-center justify-center shrink-0">
                {getInitials(member.name)}
              </div>
              <span className="truncate max-w-[120px]">{member.name}</span>
              <span className="text-[10px] text-slate-400 font-normal">
                ({member.role || "Staff"})
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemove(member.id);
                }}
                className="text-slate-400 hover:text-rose-600 transition-colors ml-0.5 rounded-full p-0.5"
                title="Remove member"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      {/* Inline Quick Add Member Dialog: Non-destructive, doesn't close or reset parent form */}
      <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
        <DialogContent className="sm:max-w-[420px] rounded-2xl border-slate-200 p-0 overflow-hidden text-left shadow-2xl bg-white">
          <DialogHeader className="p-5 bg-slate-900 text-white text-left">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <UserPlus className="h-4 w-4 text-white" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Add Team Member
                </DialogTitle>
                <DialogDescription className="text-slate-300 text-xs mt-0.5">
                  Member will be added to Team Directory and automatically assigned here.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleAddMemberSubmit} className="p-5 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Full Name <span className="text-rose-500">*</span>
              </Label>
              <Input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Ramesh Patel"
                className="h-10 rounded-xl text-xs bg-slate-50 border-slate-200"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <Mail className="h-3 w-3 text-slate-400" />
                Email Address <span className="text-rose-500">*</span>
              </Label>
              <Input
                required
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="e.g. ramesh@company.com"
                className="h-10 rounded-xl text-xs bg-slate-50 border-slate-200"
              />
              <p className="text-[10px] text-slate-400">
                Used for account authentication and task notifications.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Phone className="h-3 w-3 text-slate-400" />
                  Mobile Number
                </Label>
                <Input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="h-10 rounded-xl text-xs bg-slate-50 border-slate-200 font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Shield className="h-3 w-3 text-slate-400" />
                  Role
                </Label>
                <Select value={newRole} onValueChange={setNewRole}>
                  <SelectTrigger className="h-10 rounded-xl text-xs bg-slate-50 border-slate-200 font-medium">
                    <SelectValue placeholder="Select Role" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {dynamicRoles.map((r) => (
                      <SelectItem key={r} value={r} className="text-xs">
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <Link
                href="/team"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
              >
                Full Directory Setup <ExternalLink className="h-3 w-3" />
              </Link>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAddModalOpen(false)}
                  className="h-9 text-xs rounded-xl"
                  disabled={isSubmittingMember}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmittingMember || !newName.trim() || !newEmail.trim()}
                  className="h-9 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800"
                >
                  {isSubmittingMember ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin mr-1.5" />
                      Adding...
                    </>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5 mr-1.5" />
                      Add &amp; Assign
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
