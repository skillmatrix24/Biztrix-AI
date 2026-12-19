"use client";

import Link from "next/link";
import { Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMarketplaceCatalog } from "@/hooks/use-marketplace-catalog";

/** Shown in place of a paid page when the business has not unlocked the module. */
export function ModuleLockedCard({ moduleId }: { moduleId: string }) {
  const { allItems } = useMarketplaceCatalog();
  const name = allItems.find((i) => i.id === moduleId)?.name || "This module";

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="h-16 w-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mb-4">
        <Lock className="h-8 w-8" />
      </div>
      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{name} is not active</h2>
      <p className="mt-2 max-w-md text-sm text-slate-500">
        Start a free trial or buy it from the marketplace to use this page.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        <Button asChild className="rounded-xl">
          <Link href={`/marketplace/features/${moduleId}`}>
            <Sparkles className="mr-1.5 h-4 w-4" /> View plans & free trial
          </Link>
        </Button>
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/dashboard">Back to Dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
