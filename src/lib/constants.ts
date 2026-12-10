export const STATUSES = [
  { value: "todo", label: "To do", color: "bg-zinc-100 text-zinc-700" },
  { value: "in_progress", label: "In progress", color: "bg-blue-100 text-blue-700" },
  { value: "internal_review", label: "Internal review", color: "bg-violet-100 text-violet-700" },
  { value: "client_review", label: "With client", color: "bg-amber-100 text-amber-800" },
  { value: "changes_requested", label: "Changes requested", color: "bg-red-100 text-red-700" },
  { value: "approved", label: "Approved", color: "bg-emerald-100 text-emerald-700" },
  { value: "scheduled", label: "Scheduled", color: "bg-teal-100 text-teal-700" },
  { value: "published", label: "Published", color: "bg-zinc-800 text-white" },
] as const;

export const PRIORITIES = [
  { value: "urgent", label: "Urgent", color: "bg-red-600 text-white" },
  { value: "high", label: "High", color: "bg-orange-100 text-orange-800" },
  { value: "medium", label: "Medium", color: "bg-yellow-100 text-yellow-800" },
  { value: "low", label: "Low", color: "bg-zinc-100 text-zinc-600" },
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
