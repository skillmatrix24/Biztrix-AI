"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { useFirestore } from "@/firebase";
import type { ModuleBillingState } from "@/lib/platform-billing-shared";

export type ModuleBillingMap = Record<string, ModuleBillingState & { moduleId: string }>;

/** Live platform billing state per module. Silent on permission errors (rules may not be deployed yet). */
export function usePlatformSubscriptions(businessId?: string): ModuleBillingMap {
  const firestore = useFirestore();
  const [subs, setSubs] = useState<ModuleBillingMap>({});

  useEffect(() => {
    if (!firestore || !businessId) return;
    // Plain onSnapshot, not useCollection: useCollection turns a permission error into an app crash.
    return onSnapshot(
      collection(firestore, "businesses", businessId, "platformSubscriptions"),
      (snap) => setSubs(Object.fromEntries(snap.docs.map((d) => [d.id, { moduleId: d.id, ...(d.data() as ModuleBillingState) }]))),
      () => setSubs({})
    );
  }, [firestore, businessId]);

  return subs;
}
