// color: chip background, text and ring. dot: the small status dot used in chips and calendars.
export const STATUSES = [
  { value: "todo", label: "To do", color: "bg-zinc-50 text-zinc-700 ring-zinc-500/20", dot: "bg-zinc-400" },
  { value: "in_progress", label: "In progress", color: "bg-sky-50 text-sky-700 ring-sky-600/20", dot: "bg-sky-500" },
  { value: "internal_review", label: "Internal review", color: "bg-violet-50 text-violet-700 ring-violet-600/20", dot: "bg-violet-500" },
  { value: "internally_approved", label: "Internally approved", color: "bg-indigo-50 text-indigo-700 ring-indigo-600/20", dot: "bg-indigo-500" },
  { value: "client_review", label: "With client", color: "bg-amber-50 text-amber-800 ring-amber-600/25", dot: "bg-amber-500" },
  { value: "changes_requested", label: "Changes requested", color: "bg-rose-50 text-rose-700 ring-rose-600/20", dot: "bg-rose-500" },
  { value: "approved", label: "Client approved", color: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", dot: "bg-emerald-500" },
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

/** Tidy a typed role name: trim, single spaces, max 40 characters. */
export function cleanJobRole(raw: string) {
  return raw.replace(/\s+/g, " ").trim().slice(0, 40);
}

/**
 * Built-in roles plus any custom ones, without duplicates (ignoring case),
 * custom roles sorted in before "Other".
 */
export function mergeJobRoles(extra: (string | null | undefined)[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (r: string | null | undefined) => {
    const name = cleanJobRole(r ?? "");
    if (!name || seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    out.push(name);
  };
  JOB_ROLES.filter((r) => r !== "Other").forEach(add);
  [...extra].sort((a, b) => (a ?? "").localeCompare(b ?? "")).forEach(add);
  add("Other");
  return out;
}

export const PLATFORMS = ["Instagram", "Facebook", "LinkedIn", "X", "YouTube", "TikTok", "Pinterest", "Website", "Other"];

export const CONTENT_TYPES = ["Post", "Carousel", "Reel", "Story", "Video", "Blog", "Ad", "Other"];

export const DEADLINE_FILTERS = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Due in 7 days" },
  { value: "none", label: "No deadline" },
];

/** Internal tasks finish as Done instead of going through the client steps. */
export const DONE_STATUS = { value: "done", label: "Done", color: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", dot: "bg-emerald-500" } as const;

export const INTERNAL_STATUSES = [
  ...STATUSES.filter((s) => s.value === "todo" || s.value === "in_progress" || s.value === "internal_review"),
  DONE_STATUS,
];

/** Every status, for filters and labels. */
export const ALL_STATUSES = [...STATUSES, DONE_STATUS];

/** The statuses a task can move through. */
export const statusesFor = (internal: boolean | undefined) => (internal ? INTERNAL_STATUSES : STATUSES);

/** Statuses that count as finished (not overdue, not "open"). */
export const FINISHED_STATUSES = ["approved", "scheduled", "published", "done"];

export function statusMeta(value: string) {
  return ALL_STATUSES.find((s) => s.value === value) ?? STATUSES[0];
}
export function priorityMeta(value: string) {
  return PRIORITIES.find((p) => p.value === value) ?? PRIORITIES[2];
}

export const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

export const CLIENT_COLORS = ["#6366f1", "#ec4899", "#f97316", "#10b981", "#0ea5e9", "#a855f7", "#eab308", "#ef4444", "#14b8a6", "#64748b"];

/** Chip colours for pick-list options. An option without its own colour gets one from its name. */
export const OPTION_COLORS: Record<string, string> = {
  gray: "bg-zinc-50 text-zinc-700 ring-zinc-600/20",
  red: "bg-rose-50 text-rose-700 ring-rose-600/20",
  orange: "bg-orange-50 text-orange-700 ring-orange-600/20",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  teal: "bg-teal-50 text-teal-700 ring-teal-600/20",
  blue: "bg-sky-50 text-sky-700 ring-sky-600/20",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/20",
  pink: "bg-pink-50 text-pink-700 ring-pink-600/20",
};

const KNOWN: Record<string, string> = {
  instagram: "pink", facebook: "blue", linkedin: "blue", x: "gray", youtube: "red", tiktok: "gray",
  pinterest: "red", website: "teal",
};

export function optionColor(label: string, color?: string | null) {
  if (color && OPTION_COLORS[color]) return OPTION_COLORS[color];
  const known = KNOWN[label.toLowerCase()];
  if (known) return OPTION_COLORS[known];
  const keys = Object.keys(OPTION_COLORS).filter((k) => k !== "gray");
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OPTION_COLORS[keys[h % keys.length]];
}

export const FIELD_TYPES: { value: import("./types").TaskFieldType; label: string }[] = [
  { value: "text", label: "Short text" },
  { value: "long_text", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "select", label: "Single select" },
  { value: "multi_select", label: "Multiple select" },
  { value: "person", label: "One person" },
  { value: "people", label: "Several people" },
  { value: "link", label: "Link" },
  { value: "checkbox", label: "Checkbox" },
];

export const OPTION_KINDS: { value: import("./types").OptionKind; label: string; hint: string }[] = [
  { value: "platform", label: "Platforms", hint: "Where a post goes. A task can have several." },
  { value: "format", label: "Formats", hint: "Reel, carousel, story… One per task." },
  { value: "size", label: "Sizes", hint: "Aspect ratios to deliver. A task can have several." },
  { value: "tag", label: "Tags", hint: "Content pillars or themes. A task can have several." },
  { value: "category", label: "Internal categories", hint: "For Internal & ops tasks: Admin, Finance, Hiring… One per task." },
];
