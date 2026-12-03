"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, ArrowLeft, Settings, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AccessDeniedCardProps {
  moduleName: string;
  roleName: string;
  isSimulating?: boolean;
  onExitSimulation?: () => void;
}

export function AccessDeniedCard({
  moduleName,
  roleName,
  isSimulating,
  onExitSimulation,
}: AccessDeniedCardProps) {
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="h-16 w-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mb-4 shadow-xs">
        <Lock className="h-8 w-8" />
      </div>
      <span className="text-xs font-bold uppercase tracking-wider text-rose-600 bg-rose-50 px-2.5 py-1 rounded-full border border-rose-200 mb-2">
        Operational Access Restricted
      </span>
      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
        Access Blocked for Role &ldquo;{roleName}&rdquo;
      </h2>
      <p className="text-sm text-slate-600 max-w-md mt-2 leading-relaxed">
        Your active role (<strong className="text-slate-900 capitalize">{roleName}</strong>) has been configured with <strong>&ldquo;No Access&rdquo;</strong> for <strong>{moduleName}</strong> in OS Settings.
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2.5 mt-6">
        <Button asChild variant="outline" className="rounded-xl text-xs font-semibold">
          <Link href="/dashboard">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Dashboard
          </Link>
        </Button>

        {isSimulating && onExitSimulation && (
          <Button
            type="button"
            onClick={onExitSimulation}
            className="rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800"
          >
            Exit Role Test Mode
          </Button>
        )}

        {!isSimulating && (
          <Button asChild variant="ghost" className="rounded-xl text-xs text-primary">
            <Link href="/settings?tab=roles">
              <Settings className="mr-1.5 h-3.5 w-3.5" /> Open OS Role Manager
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
