import { doc, runTransaction, serverTimestamp, type Firestore } from "firebase/firestore";

export type TaskRepeat = "none" | "daily" | "weekly" | "monthly";
export const TASK_REPEAT_LABELS: Record<TaskRepeat, string> = {
  none: "Does not repeat",
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
};

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Next due date after `dueDate` that is later than `today` (both YYYY-MM-DD). */
export function nextDueDate(dueDate: string, repeat: TaskRepeat, today: string): string | null {
  if (repeat === "none") return null;
  const start = /^\d{4}-\d{2}-\d{2}$/.test(dueDate || "") ? dueDate : today;
  const d = new Date(`${start}T00:00:00Z`);
  const day = d.getUTCDate();
  let months = 0;
  do {
    if (repeat === "daily") d.setUTCDate(d.getUTCDate() + 1);
    else if (repeat === "weekly") d.setUTCDate(d.getUTCDate() + 7);
    else {
      // Keep the original day of month; clamp to the month's last day (31 Jan -> 28 Feb -> 31 Mar).
      months += 1;
      const base = new Date(`${start}T00:00:00Z`);
      const target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + months, 1));
      const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
      d.setTime(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, last)));
    }
  } while (ymd(d) <= today);
  return ymd(d);
}

/** The next occurrence of a completed repeating task; its id is fixed per series and date. */
export function nextOccurrence(task: any, today: string, byName: string): { id: string; data: Record<string, any> } | null {
  const repeat = (task?.repeat || "none") as TaskRepeat;
  const next = nextDueDate(task?.dueDate, repeat, today);
  if (!next || !task?.id) return null;
  const seriesId = task.seriesId || task.id;
  const data: Record<string, any> = {
    title: task.title || "",
    description: task.description || "",
    assignedTo: task.assignedTo ?? [],
    assignedIds: task.assignedIds ?? [],
    assignedNames: task.assignedNames ?? [],
    assignedName: task.assignedName || "Unassigned",
    priority: task.priority || "medium",
    category: task.category || "General",
    projectId: task.projectId ?? null,
    projectName: task.projectName ?? null,
    subtasks: (Array.isArray(task.subtasks) ? task.subtasks : []).map((s: any) => ({ ...s, isCompleted: false })),
    repeat,
    seriesId,
    dueDate: next,
    status: "pending",
    timeSpent: 0,
    logs: [{ action: `Repeated from ${task.dueDate || "previous task"}`, by: byName, time: new Date().toISOString() }],
    businessId: task.businessId,
  };
  return { id: `${seriesId}_${next}`, data };
}

/** Creates the next occurrence unless it already exists, so completing twice never duplicates it. */
export async function spawnNextRecurringTask(firestore: Firestore, businessId: string, task: any, byName: string) {
  const today = new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD, not UTC
  const occ = nextOccurrence({ ...task, businessId }, today, byName);
  if (!occ) return null;
  const ref = doc(firestore, "businesses", businessId, "tasks", occ.id);
  const created = await runTransaction(firestore, async (tx) => {
    if ((await tx.get(ref)).exists()) return false;
    tx.set(ref, { ...occ.data, createdAt: serverTimestamp() });
    return true;
  });
  return created ? occ.data.dueDate as string : null;
}
