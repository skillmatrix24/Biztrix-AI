"use client";

import React from "react";
import Link from "next/link";
import {
  ShieldCheck,
  FileText,
  Layers,
  Mail,
  Building2,
  ChevronRight,
  Clock,
  Scale,
  Lock,
  ArrowRight,
  HelpCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

export interface LegalTocItem {
  id: string;
  title: string;
}

interface LegalPageLayoutProps {
  title: string;
  subtitle: string;
  badge?: string;
  lastUpdated?: string;
  tableOfContents?: LegalTocItem[];
  children: React.ReactNode;
}

export function LegalPageLayout({
  title,
  subtitle,
  badge = "Statutory & Governance · Skill Matrix",
  lastUpdated = "December 10, 2026",
  tableOfContents = [],
  children,
}: LegalPageLayoutProps) {
  return (
    <div className="min-h-screen bg-slate-50/70 text-slate-900 font-body flex flex-col selection:bg-slate-900 selection:text-white">
      {/* 1. Header Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 group"
          >
            <div className="h-8 w-8 bg-slate-900 rounded-lg flex items-center justify-center text-white transition-transform group-hover:scale-105">
              <Layers className="h-4 w-4" />
            </div>
            <span>Biztrix AI</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link href="/" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Overview
            </Link>
            <Link href="/marketplace" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Marketplace
            </Link>
            <Link href="/pricing" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Pricing
            </Link>
            <Link href="/login" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Sign In
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Button asChild size="sm" className="rounded-lg font-semibold whitespace-nowrap shrink-0 bg-slate-900 text-white hover:bg-slate-800">
              <Link href="/signup">Start Free Trial</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* 2. Hero Header Banner */}
      <section className="border-b border-slate-200 bg-white py-12 sm:py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 text-left space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="outline" className="border-slate-300 bg-slate-50 text-slate-700 text-xs py-1 px-3 rounded-full font-medium flex items-center gap-1.5">
              <Scale className="h-3 w-3 text-slate-600" />
              {badge}
            </Badge>
            {lastUpdated && (
              <span className="text-xs text-slate-500 flex items-center gap-1">
                <Clock className="h-3 w-3" /> Last Updated: {lastUpdated}
              </span>
            )}
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="text-base sm:text-lg text-slate-600 max-w-3xl leading-relaxed">
            {subtitle}
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500 font-mono">
            <span className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-md text-slate-700 font-sans font-medium">
              <Building2 className="h-3.5 w-3.5 text-slate-500" /> Skill Matrix (Sole Proprietor)
            </span>
            <span className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-md text-slate-700 font-sans font-medium">
              <Mail className="h-3.5 w-3.5 text-slate-500" /> support@biztrix.in
            </span>
          </div>
        </div>
      </section>

      {/* 3. Main Content Container */}
      <main className="mx-auto max-w-5xl w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Optional Table of Contents Sidebar */}
          {tableOfContents.length > 0 && (
            <aside className="hidden lg:block lg:col-span-3 sticky top-24 space-y-3 text-left">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Contents
              </p>
              <nav className="space-y-1.5 text-xs">
                {tableOfContents.map((item, index) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="block text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 px-2 py-1.5 rounded-md transition-colors leading-snug"
                  >
                    <span className="text-slate-400 font-mono mr-1.5">{index + 1}.</span>
                    {item.title}
                  </a>
                ))}
              </nav>
            </aside>
          )}

          {/* Legal Document Text Card */}
          <article
            className={
              tableOfContents.length > 0
                ? "lg:col-span-9 bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-sm text-left space-y-8"
                : "lg:col-span-12 bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 shadow-sm text-left space-y-8"
            }
          >
            {children}
          </article>
        </div>
      </main>

      {/* 4. Comprehensive Public Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-8 text-left text-xs">
            {/* Legal & Compliance Column */}
            <div className="space-y-3">
              <p className="font-bold uppercase tracking-wider text-slate-900 text-[11px]">
                Legal & Governance
              </p>
              <ul className="space-y-2 text-slate-600">
                <li>
                  <Link href="/privacy" className="hover:text-slate-900 transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="hover:text-slate-900 transition-colors">
                    Terms & Conditions
                  </Link>
                </li>
                <li>
                  <Link href="/refund" className="hover:text-slate-900 transition-colors">
                    Refund & Cancellation
                  </Link>
                </li>
                <li>
                  <Link href="/dpa" className="hover:text-slate-900 transition-colors">
                    Data Processing Agreement (DPA)
                  </Link>
                </li>
                <li>
                  <Link href="/grievance" className="hover:text-slate-900 transition-colors">
                    Grievance Redressal
                  </Link>
                </li>
                <li>
                  <Link href="/cookies" className="hover:text-slate-900 transition-colors">
                    Cookie Policy
                  </Link>
                </li>
                <li>
                  <Link href="/data-deletion" className="hover:text-slate-900 transition-colors">
                    Data Deletion & Account Closure
                  </Link>
                </li>
              </ul>
            </div>

            {/* Platform Column */}
            <div className="space-y-3">
              <p className="font-bold uppercase tracking-wider text-slate-900 text-[11px]">
                Platform
              </p>
              <ul className="space-y-2 text-slate-600">
                <li>
                  <Link href="/marketplace" className="hover:text-slate-900 transition-colors font-medium text-primary">
                    Marketplace (19 Modules)
                  </Link>
                </li>
                <li>
                  <Link href="/pricing" className="hover:text-slate-900 transition-colors">
                    Pricing & Add-on Bundles
                  </Link>
                </li>
                <li>
                  <Link href="/shop" className="hover:text-slate-900 transition-colors">
                    Live Storefront Demo
                  </Link>
                </li>
                <li>
                  <Link href="/signup" className="hover:text-slate-900 transition-colors">
                    14-Day Free Trial
                  </Link>
                </li>
              </ul>
            </div>

            {/* Merchant Access Column */}
            <div className="space-y-3">
              <p className="font-bold uppercase tracking-wider text-slate-900 text-[11px]">
                Merchant Access
              </p>
              <ul className="space-y-2 text-slate-600">
                <li>
                  <Link href="/login" className="hover:text-slate-900 transition-colors">
                    Workspace Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/forgot-password" className="hover:text-slate-900 transition-colors">
                    Reset Password
                  </Link>
                </li>
                <li>
                  <Link href="/support" className="hover:text-slate-900 transition-colors">
                    Help Center & Support Desk
                  </Link>
                </li>
              </ul>
            </div>

            {/* Entity & Address Column */}
            <div className="space-y-3">
              <p className="font-bold uppercase tracking-wider text-slate-900 text-[11px]">
                Entity & Contact
              </p>
              <div className="space-y-2 text-slate-600 leading-relaxed">
                <p className="font-semibold text-slate-900">Skill Matrix</p>
                <p className="text-[11px] text-slate-500">Legal Structure: Proprietorship / Sole Proprietor</p>
                <p className="text-[11px] text-slate-500">
                  Skill Matrix, Gangrel Road Rudri, Near The Ginger Leaf Restaurant, Dhamtari, CG. [PIN Code]
                </p>
                <p className="pt-1">
                  <a href="mailto:support@biztrix.in" className="text-primary hover:underline font-mono">
                    support@biztrix.in
                  </a>
                </p>
              </div>
            </div>
          </div>

          <Separator className="bg-slate-200" />

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} Skill Matrix (Biztrix AI). All rights reserved.</p>
            <p className="text-center sm:text-right">
              Multi-Tenant SaaS · GST Billing · DPDP Act 2023 Ready Architecture
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
