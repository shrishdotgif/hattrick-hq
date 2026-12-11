// color: chip background, text and ring. dot: the small status dot used in chips and calendars.
export const STATUSES = [
  { value: "todo", label: "To do", color: "bg-zinc-50 text-zinc-700 ring-zinc-500/20", dot: "bg-zinc-400" },
  { value: "in_progress", label: "In progress", color: "bg-sky-50 text-sky-700 ring-sky-600/20", dot: "bg-sky-500" },
  { value: "internal_review", label: "Internal review", color: "bg-violet-50 text-violet-700 ring-violet-600/20", dot: "bg-violet-500" },
  { value: "client_review", label: "With client", color: "bg-amber-50 text-amber-800 ring-amber-600/25", dot: "bg-amber-500" },
  { value: "changes_requested", label: "Changes requested", color: "bg-rose-50 text-rose-700 ring-rose-600/20", dot: "bg-rose-500" },
  { value: "approved", label: "Approved", color: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", dot: "bg-emerald-500" },
  { value: "scheduled", label: "Scheduled", color: "bg-teal-50 text-teal-700 ring-teal-600/20", dot: "bg-teal-500" },
  { value: "published", label: "Published", color: "bg-zinc-900 text-white ring-zinc-900", dot: "bg-emerald-400" },
] as const;

export const PRIORITIES = [
  { value: "urgent", label: "Urgent", color: "bg-rose-600 text-white ring-rose-700", bars: 4 },
  { value: "high", label: "High", color: "bg-orange-50 text-orange-700 ring-orange-600/20", bars: 3 },
  { value: "medium", label: "Medium", color: "bg-yellow-50 text-yellow-800 ring-yellow-600/25", bars: 2 },
  { value: "low", label: "Low", color: "bg-zinc-50 text-zinc-500 ring-zinc-500/15", bars: 1 },
] as const;

export const JOB_ROLES = [
  "Account manager",
  "Strategist",
  "Copywriter",
  "Designer",
  "Video editor",
  "Photographer",
  "Social media manager",
  "Other",
];

export const PLATFORMS = ["Instagram", "Facebook", "LinkedIn", "X", "YouTube", "TikTok", "Pinterest", "Website", "Other"];

export const CONTENT_TYPES = ["Post", "Carousel", "Reel", "Story", "Video", "Blog", "Ad", "Other"];

export const DEADLINE_FILTERS = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Due in 7 days" },
  { value: "none", label: "No deadline" },
];

export function statusMeta(value: string) {
  return STATUSES.find((s) => s.value === value) ?? STATUSES[0];
}
export function priorityMeta(value: string) {
  return PRIORITIES.find((p) => p.value === value) ?? PRIORITIES[2];
}

export const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export const CLIENT_COLORS = ["#6366f1", "#ec4899", "#f97316", "#10b981", "#0ea5e9", "#a855f7", "#eab308", "#ef4444", "#14b8a6", "#64748b"];
