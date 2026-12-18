"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The two ways to get a paid module: a free trial (once per module) and "Buy now" (autopay). */
export function ModuleBuyButtons({
  canTrial,
  trialDays,
  onTrial,
  onBuy,
  busy,
  size = "default",
  className,
}: {
  canTrial: boolean;
  trialDays: number;
  onTrial: () => void;
  onBuy: () => void;
  busy?: boolean;
  size?: "sm" | "default";
  className?: string;
}) {
  const h = size === "sm" ? "h-9 text-xs" : "h-10 text-xs";
  return (
    <div className={cn("flex items-center gap-2", className)}>
      {canTrial && (
        <Button type="button" variant="outline" disabled={busy} onClick={onTrial} className={cn("flex-1 rounded-xl font-semibold", h)}>
          {trialDays}-Day Free Trial
        </Button>
      )}
      <Button type="button" disabled={busy} onClick={onBuy} className={cn("flex-1 rounded-xl font-semibold", h)}>
        {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
        Buy now
      </Button>
    </div>
  );
}
