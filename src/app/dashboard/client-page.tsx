"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { getCurrencySymbol } from "@/lib/utils";
import {
  useFirestore,
  useDoc,
  useMemoFirebase,
  useCollection,
  useUser,
  updateDocumentNonBlocking,
} from "@/firebase";
import { collection, doc, query, where, orderBy, limit } from "firebase/firestore";
import { getMorningBrief, MorningBriefOutput } from "@/ai/flows/morning-brief-flow";
import { AllInOneReportDashboard } from "@/components/dashboard/AllInOneReportDashboard";
import { StaffSelfServiceDashboard } from "@/components/dashboard/StaffSelfServiceDashboard";
import {
  computeDailyTeamStats,
  isPendingStaffMember,
  isPulseWidgetEnabled,
  toggleDashboardPulseLayout,
} from "@/lib/staff-payroll";
import { useRoleAccess } from "@/hooks/use-role-access";
import {
  resolveDashboardTier,
  resolveDashboardVisibleSections,
  type DashboardTier,
} from "@/lib/dashboard-rbac";
import { toast } from "@/hooks/use-toast";

export default function AICommandDashboard() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  const userProfileRef = useMemoFirebase(
    () => (user?.uid ? doc(firestore, "users", user.uid) : null),
    [firestore, user?.uid]
  );
  const { data: userProfile, isLoading: isProfileLoading } = useDoc<any>(userProfileRef);

  const businessId = useMemo(() => userProfile?.businessId, [userProfile?.businessId]);
  const isProfileValid = useMemo(
    () => Boolean(userProfile && businessId && !user?.isAnonymous),
    [userProfile, businessId, user?.isAnonymous]
  );

  const businessRef = useMemoFirebase(
    () => (isProfileValid ? doc(firestore, "businesses", businessId) : null),
    [firestore, businessId, isProfileValid]
  );
  const { data: business, isLoading: isBusinessLoading } = useDoc<any>(businessRef);

  // Role Access & Tier Resolution
  const roleAccess = useRoleAccess();
  const activeRole = roleAccess.activeRole;
  const isAdmin = roleAccess.isAdmin;

  const dashboardTier: DashboardTier = useMemo(() => {
    return resolveDashboardTier({
      activeRole,
      isAdmin,
      isPlatformOwner: roleAccess.isPlatformOwner,
      isBusinessOwner: roleAccess.isBusinessOwner,
      getAccessLevel: roleAccess.getAccessLevel,
      canAccess: roleAccess.canAccess,
      deepRules: roleAccess.deepRules,
    });
  }, [
    activeRole,
    isAdmin,
    roleAccess.isPlatformOwner,
    roleAccess.isBusinessOwner,
    roleAccess.getAccessLevel,
    roleAccess.canAccess,
    roleAccess.deepRules,
  ]);

  const visibleSections = useMemo(() => {
    return resolveDashboardVisibleSections(dashboardTier, {
      activeRole,
      isAdmin,
      isPlatformOwner: roleAccess.isPlatformOwner,
      isBusinessOwner: roleAccess.isBusinessOwner,
      getAccessLevel: roleAccess.getAccessLevel,
      canAccess: roleAccess.canAccess,
      deepRules: roleAccess.deepRules,
    });
  }, [
    dashboardTier,
    activeRole,
    isAdmin,
    roleAccess.isPlatformOwner,
    roleAccess.isBusinessOwner,
    roleAccess.getAccessLevel,
    roleAccess.canAccess,
    roleAccess.deepRules,
  ]);

  const isExecutiveOrOps = dashboardTier !== "self_service";

  const activeAddonIds: string[] = useMemo(() => business?.activeAddonIds || [], [business]);
  const isPro = (business?.status || "").toLowerCase() === "pro";
  const hasSolar = isPro || activeAddonIds.includes("suite_solar");
  const hasProperty =
    isPro ||
    activeAddonIds.includes("suite_property") ||
    activeAddonIds.includes("feat_realestate_catalog");

  // CORE & OPERATIONS REPORT COLLECTIONS (Queried only for Tier A / Tier B users)
  const customersQuery = useMemoFirebase(
    () =>
      isProfileValid && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "customers"), limit(100))
        : null,
    [firestore, businessId, isProfileValid, isExecutiveOrOps]
  );
  const { data: customersDataRaw } = useCollection<any>(customersQuery);
  const customersData = useMemo(() => customersDataRaw || [], [customersDataRaw]);

  const vendorsQuery = useMemoFirebase(
    () =>
      isProfileValid && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "vendors"), limit(100))
        : null,
    [firestore, businessId, isProfileValid, isExecutiveOrOps]
  );
  const { data: vendorsDataRaw } = useCollection<any>(vendorsQuery);
  const vendorsData = useMemo(() => vendorsDataRaw || [], [vendorsDataRaw]);

  const cashbookQuery = useMemoFirebase(() => {
    if (!isProfileValid || !isExecutiveOrOps) return null;
    return query(
      collection(firestore, "businesses", businessId, "cashbook"),
      orderBy("date", "desc"),
      limit(150)
    );
  }, [firestore, businessId, isProfileValid, isExecutiveOrOps]);
  const { data: cashbookDataRaw } = useCollection<any>(cashbookQuery);
  const cashbookData = useMemo(() => cashbookDataRaw || [], [cashbookDataRaw]);

  const productsQuery = useMemoFirebase(
    () =>
      isProfileValid && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "products"), limit(150))
        : null,
    [firestore, businessId, isProfileValid, isExecutiveOrOps]
  );
  const { data: productsDataRaw } = useCollection<any>(productsQuery);
  const productsData = useMemo(() => productsDataRaw || [], [productsDataRaw]);

  const leadsQuery = useMemoFirebase(
    () =>
      isProfileValid && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "leads"), limit(100))
        : null,
    [firestore, businessId, isProfileValid, isExecutiveOrOps]
  );
  const { data: leadsDataRaw } = useCollection<any>(leadsQuery);
  const leadsData = useMemo(() => leadsDataRaw || [], [leadsDataRaw]);

  const quotationsQuery = useMemoFirebase(
    () =>
      isProfileValid && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "quotations"), limit(50))
        : null,
    [firestore, businessId, isProfileValid, isExecutiveOrOps]
  );
  const { data: quotationsDataRaw } = useCollection<any>(quotationsQuery);
  const quotationsData = useMemo(() => quotationsDataRaw || [], [quotationsDataRaw]);

  const ordersQuery = useMemoFirebase(() => {
    if (!isProfileValid || !isExecutiveOrOps) return null;
    return query(collection(firestore, "businesses", businessId, "orders"), limit(100));
  }, [firestore, businessId, isProfileValid, isExecutiveOrOps]);
  const { data: ordersDataRaw } = useCollection<any>(ordersQuery);
  const ordersData = useMemo(() => ordersDataRaw || [], [ordersDataRaw]);

  // Tasks Query (Queried for all tiers; bounded with limit 50)
  const tasksQuery = useMemoFirebase(
    () =>
      isProfileValid
        ? query(
            collection(firestore, "businesses", businessId, "tasks"),
            where("status", "!=", "completed"),
            limit(50)
          )
        : null,
    [firestore, businessId, isProfileValid]
  );
  const { data: tasksDataRaw } = useCollection<any>(tasksQuery);
  const tasksData = useMemo(() => tasksDataRaw || [], [tasksDataRaw]);

  const complaintsQuery = useMemoFirebase(
    () =>
      isProfileValid && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "complaints"), limit(50))
        : null,
    [firestore, businessId, isProfileValid, isExecutiveOrOps]
  );
  const { data: complaintsDataRaw } = useCollection<any>(complaintsQuery);
  const complaintsData = useMemo(() => complaintsDataRaw || [], [complaintsDataRaw]);

  const membershipsQuery = useMemoFirebase(
    () =>
      isProfileValid && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "memberships"), limit(50))
        : null,
    [firestore, businessId, isProfileValid, isExecutiveOrOps]
  );
  const { data: membershipsDataRaw } = useCollection<any>(membershipsQuery);
  const membershipsData = useMemo(() => membershipsDataRaw || [], [membershipsDataRaw]);

  // CONDITIONAL VERTICAL REPORT COLLECTIONS (SOLAR & PROPERTY - bounded with limit 50)
  const solarInquiriesQuery = useMemoFirebase(
    () =>
      isProfileValid && hasSolar && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "solarInquiries"), limit(50))
        : null,
    [firestore, businessId, isProfileValid, hasSolar, isExecutiveOrOps]
  );
  const { data: solarInquiriesRaw } = useCollection<any>(solarInquiriesQuery);

  const solarInstallationsQuery = useMemoFirebase(
    () =>
      isProfileValid && hasSolar && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "solarInstallations"), limit(50))
        : null,
    [firestore, businessId, isProfileValid, hasSolar, isExecutiveOrOps]
  );
  const { data: solarInstallationsRaw } = useCollection<any>(solarInstallationsQuery);

  const propertiesQuery = useMemoFirebase(
    () =>
      isProfileValid && hasProperty && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "properties"), limit(50))
        : null,
    [firestore, businessId, isProfileValid, hasProperty, isExecutiveOrOps]
  );
  const { data: propertiesRaw } = useCollection<any>(propertiesQuery);

  const realEstateLeadsQuery = useMemoFirebase(
    () =>
      isProfileValid && hasProperty && isExecutiveOrOps
        ? query(collection(firestore, "businesses", businessId, "realEstateLeads"), limit(50))
        : null,
    [firestore, businessId, isProfileValid, hasProperty, isExecutiveOrOps]
  );
  const { data: realEstateLeadsRaw } = useCollection<any>(realEstateLeadsQuery);

  // TIER C (SELF-SERVICE) SPECIFIC COLLECTIONS
  // 1. My Attendance Records (where staffId === user.uid)
  const myAttendanceQuery = useMemoFirebase(() => {
    if (!isProfileValid || isExecutiveOrOps || !user?.uid) return null;
    return query(
      collection(firestore, "businesses", businessId, "attendance"),
      where("staffId", "==", user.uid),
      limit(35)
    );
  }, [firestore, businessId, isProfileValid, isExecutiveOrOps, user?.uid]);
  const { data: myAttendanceRaw } = useCollection<any>(myAttendanceQuery);
  const myAttendanceData = useMemo(() => {
    const list = myAttendanceRaw || [];
    return [...list].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }, [myAttendanceRaw]);

  // 2. My Payment & Advance Requests (where requesterId === user.uid)
  const myPaymentRequestsQuery = useMemoFirebase(() => {
    if (!isProfileValid || isExecutiveOrOps || !user?.uid) return null;
    return query(
      collection(firestore, "businesses", businessId, "paymentRequests"),
      where("requesterId", "==", user.uid),
      limit(25)
    );
  }, [firestore, businessId, isProfileValid, isExecutiveOrOps, user?.uid]);
  const { data: myPaymentRequestsRaw } = useCollection<any>(myPaymentRequestsQuery);
  const myPaymentRequestsData = useMemo(() => {
    const list = myPaymentRequestsRaw || [];
    return [...list].sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() || (a.createdAt ? new Date(a.createdAt).getTime() : 0);
      const bTime = b.createdAt?.toMillis?.() || (b.createdAt ? new Date(b.createdAt).getTime() : 0);
      return bTime - aTime;
    });
  }, [myPaymentRequestsRaw]);

  // 3. My Filtered Assigned Tasks
  const myAssignedTasks = useMemo(() => {
    if (!user?.uid) return [];
    const uid = user.uid;
    const nameLower = (userProfile?.name || "").trim().toLowerCase();
    return tasksData.filter((t: any) => {
      const assignedTo = t.assignedTo || t.assignedId || "";
      const assignedName = (t.assignedName || "").trim().toLowerCase();
      return assignedTo === uid || (nameLower && assignedName === nameLower);
    });
  }, [tasksData, user?.uid, userProfile?.name]);

  // PINNED DAILY TEAM PULSE WIDGET DATA (Executive/Operational only)
  const showDailyPulse = useMemo(
    () => isExecutiveOrOps && isPulseWidgetEnabled(userProfile?.dashboardLayout),
    [isExecutiveOrOps, userProfile?.dashboardLayout]
  );
  const todayYmd = useMemo(() => format(new Date(), "yyyy-MM-dd"), []);

  const teamQuery = useMemoFirebase(
    () =>
      isProfileValid && showDailyPulse
        ? query(collection(firestore, "users"), where("businessId", "==", businessId))
        : null,
    [firestore, businessId, isProfileValid, showDailyPulse]
  );
  const { data: teamMembersRaw } = useCollection<any>(teamQuery);

  const todayAttendanceQuery = useMemoFirebase(
    () =>
      isProfileValid && showDailyPulse
        ? query(
            collection(firestore, "businesses", businessId, "attendance"),
            where("date", "==", todayYmd)
          )
        : null,
    [firestore, businessId, isProfileValid, showDailyPulse, todayYmd]
  );
  const { data: todayAttendanceRaw } = useCollection<any>(todayAttendanceQuery);

  const todayStaffPaymentsQuery = useMemoFirebase(
    () =>
      isProfileValid && showDailyPulse
        ? query(
            collection(firestore, "businesses", businessId, "staffPayments"),
            where("date", "==", todayYmd)
          )
        : null,
    [firestore, businessId, isProfileValid, showDailyPulse, todayYmd]
  );
  const { data: todayStaffPaymentsRaw } = useCollection<any>(todayStaffPaymentsQuery);

  const dailyPulseSummary = useMemo(() => {
    if (!showDailyPulse) return null;
    const activeStaff = (teamMembersRaw || []).filter((s: any) => !isPendingStaffMember(s));
    return computeDailyTeamStats({
      staffList: activeStaff,
      attendanceData: todayAttendanceRaw || [],
      staffPayments: todayStaffPaymentsRaw || [],
      selectedDate: todayYmd,
    });
  }, [showDailyPulse, teamMembersRaw, todayAttendanceRaw, todayStaffPaymentsRaw, todayYmd]);

  const handleToggleDailyPulse = useCallback(() => {
    if (!userProfileRef) return;
    const nextEnabled = !showDailyPulse;
    const nextLayout = toggleDashboardPulseLayout(userProfile?.dashboardLayout, nextEnabled);
    updateDocumentNonBlocking(userProfileRef, { dashboardLayout: nextLayout });
    toast({
      title: nextEnabled ? "Daily Pulse Pinned" : "Daily Pulse Unpinned",
      description: nextEnabled
        ? "Team Daily Pulse is now visible on your dashboard."
        : "You can re-pin Daily Pulse anytime from Staff & Payroll.",
    });
  }, [userProfileRef, showDailyPulse, userProfile?.dashboardLayout]);

  const currencySymbol = getCurrencySymbol(business?.currency);

  const totalUdhaar = useMemo(
    () =>
      customersData.reduce(
        (sum: number, c: any) => sum + (Number.parseFloat(String(c?.creditBalance ?? 0)) || 0),
        0
      ),
    [customersData]
  );

  // --- MORNING BRIEF LOGIC (Tier A only, Cached per day + On-Demand only to protect Gemini credits)
  const [brief, setBrief] = useState<MorningBriefOutput | null>(null);
  const [isBriefLoading, setIsBriefLoading] = useState(false);
  const [isBriefDismissed, setIsBriefDismissed] = useState(false);

  // Check today's cached brief from localStorage on load (0 API calls on reloads/revisits!)
  useEffect(() => {
    if (!isProfileValid || !businessId || !visibleSections.canViewExecutiveBrief) return;
    try {
      const cacheKey = `biztrix_brief_${businessId}_${todayYmd}`;
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && (parsed.summary || parsed.greeting)) {
          setBrief(parsed);
        }
      }
    } catch {
      // Ignore localStorage read errors
    }
  }, [isProfileValid, businessId, todayYmd, visibleSections.canViewExecutiveBrief]);

  const fetchBrief = useCallback(async () => {
    if (!isProfileValid || !business || !visibleSections.canViewExecutiveBrief) return;
    setIsBriefLoading(true);
    try {
      const result = await getMorningBrief({
        businessName: business.name,
        userName: userProfile?.name,
        activeAddonIds,
        context: {
          tasks: tasksData
            .filter((t: any) => t.priority === "high" || t.priority === "urgent")
            .map((t: any) => ({ title: t.title, assignedName: t.assignedName })),
          lowStockItems: productsData
            .filter((p: any) => !p.isArchived && p.stock <= p.minThreshold)
            .map((p: any) => ({ name: p.name, stock: p.stock, unit: p.unit })),
          hotLeads: leadsData
            .filter((l: any) => (l.intentScore || 0) >= 80)
            .map((l: any) => ({ name: l.name, intentScore: l.intentScore })),
          pendingPayments: totalUdhaar,
          ongoingProjects: [],
        },
      });
      setBrief(result);
      if (typeof window !== "undefined" && businessId) {
        try {
          localStorage.setItem(`biztrix_brief_${businessId}_${todayYmd}`, JSON.stringify(result));
        } catch {
          // Ignore localStorage write errors
        }
      }
      toast({
        title: "AI Brief Ready",
        description: "Fresh daily strategic summary compiled successfully.",
      });
    } catch (e) {
      console.error("Briefing Error:", e);
      toast({
        title: "Briefing Notice",
        description: "Could not generate AI morning brief. Please try again later.",
      });
    } finally {
      setIsBriefLoading(false);
    }
  }, [
    isProfileValid,
    business,
    businessId,
    todayYmd,
    userProfile?.name,
    activeAddonIds,
    tasksData,
    productsData,
    leadsData,
    totalUdhaar,
    visibleSections.canViewExecutiveBrief,
  ]);

  if (isUserLoading || isProfileLoading || isBusinessLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-500">
        <Loader2 className="h-8 w-8 animate-spin text-primary mb-3" />
        <p className="text-xs font-semibold text-slate-600">Loading your personalized dashboard...</p>
      </div>
    );
  }

  // --- TIER C: STAFF / MEMBER SELF-SERVICE WORKSPACE ---
  if (dashboardTier === "self_service") {
    const todayRecord = myAttendanceData.find((a: any) => a.date === todayYmd) || null;
    return (
      <StaffSelfServiceDashboard
        userName={userProfile?.name || user?.displayName || "Team Member"}
        userRole={activeRole}
        businessName={business?.name || "Biztrix Store"}
        currencySymbol={currencySymbol}
        attendanceToday={todayRecord}
        monthlyAttendance={myAttendanceData}
        myPaymentRequests={myPaymentRequestsData}
        myTasks={myAssignedTasks}
      />
    );
  }

  // --- TIER A & TIER B: EXECUTIVE & OPERATIONAL ALL-IN-ONE DASHBOARD ---
  return (
    <AllInOneReportDashboard
      businessName={business?.name || "Biztrix Workspace"}
      userName={userProfile?.name || ""}
      currencySymbol={currencySymbol}
      businessStatus={business?.status}
      activeAddonIds={activeAddonIds}
      cashbook={cashbookData}
      orders={ordersData}
      products={productsData}
      customers={customersData}
      vendors={vendorsData}
      leads={leadsData}
      quotations={quotationsData}
      tasks={tasksData}
      complaints={complaintsData}
      memberships={membershipsData}
      solarInquiries={solarInquiriesRaw || []}
      solarInstallations={solarInstallationsRaw || []}
      properties={propertiesRaw || []}
      realEstateLeads={realEstateLeadsRaw || []}
      brief={brief}
      isBriefLoading={isBriefLoading}
      isBriefDismissed={isBriefDismissed}
      onRefreshBrief={fetchBrief}
      onDismissBrief={setIsBriefDismissed}
      dailyPulse={dailyPulseSummary}
      onUnpinDailyPulse={handleToggleDailyPulse}
      visibleSections={visibleSections}
    />
  );
}
