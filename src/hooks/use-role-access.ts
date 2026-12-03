"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useUser, useFirestore, useDoc, useMemoFirebase } from "@/firebase";
import { doc } from "firebase/firestore";
import {
  resolveAccessLevel,
  resolveDeepRules,
  isStaffAdminRole,
  normalizeRoleKey,
  type RbacAccessLevel,
  type RbacDeepRules
} from "@/lib/staff-payroll";

const SIMULATION_STORAGE_KEY = "biztrix_simulated_role";
const SIMULATION_EVENT = "biztrix_role_simulation_change";

export interface RoleAccessState {
  // Raw and effective roles
  actualRole: string;
  activeRole: string;
  isSimulating: boolean;
  simulatedRole: string | null;

  // Privilege flags
  isPlatformOwner: boolean;
  isBusinessOwner: boolean;
  isAdmin: boolean;

  // Actions
  startSimulation: (roleKey: string) => void;
  stopSimulation: () => void;

  // Granular Access Level helpers
  getAccessLevel: (moduleName: string) => RbacAccessLevel;
  canAccess: (moduleName: string) => boolean;
  canWrite: (moduleName: string) => boolean;
  canDelete: (moduleName: string) => boolean;

  // Deep operational controls
  deepRules: RbacDeepRules;
}

export function useRoleAccess(): RoleAccessState {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();

  const userProfileRef = useMemoFirebase(
    () =>
      !isUserLoading && user?.uid && !user.isAnonymous
        ? doc(firestore, "users", user.uid)
        : null,
    [firestore, user?.uid, isUserLoading, user?.isAnonymous]
  );
  const { data: userProfile } = useDoc<any>(userProfileRef);
  const businessId = userProfile?.businessId;

  const businessRef = useMemoFirebase(
    () => (businessId ? doc(firestore, "businesses", businessId) : null),
    [firestore, businessId]
  );
  const { data: business } = useDoc<any>(businessRef);

  // Simulation state from localStorage
  const [simulatedRole, setSimulatedRole] = useState<string | null>(null);

  useEffect(() => {
    const readStorage = () => {
      try {
        const val = localStorage.getItem(SIMULATION_STORAGE_KEY);
        setSimulatedRole(val && val.trim() ? val.trim() : null);
      } catch {}
    };

    readStorage();

    const handleEvent = () => readStorage();
    window.addEventListener(SIMULATION_EVENT, handleEvent);
    window.addEventListener("storage", handleEvent);

    return () => {
      window.removeEventListener(SIMULATION_EVENT, handleEvent);
      window.removeEventListener("storage", handleEvent);
    };
  }, []);

  const actualRole = useMemo(() => {
    return (userProfile?.role || "staff").trim().toLowerCase();
  }, [userProfile?.role]);

  const isPlatformOwner = useMemo(() => {
    const email = user?.email?.toLowerCase();
    return email === "skillmatrix24@gmail.com" || email === "gw7infra@gmail.com";
  }, [user?.email]);

  const isBusinessOwner = useMemo(() => {
    return Boolean(business?.ownerId && user?.uid && business.ownerId === user.uid);
  }, [business?.ownerId, user?.uid]);

  const isStaffAdmin = useMemo(() => {
    return isStaffAdminRole(userProfile?.role, user?.email);
  }, [userProfile?.role, user?.email]);

  // Actual Admin authority
  const hasRealAdminPrivileges = isPlatformOwner || isBusinessOwner || isStaffAdmin;

  // Start & Stop Simulation
  const startSimulation = useCallback(
    (roleKey: string) => {
      if (!hasRealAdminPrivileges) return;
      const clean = normalizeRoleKey(roleKey);
      try {
        localStorage.setItem(SIMULATION_STORAGE_KEY, clean);
        setSimulatedRole(clean);
        window.dispatchEvent(new Event(SIMULATION_EVENT));
      } catch {}
    },
    [hasRealAdminPrivileges]
  );

  const stopSimulation = useCallback(() => {
    try {
      localStorage.removeItem(SIMULATION_STORAGE_KEY);
      setSimulatedRole(null);
      window.dispatchEvent(new Event(SIMULATION_EVENT));
    } catch {}
  }, []);

  // When simulating, activeRole is the simulated role
  const isSimulating = Boolean(simulatedRole && hasRealAdminPrivileges);
  const activeRole = useMemo(() => {
    if (isSimulating && simulatedRole) {
      return normalizeRoleKey(simulatedRole);
    }
    return actualRole;
  }, [isSimulating, simulatedRole, actualRole]);

  // In simulation mode, user acts strictly with the simulated role's powers
  const effectiveIsAdmin = useMemo(() => {
    if (isSimulating) {
      return activeRole === "admin" || activeRole === "superadmin" || activeRole === "owner";
    }
    return hasRealAdminPrivileges;
  }, [isSimulating, activeRole, hasRealAdminPrivileges]);

  // Resolve Deep Rules for activeRole
  const deepRules = useMemo(() => {
    // If not simulating and user is admin, check if custom deep rules exist for admin
    const resolved = resolveDeepRules(business?.rbacDeepRules, activeRole);
    return resolved;
  }, [business?.rbacDeepRules, activeRole]);

  // Resolve 4-way access level for a module
  const getAccessLevel = useCallback(
    (moduleName: string): RbacAccessLevel => {
      if (effectiveIsAdmin && !isSimulating) {
        // Real admin in non-simulating mode gets full access to modules unless explicitly locked
        return "full";
      }
      return resolveAccessLevel(business?.rbacMatrix, moduleName, activeRole);
    },
    [effectiveIsAdmin, isSimulating, business?.rbacMatrix, activeRole]
  );

  const canAccess = useCallback(
    (moduleName: string): boolean => {
      return getAccessLevel(moduleName) !== "none";
    },
    [getAccessLevel]
  );

  const canWrite = useCallback(
    (moduleName: string): boolean => {
      const level = getAccessLevel(moduleName);
      return level === "write" || level === "full";
    },
    [getAccessLevel]
  );

  const canDelete = useCallback(
    (moduleName: string): boolean => {
      return getAccessLevel(moduleName) === "full";
    },
    [getAccessLevel]
  );

  return {
    actualRole,
    activeRole,
    isSimulating,
    simulatedRole,
    isPlatformOwner,
    isBusinessOwner,
    isAdmin: effectiveIsAdmin,
    startSimulation,
    stopSimulation,
    getAccessLevel,
    canAccess,
    canWrite,
    canDelete,
    deepRules,
  };
}
