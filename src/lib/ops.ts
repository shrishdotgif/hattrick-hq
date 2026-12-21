import { addDays, format, isBefore, parseISO, startOfDay } from "date-fns";

/** Internal & ops tracker: the agency's own to-dos. Separate from client content tasks. */

export type OpsStatus = "todo" | "in_progress" | "review" | "waiting" | "done";
export type OpsRepeat = "none" | "daily" | "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
export type ChecklistItem = { id: string; text: string; done: boolean };
export type OpsLink = { id: string; name: string; url: string };

export type OpsTask = {
  id: string;
  title: string;
  notes: string | null;
  status: OpsStatus;
  /** A value from the admin-edited priority list (urgent, high, medium, low built in). */
  priority: string;
  category: string | null;
  owner_id: string | null;
  helper_ids: string[];
  /** Who checks the work before it's done. */
  reviewer_ids: string[];
  /** Goes up by one each time the task is sent for review (0013). */
  review_round?: number;
  review_sent_at?: string | null;
  review_sent_by?: string | null;
  due_date: string | null;
  checklist: ChecklistItem[];
  links: OpsLink[];
  repeat: OpsRepeat;
  next_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type OpsComment = {
  id: string;
  task_id: string;
  author_id: string | null;
  body: string;
  edited_at: string | null;
  created_at: string;
};

export const OPS_STATUSES: { value: OpsStatus; label: string; dot: string; color: string }[] = [
  { value: "todo", label: "To do", dot: "bg-zinc-400", color: "bg-zinc-50 text-zinc-700 ring-zinc-500/20" },
  { value: "in_progress", label: "In progress", dot: "bg-sky-500", color: "bg-sky-50 text-sky-700 ring-sky-600/20" },
  { value: "review", label: "In review", dot: "bg-violet-500", color: "bg-violet-50 text-violet-700 ring-violet-600/20" },
  { value: "waiting", label: "Waiting", dot: "bg-amber-500", color: "bg-amber-50 text-amber-800 ring-amber-600/25" },
  { value: "done", label: "Done", dot: "bg-emerald-500", color: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
];
export const opsStatusMeta = (v: string) => OPS_STATUSES.find((s) => s.value === v) ?? OPS_STATUSES[0];

export const OPS_REPEATS: { value: OpsRepeat; label: string }[] = [
  { value: "none", label: "Doesn't repeat" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "monthly", label: "Every month" },
  { value: "quarterly", label: "Every 3 months" },
  { value: "yearly", label: "Every year" },
];
export const repeatLabel = (v: string) => OPS_REPEATS.find((r) => r.value === v)?.label ?? "";

export const OPS_SELECT = "*";

const iso = (d: Date) => format(d, "yyyy-MM-dd");

export function isOpsOverdue(t: Pick<OpsTask, "due_date" | "status">) {
  return !!t.due_date && t.status !== "done" && isBefore(parseISO(t.due_date), startOfDay(new Date()));
}

/** Short, human due label: Today, Tomorrow, Mon, 12 Jan. */
export function dueLabel(d: string | null) {
  if (!d) return "";
  const today = startOfDay(new Date());
  if (d === iso(today)) return "Today";
  if (d === iso(addDays(today, 1))) return "Tomorrow";
  if (d === iso(addDays(today, -1))) return "Yesterday";
  const date = parseISO(d);
  if (date > today && date < addDays(today, 7)) return format(date, "EEEE");
  return format(date, date.getFullYear() === today.getFullYear() ? "d MMM" : "d MMM yyyy");
}

export const OPS_GROUPS = ["overdue", "today", "week", "later", "nodate", "done"] as const;
export type OpsGroup = (typeof OPS_GROUPS)[number];
export const GROUP_LABEL: Record<OpsGroup, string> = {
  overdue: "Overdue",
  today: "Today",
  week: "Next 7 days",
  later: "Later",
  nodate: "No due date",
  done: "Done",
};

export function groupOf(t: Pick<OpsTask, "due_date" | "status">): OpsGroup {
  if (t.status === "done") return "done";
  if (!t.due_date) return "nodate";
  const today = iso(startOfDay(new Date()));
  if (t.due_date < today) return "overdue";
  if (t.due_date === today) return "today";
  if (t.due_date <= iso(addDays(new Date(), 7))) return "week";
  return "later";
}

const RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

/** Due date first (no date last), then priority, then newest. */
export function sortOps(a: OpsTask, b: OpsTask) {
  if (a.due_date !== b.due_date) {
    if (!a.due_date) return 1;
    if (!b.due_date) return -1;
    return a.due_date < b.due_date ? -1 : 1;
  }
  const ra = RANK[a.priority] ?? 2, rb = RANK[b.priority] ?? 2;
  if (ra !== rb) return ra - rb;
  return a.created_at < b.created_at ? 1 : -1;
}

export const peopleOf = (t: Pick<OpsTask, "owner_id" | "helper_ids">) =>
  [t.owner_id, ...(t.helper_ids ?? [])].filter(Boolean) as string[];

export const checklistProgress = (t: Pick<OpsTask, "checklist">) => {
  const items = t.checklist ?? [];
  return { done: items.filter((i) => i.done).length, total: items.length };
};

/** A pasted link without https:// still works; internal paths stay as they are. */
export function cleanLink(v: string) {
  const s = v.trim();
  if (!s || s.startsWith("/")) return s;
  return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
}
