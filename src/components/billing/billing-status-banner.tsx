"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { useFirestore } from "@/firebase";
import { Button } from "@/components/ui/button";
import { bundles, individuals } from "@/app/marketplace/data";
import { billingNotices } from "@/lib/platform-billing-notice";

const moduleName = (id: string) => [...bundles, ...individuals].find((i) => i.id === id)?.name || id;
const dateText = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Workspace-wide warning: a trial or grace period ending within 3 days, or a failed autopay charge. */
export function BillingStatusBanner({ businessId }: { businessId?: string }) {
  const firestore = useFirestore();
  const [subs, setSubs] = useState<any[]>([]);

  useEffect(() => {
    if (!firestore || !businessId) return;
    // Plain onSnapshot, not useCollection: a permission error (rules not yet deployed) must stay silent.
    return onSnapshot(
      collection(firestore, "businesses", businessId, "platformSubscriptions"),
      (snap) => setSubs(snap.docs.map((d) => ({ moduleId: d.id, ...d.data() }))),
      () => setSubs([])
    );
  }, [firestore, businessId]);

  const notices = billingNotices(subs, Date.now());
  if (notices.length === 0) return null;
  const failed = notices.some((n) => n.kind === "payment_failed");

  return (
    <div
      role="status"
      className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 text-amber-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
        <ul className="text-sm space-y-0.5">
          {notices.slice(0, 3).map((n) => (
            <li key={n.moduleId}>
              <strong className="font-semibold">{moduleName(n.moduleId)}</strong>:{" "}
              {n.kind === "payment_failed"
                ? "autopay payment failed. Please update your UPI or card to keep this module."
                : `${n.kind === "trial_ending" ? "free trial" : "access"} ends on ${dateText(n.endsAt)}. Subscribe to keep using it.`}
            </li>
          ))}
        </ul>
      </div>
      <Button asChild size="sm" variant="outline" className="shrink-0 border-amber-300 bg-white">
        <Link href="/settings/subscription">{failed ? "Fix payment" : "Subscribe"}</Link>
      </Button>
    </div>
  );
}
