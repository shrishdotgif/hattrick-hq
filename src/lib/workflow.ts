/**
 * Statuses and priorities admins edit in Task fields. Shared by server and browser code.
 * Until the 0013 migration has run, the built-in lists below are used.
 */

export type WorkflowItem = {
  value: string;
  label: string;
  color: string;
  sort: number;
  hidden: boolean;
  builtin: boolean;
};

export type Workflow = {
  statuses: WorkflowItem[];
  priorities: WorkflowItem[];
  /** False until the 0013 migration has run. */
  editable: boolean;
  /** Admin-chosen names for built-in fields, by key (deadline, brief…). */
  labels: Record<string, string>;
  /** Optional built-in fields turned off on every board. */
  hiddenBuiltins: string[];
};

/** Chip colours (background, text, ring) and the matching dot. */
export const WORKFLOW_COLORS: Record<string, { chip: string; dot: string; label: string }> = {
  gray: { chip: "bg-zinc-50 text-zinc-700 ring-zinc-500/20", dot: "bg-zinc-400", label: "Grey" },
  blue: { chip: "bg-sky-50 text-sky-700 ring-sky-600/20", dot: "bg-sky-500", label: "Blue" },
  indigo: { chip: "bg-indigo-50 text-indigo-700 ring-indigo-600/20", dot: "bg-indigo-500", label: "Indigo" },
  violet: { chip: "bg-violet-50 text-violet-700 ring-violet-600/20", dot: "bg-violet-500", label: "Violet" },
  pink: { chip: "bg-pink-50 text-pink-700 ring-pink-600/20", dot: "bg-pink-500", label: "Pink" },
  amber: { chip: "bg-amber-50 text-amber-800 ring-amber-600/25", dot: "bg-amber-500", label: "Amber" },
  yellow: { chip: "bg-yellow-50 text-yellow-800 ring-yellow-600/25", dot: "bg-yellow-500", label: "Yellow" },
  orange: { chip: "bg-orange-50 text-orange-700 ring-orange-600/20", dot: "bg-orange-500", label: "Orange" },
  red: { chip: "bg-rose-50 text-rose-700 ring-rose-600/20", dot: "bg-rose-500", label: "Red" },
  crimson: { chip: "bg-rose-600 text-white ring-rose-700", dot: "bg-rose-600", label: "Solid red" },
  green: { chip: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", dot: "bg-emerald-500", label: "Green" },
  teal: { chip: "bg-teal-50 text-teal-700 ring-teal-600/20", dot: "bg-teal-500", label: "Teal" },
  dark: { chip: "bg-zinc-900 text-white ring-zinc-900", dot: "bg-emerald-400", label: "Dark" },
};

export const colorOf = (key: string) => WORKFLOW_COLORS[key] ?? WORKFLOW_COLORS.gray;

const item = (value: string, label: string, color: string, sort: number, hidden = false): WorkflowItem => ({
  value, label, color, sort, hidden, builtin: true,
});

export const DEFAULT_STATUSES: WorkflowItem[] = [
  item("todo", "To do", "gray", 1),
  item("in_progress", "In progress", "blue", 2),
  item("internal_review", "Internal review", "violet", 3),
  item("internally_approved", "Internally approved", "indigo", 4),
  item("client_review", "With client", "amber", 5),
  item("changes_requested", "Changes requested", "red", 6),
  item("approved", "Client approved", "green", 7),
  item("scheduled", "Scheduled", "teal", 8),
  item("published", "Published", "dark", 9),
  item("done", "Done", "green", 10, true),
];

export const DEFAULT_PRIORITIES: WorkflowItem[] = [
  item("urgent", "Urgent", "crimson", 1),
  item("high", "High", "orange", 2),
  item("medium", "Medium", "yellow", 3),
  item("low", "Low", "gray", 4),
];

export const DEFAULT_WORKFLOW: Workflow = { statuses: DEFAULT_STATUSES, priorities: DEFAULT_PRIORITIES, editable: false, labels: {}, hiddenBuiltins: [] };

/** Steps the client portal and approvals rely on: they can be renamed, not hidden. */
export const CORE_STATUSES = new Set(["todo", "client_review", "changes_requested", "approved"]);

/** Older internal tasks (before the Internal & ops tracker) use only these. */
const INTERNAL_ONLY = new Set(["todo", "in_progress", "internal_review", "done"]);

/** Ready-made lookups over a workflow. */
export function workflowHelpers(w: Workflow) {
  const statuses = [...w.statuses].sort((a, b) => a.sort - b.sort);
  const priorities = [...w.priorities].sort((a, b) => a.sort - b.sort);
  const fallbackStatus = statuses.find((s) => s.value === "todo") ?? statuses[0] ?? DEFAULT_STATUSES[0];
  const fallbackPriority = priorities.find((p) => p.value === "medium") ?? priorities[0] ?? DEFAULT_PRIORITIES[2];
  const shownPriorities = priorities.filter((p) => !p.hidden);
  return {
    /** A built-in field's name, as the admin renamed it. */
    label: (key: string, fallback: string) => w.labels[key]?.trim() || fallback,
    /** Statuses to offer, in order. Internal tasks keep their own short list. */
    statusesFor(internal?: boolean, current?: string) {
      if (internal) return statuses.filter((s) => INTERNAL_ONLY.has(s.value) && (!s.hidden || s.value === "done" || s.value === current));
      return statuses.filter((s) => s.value !== "done" && (!s.hidden || s.value === current));
    },
    /** Every status, for labels and filters. */
    allStatuses: statuses,
    statusMeta(value: string) {
      const s = statuses.find((x) => x.value === value) ?? fallbackStatus;
      const c = colorOf(s.color);
      return { ...s, color: c.chip, dot: c.dot };
    },
    prioritiesFor(current?: string) {
      return priorities.filter((p) => !p.hidden || p.value === current);
    },
    allPriorities: priorities,
    /** Bars run from 4 (the top priority) down to 1, spread over however many levels there are. */
    priorityMeta(value: string) {
      const p = priorities.find((x) => x.value === value) ?? fallbackPriority;
      // Hidden levels still on old tasks are placed among all levels.
      const shown = shownPriorities.some((x) => x.value === p.value) ? shownPriorities : priorities;
      const i = Math.max(0, shown.findIndex((x) => x.value === p.value));
      const bars = shown.length <= 1 ? 4 : Math.round(4 - (3 * i) / (shown.length - 1));
      return { ...p, color: colorOf(p.color).chip, bars };
    },
    /** Lower is more urgent. */
    priorityRank(value: string) {
      const i = priorities.findIndex((x) => x.value === value);
      return i < 0 ? priorities.length : i;
    },
  };
}

export type WorkflowHelpers = ReturnType<typeof workflowHelpers>;

/** Built-in fields admins can rename in Task fields. Optional ones can also be turned off. */
export const BUILTIN_FIELDS: { key: string; label: string; optional?: boolean }[] = [
  { key: "assignees", label: "Assigned to" },
  { key: "status", label: "Status" },
  { key: "stage", label: "Stage", optional: true },
  { key: "priority", label: "Priority" },
  { key: "deadline", label: "Deadline" },
  { key: "publish_date", label: "Publish date" },
  { key: "campaign", label: "Campaign / series", optional: true },
  { key: "platforms", label: "Platforms", optional: true },
  { key: "format", label: "Format", optional: true },
  { key: "sizes", label: "Sizes", optional: true },
  { key: "tags", label: "Tags", optional: true },
  { key: "reviewers", label: "Reviewers", optional: true },
  { key: "live_url", label: "Live post link", optional: true },
  { key: "brief", label: "Brief" },
  { key: "caption", label: "Copy + caption" },
];
