"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ArrowRight,
  PlusCircle,
  FileText,
  UserCheck,
  AlertCircle,
  ShieldCheck,
  ChevronRight,
  CheckCircle,
  XCircle,
  Clock3,
  BadgeDollarSign,
  ClipboardList,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface StaffSelfServiceDashboardProps {
  userName: string;
  userRole: string;
  businessName: string;
  currencySymbol: string;
  attendanceToday: any | null;
  monthlyAttendance: any[];
  myPaymentRequests: any[];
  myTasks: any[];
}

export function StaffSelfServiceDashboard({
  userName,
  userRole,
  businessName,
  currencySymbol,
  attendanceToday,
  monthlyAttendance,
  myPaymentRequests,
  myTasks,
}: StaffSelfServiceDashboardProps) {
  const todayStr = useMemo(() => format(new Date(), "EEEE, dd MMMM yyyy"), []);

  // Compute attendance metrics for the current month
  const attendanceStats = useMemo(() => {
    let presentCount = 0;
    let halfDayCount = 0;
    let absentCount = 0;

    for (const record of monthlyAttendance) {
      const status = (record.status || "").toLowerCase();
      if (status === "present") presentCount++;
      else if (status === "half_day" || status === "half-day") halfDayCount++;
      else if (status === "absent") absentCount++;
    }

    return {
      presentCount,
      halfDayCount,
      absentCount,
      totalRecorded: monthlyAttendance.length,
    };
  }, [monthlyAttendance]);

  // Compute payment requests metrics
  const requestStats = useMemo(() => {
    let pendingCount = 0;
    let pendingAmount = 0;
    let approvedAmount = 0;

    for (const req of myPaymentRequests) {
      const status = (req.status || "pending").toLowerCase();
      const amt = Number(req.amount || 0);
      if (status === "pending") {
        pendingCount++;
        pendingAmount += amt;
      } else if (status === "approved" || status === "disbursed") {
        approvedAmount += Number(req.approvedAmount || amt);
      }
    }

    return { pendingCount, pendingAmount, approvedAmount };
  }, [myPaymentRequests]);

  // Status indicator for today's punch
  const punchStatus = useMemo(() => {
    if (!attendanceToday) {
      return {
        label: "Not Punched In",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
        description: "Your attendance has not been recorded yet for today.",
      };
    }
    const status = (attendanceToday.status || "").toLowerCase();
    if (status === "present") {
      return {
        label: "Present",
        badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
        description: attendanceToday.checkIn
          ? `Punched in at ${attendanceToday.checkIn}`
          : "Marked present for today's shift.",
      };
    }
    if (status === "half_day" || status === "half-day") {
      return {
        label: "Half Day",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
        description: "Marked as half-day shift.",
      };
    }
    return {
      label: attendanceToday.status || "Absent",
      badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
      description: "Marked absent or on approved leave.",
    };
  }, [attendanceToday]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Welcome back, {userName || "Team Member"}!
            </h2>
            <Badge
              variant="outline"
              className="capitalize text-xs font-semibold px-2.5 py-0.5 bg-slate-50 border-slate-300 text-slate-700"
            >
              <ShieldCheck className="h-3 w-3 mr-1 text-primary" />
              {userRole || "Staff"}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <span>{todayStr}</span>
            <span className="text-slate-300">·</span>
            <span>{businessName}</span>
          </p>
        </div>

        {/* Quick Shortcut Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            asChild
            size="sm"
            className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold h-9 px-3.5 gap-1.5 shadow-xs"
          >
            <Link href="/payment-requests">
              <PlusCircle className="h-3.5 w-3.5 text-emerald-400" />
              Request Payment / Advance
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="rounded-xl border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold h-9 px-3.5 gap-1.5"
          >
            <Link href="/my-staff-portal">
              <UserCheck className="h-3.5 w-3.5 text-primary" />
              Attendance Portal
            </Link>
          </Button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Card 1: Today's Shift Status */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Today's Shift
            </span>
            <span
              className={cn(
                "inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-md border",
                punchStatus.badgeClass
              )}
            >
              {punchStatus.label}
            </span>
          </div>
          <div className="mt-3">
            <p className="text-lg sm:text-xl font-bold text-slate-900">
              {attendanceToday?.checkIn ? attendanceToday.checkIn : punchStatus.label}
            </p>
            <p className="text-xs text-slate-500 mt-1 line-clamp-1">{punchStatus.description}</p>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
            <span>Shift hours</span>
            <span className="font-semibold text-slate-900">
              {attendanceToday?.hoursWorked ? `${attendanceToday.hoursWorked} hrs` : "Standard shift"}
            </span>
          </div>
        </div>

        {/* Card 2: Monthly Attendance Record */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              This Month
            </span>
            <span className="p-1 rounded-lg bg-blue-50 text-blue-700">
              <Calendar className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <p className="text-lg sm:text-xl font-bold text-slate-900">
              {attendanceStats.presentCount}{" "}
              <span className="text-xs font-normal text-slate-500">Days Present</span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {attendanceStats.halfDayCount} half-days · {attendanceStats.absentCount} leaves
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
            <span>Total logged</span>
            <span className="font-semibold text-slate-900">{attendanceStats.totalRecorded} days</span>
          </div>
        </div>

        {/* Card 3: My Payment Requests */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Payment Requests
            </span>
            <span className="p-1 rounded-lg bg-emerald-50 text-emerald-700">
              <BadgeDollarSign className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <p className="text-lg sm:text-xl font-bold text-slate-900">
              {requestStats.pendingCount}{" "}
              <span className="text-xs font-normal text-slate-500">Pending Review</span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {requestStats.pendingAmount > 0
                ? `${currencySymbol}${requestStats.pendingAmount.toLocaleString("en-IN")} requested`
                : "No pending claims"}
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
            <span>Approved this month</span>
            <span className="font-semibold text-emerald-700">
              {currencySymbol}{requestStats.approvedAmount.toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        {/* Card 4: Assigned Tasks */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Assigned Tasks
            </span>
            <span className="p-1 rounded-lg bg-purple-50 text-purple-700">
              <ClipboardList className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <p className="text-lg sm:text-xl font-bold text-slate-900">
              {myTasks.length}{" "}
              <span className="text-xs font-normal text-slate-500">Open Tasks</span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {myTasks.length === 0 ? "All tasks up to date" : "Assigned directly to you"}
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
            <Link
              href="/tasks"
              className="text-primary hover:underline font-semibold flex items-center gap-1"
            >
              View tasks <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* Main Content Layout (2 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 spans): Payment Requests & Assigned Tasks */}
        <div className="lg:col-span-2 space-y-6">
          {/* Section: My Payment & Advance Requests */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  My Payment & Advance Requests
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Track advance salary, reimbursements, and payment request status
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="rounded-xl border-slate-200 text-xs font-semibold h-8"
              >
                <Link href="/payment-requests" className="flex items-center gap-1">
                  View All <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>

            <div className="p-0">
              {myPaymentRequests.length === 0 ? (
                <div className="py-10 text-center px-4 space-y-2">
                  <BadgeDollarSign className="h-8 w-8 text-slate-300 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">No Payment Requests Yet</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Need an advance salary, reimbursement, or vendor payment? Click below to request approval from Admin.
                  </p>
                  <Button
                    asChild
                    size="sm"
                    className="mt-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    <Link href="/payment-requests">
                      <PlusCircle className="h-3.5 w-3.5 mr-1 text-emerald-400" />
                      Create Payment Request
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {myPaymentRequests.slice(0, 5).map((req) => {
                    const status = (req.status || "pending").toLowerCase();
                    const reqDate = req.createdAt?.toDate
                      ? req.createdAt.toDate()
                      : req.createdAt
                      ? new Date(req.createdAt)
                      : null;

                    return (
                      <div
                        key={req.id}
                        className="p-4 sm:p-4.5 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-slate-900 truncate">
                              {req.purpose || req.recipientName || "Payment Request"}
                            </span>
                            <span
                              className={cn(
                                "text-[11px] font-semibold px-2 py-0.5 rounded-md border",
                                status === "approved" || status === "disbursed"
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : status === "rejected"
                                  ? "bg-rose-50 text-rose-800 border-rose-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              )}
                            >
                              {status === "approved" || status === "disbursed" ? (
                                <span className="flex items-center gap-1">
                                  <CheckCircle className="h-3 w-3 text-emerald-600" />
                                  Approved
                                </span>
                              ) : status === "rejected" ? (
                                <span className="flex items-center gap-1">
                                  <XCircle className="h-3 w-3 text-rose-600" />
                                  Declined
                                </span>
                              ) : (
                                <span className="flex items-center gap-1">
                                  <Clock3 className="h-3 w-3 text-amber-600" />
                                  Pending Review
                                </span>
                              )}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 flex items-center gap-1.5">
                            <span>To: {req.recipientName || "Self"}</span>
                            {reqDate && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span>{format(reqDate, "dd MMM yyyy, hh:mm a")}</span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-bold text-sm text-slate-900">
                            {currencySymbol}
                            {Number(req.amount || 0).toLocaleString("en-IN")}
                          </p>
                          {req.approvedAmount && req.approvedAmount !== req.amount && (
                            <p className="text-[11px] text-emerald-700 font-medium">
                              Approved: {currencySymbol}
                              {Number(req.approvedAmount).toLocaleString("en-IN")}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Section: My Assigned Tasks */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  My Assigned Tasks
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tasks, maintenance duties, and customer inquiries assigned to you
                </p>
              </div>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="rounded-xl border-slate-200 text-xs font-semibold h-8"
              >
                <Link href="/tasks" className="flex items-center gap-1">
                  View Tasks <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>

            <div className="p-0">
              {myTasks.length === 0 ? (
                <div className="py-10 text-center px-4 space-y-2">
                  <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700">No Open Tasks Assigned</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    You have completed all assigned tasks or no pending duties are currently open.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {myTasks.slice(0, 5).map((task) => {
                    const isUrgent = task.priority === "urgent" || task.priority === "high";
                    return (
                      <div
                        key={task.id}
                        className="p-4 sm:p-4.5 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-slate-900 truncate">
                              {task.title || "Assigned Task"}
                            </span>
                            {isUrgent && (
                              <Badge
                                variant="destructive"
                                className="text-[10px] font-bold px-1.5 py-0 h-4"
                              >
                                Urgent
                              </Badge>
                            )}
                          </div>
                          {task.description && (
                            <p className="text-xs text-slate-500 line-clamp-1">
                              {task.description}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 text-right">
                          <Badge
                            variant="outline"
                            className="text-xs font-medium bg-slate-50 border-slate-200 text-slate-700 capitalize"
                          >
                            {task.status || "Pending"}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column (1 span): Attendance Quick Log & Support */}
        <div className="space-y-6">
          {/* Attendance Portal Card */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                Attendance & Shifts
              </h4>
              <Badge
                variant="outline"
                className={cn("text-[11px] font-semibold", punchStatus.badgeClass)}
              >
                {punchStatus.label}
              </Badge>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Date</span>
                <span className="font-semibold text-slate-800">{format(new Date(), "dd MMM yyyy")}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Check In</span>
                <span className="font-semibold text-slate-800">
                  {attendanceToday?.checkIn || "Not marked"}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Check Out</span>
                <span className="font-semibold text-slate-800">
                  {attendanceToday?.checkOut || "In progress"}
                </span>
              </div>
            </div>

            <Button
              asChild
              className="w-full rounded-xl bg-primary hover:bg-primary/90 text-white font-semibold text-xs h-9"
            >
              <Link href="/my-staff-portal" className="flex items-center justify-center gap-1.5">
                <UserCheck className="h-4 w-4" />
                Open Staff Portal & Punch Card
              </Link>
            </Button>
          </div>

          {/* Recent 5 Attendance Days Mini History */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-3">
            <h4 className="text-sm font-bold text-slate-900 flex items-center justify-between">
              <span>Recent Shifts</span>
              <span className="text-xs font-normal text-slate-400">Last 5 logs</span>
            </h4>

            {monthlyAttendance.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 text-center">No shifts recorded this month.</p>
            ) : (
              <div className="space-y-2">
                {monthlyAttendance.slice(0, 5).map((att) => {
                  const status = (att.status || "present").toLowerCase();
                  return (
                    <div
                      key={att.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/60 flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-800">{att.date || "Shift"}</p>
                        <p className="text-[11px] text-slate-500">
                          {att.checkIn ? `${att.checkIn} - ${att.checkOut || "..."}` : "Standard"}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] font-semibold px-2 py-0.5",
                          status === "present"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : status === "half_day"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-rose-50 text-rose-800 border-rose-200"
                        )}
                      >
                        {status === "present" ? "Present" : status === "half_day" ? "Half Day" : "Absent"}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Notice Card */}
          <div className="rounded-2xl bg-slate-900 text-white p-5 shadow-xs space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Team Member Guidelines
              </h5>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              For any salary advance, travel reimbursement, or leave requests, submit a payment request or contact your manager directly. All approved disbursements will appear in your portal.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
