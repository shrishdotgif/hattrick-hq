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
export const DONE_STATUS = { value: "done", label: "Done", color: "bg-emerald-100 text-emerald-700" } as const;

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
  gray: "bg-zinc-100 text-zinc-700",
  red: "bg-red-100 text-red-800",
  orange: "bg-orange-100 text-orange-800",
  amber: "bg-amber-100 text-amber-800",
  green: "bg-emerald-100 text-emerald-800",
  teal: "bg-teal-100 text-teal-800",
  blue: "bg-blue-100 text-blue-800",
  violet: "bg-violet-100 text-violet-800",
  pink: "bg-pink-100 text-pink-800",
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
