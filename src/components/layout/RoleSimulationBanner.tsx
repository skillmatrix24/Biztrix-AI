"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, X, Eye, ShoppingCart, Package, Users, BookOpen, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRoleAccess } from "@/hooks/use-role-access";

export function RoleSimulationBanner() {
  const { isSimulating, activeRole, stopSimulation } = useRoleAccess();

  if (!isSimulating) return null;

  return (
    <div className="bg-amber-500 text-slate-950 px-3.5 py-2 text-xs font-semibold sticky top-0 z-50 shadow-md flex flex-wrap items-center justify-between gap-2 border-b border-amber-600">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="flex items-center gap-1.5 bg-slate-950 text-amber-300 px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider">
          <Eye className="h-3.5 w-3.5" /> Testing Role: {activeRole}
        </span>
        <span className="text-slate-900 font-medium">
          Role-Wise Operational Access & Deep Controls are actively being simulated.
        </span>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] text-slate-900 font-semibold hidden md:inline">
          Quick Test Links:
        </span>
        <div className="flex items-center gap-1 text-[11px]">
          <Link
            href="/billing"
            className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold transition-colors flex items-center gap-1"
          >
            <ShoppingCart className="h-3 w-3" /> Billing
          </Link>
          <Link
            href="/inventory"
            className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold transition-colors flex items-center gap-1"
          >
            <Package className="h-3 w-3" /> Inventory
          </Link>
          <Link
            href="/customers"
            className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold transition-colors flex items-center gap-1"
          >
            <Users className="h-3 w-3" /> Customers
          </Link>
          <Link
            href="/daily-entries"
            className="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold transition-colors flex items-center gap-1"
          >
            <BookOpen className="h-3 w-3" /> Cashbook
          </Link>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={stopSimulation}
          className="h-7 px-2.5 text-xs font-bold rounded-lg bg-slate-950 text-white hover:bg-slate-800 shrink-0 gap-1"
        >
          <X className="h-3.5 w-3.5" /> Exit Test Mode
        </Button>
      </div>
    </div>
  );
}
