import "server-only";
import { addDays, format } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import type { Client, Profile, Task } from "@/lib/types";
import { FINISHED_STATUSES, hasPriority } from "@/lib/constants";
import { getWorkflowHelpers } from "@/lib/workflow-data";
import { fetchOpsDue } from "@/lib/ops-data";
import type { CalendarDay } from "@/lib/calendar-days";

export type TaskRow = Task & {
  client: Pick<Client, "id" | "name" | "color" | "logo_key"> | null;
  assignee: Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role"> | null;
};

export const TASK_SELECT =
  "*, client:clients(id,name,color,logo_key), assignee:profiles!tasks_assignee_id_fkey(id,full_name,email,avatar_url,job_role)";

export type TaskFilters = {
  client?: string; // uuid | "internal" | "clients"
  category?: string;
  assignee?: string; // uuid | "me" | "none" | "review-me" | "review-none"
  role?: string; // tasks where anyone assigned has this role
  platform?: string;
  tag?: string;
  campaign?: string;
  stage?: string; // label | "none"
  priority?: string;
  status?: string; // value | "open" (default) | "all"
  deadline?: string; // overdue | today | week | none
  q?: string;
  sort?: string; // deadline | priority | publish | updated
};

export function readFilters(sp: Record<string, string | string[] | undefined>): TaskFilters {
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  return {
    client: g("client"),
    category: g("category"),
    assignee: g("assignee"),
    role: g("role"),
    platform: g("platform"),
    tag: g("tag"),
    campaign: g("campaign"),
    stage: g("stage"),
    priority: g("priority"),
    status: g("status"),
    deadline: g("deadline"),
    q: g("q"),
    sort: g("sort"),
  };
}

const today = () => format(new Date(), "yyyy-MM-dd");

export async function fetchTasks(f: TaskFilters, meId: string, extra?: { clientVisibleOnly?: boolean }) {
  const supabase = await createClient();
  let q = supabase.from("tasks").select(TASK_SELECT);
  if (f.client === "internal") q = q.eq("internal", true);
  else if (f.client === "clients") q = q.eq("internal", false);
  else if (f.client) q = q.eq("client_id", f.client);
  if (f.category) q = q.eq("category", f.category);
  if (f.assignee === "me") q = q.contains("assignee_ids", [meId]);
  else if (f.assignee === "none") q = q.eq("assignee_ids", "{}");
  // Reviewing: tasks waiting in Internal review for me, or with nobody to review them.
  else if (f.assignee === "review-me") q = q.contains("reviewer_ids", [meId]).eq("status", "internal_review");
  else if (f.assignee === "review-none") q = q.eq("reviewer_ids", "{}").eq("status", "internal_review");
  else if (f.assignee) q = q.contains("assignee_ids", [f.assignee]);
  if (f.role) {
    // Role lives on each person, so find the people with it first.
    const { data: people } = await supabase.from("profiles").select("id").eq("kind", "team").eq("job_role", f.role);
    const ids = (people ?? []).map((p) => p.id as string);
    if (!ids.length) return [];
    q = q.overlaps("assignee_ids", ids);
  }
  if (f.platform) q = q.contains("platforms", [f.platform]);
  if (f.tag) q = q.contains("tags", [f.tag]);
  if (f.campaign) q = q.eq("campaign", f.campaign);
  // Signed-off posts don't show a stage either.
  if (f.stage) {
    q = f.stage === "none" ? q.is("stage", null).eq("internal", false) : q.eq("stage", f.stage);
    q = q.not("status", "in", `(${FINISHED_STATUSES.join(",")})`);
  }
  // Signed-off posts have no priority, so a priority filter leaves them out.
  if (f.priority) q = q.in("priority", f.priority.split(",")).not("status", "in", `(${FINISHED_STATUSES.join(",")})`);
  if (!f.status || f.status === "open") q = q.not("status", "in", "(published,done)");
  else if (f.status !== "all") q = q.in("status", f.status.split(","));
  if (f.deadline === "overdue") q = q.lt("deadline", today()).not("status", "in", `(${FINISHED_STATUSES.join(",")})`);
  else if (f.deadline === "today") q = q.eq("deadline", today());
  else if (f.deadline === "week") q = q.gte("deadline", today()).lte("deadline", format(addDays(new Date(), 7), "yyyy-MM-dd"));
  else if (f.deadline === "none") q = q.is("deadline", null);
  if (f.q) q = q.ilike("title", `%${f.q.replace(/[%_]/g, "")}%`);
  if (extra?.clientVisibleOnly) q = q.eq("client_visible", true);

  switch (f.sort) {
    case "publish":
      q = q.order("publish_date", { ascending: true, nullsFirst: false });
      break;
    case "updated":
      q = q.order("updated_at", { ascending: false });
      break;
    case "priority":
      q = q.order("deadline", { ascending: true, nullsFirst: false });
      break;
    default:
      q = q.order("deadline", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
  }
  const { data, error } = await q.limit(500);
  if (error) throw new Error(error.message);
  let rows = (data ?? []) as unknown as TaskRow[];
  if (f.sort === "priority") {
    const wf = await getWorkflowHelpers();
    // Signed-off posts have no priority, so they sort after every level (keeping deadline order).
    const rank = (t: TaskRow) => (hasPriority(t.status) ? wf.priorityRank(t.priority) : wf.allPriorities.length + 1);
    rows = [...rows].sort((a, b) => rank(a) - rank(b));
  }
  return rows;
}

export async function fetchTasksInRange(
  field: "publish_date" | "deadline",
  from: string,
  to: string,
  opts: { client?: string; category?: string; assignee?: string; platform?: string; campaign?: string; clientVisibleOnly?: boolean; meId?: string },
) {
  const supabase = await createClient();
  let q = supabase.from("tasks").select(TASK_SELECT).gte(field, from).lte(field, to);
  if (opts.client === "internal") q = q.eq("internal", true);
  else if (opts.client === "clients") q = q.eq("internal", false);
  else if (opts.client) q = q.eq("client_id", opts.client);
  if (opts.category) q = q.eq("category", opts.category);
  if (opts.assignee === "me" && opts.meId) q = q.contains("assignee_ids", [opts.meId]);
  else if (opts.assignee && opts.assignee !== "me") q = q.contains("assignee_ids", [opts.assignee]);
  if (opts.platform) q = q.contains("platforms", [opts.platform]);
  if (opts.campaign) q = q.eq("campaign", opts.campaign);
  if (opts.clientVisibleOnly) q = q.eq("client_visible", true);
  const { data, error } = await q.order(field).limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as TaskRow[];
}

/**
 * Tasks for a team calendar: client work by the chosen date, plus Internal & ops tracker tasks by
 * their due date, so everyone sees everything on their plate. Tracker tasks come back shaped like
 * task rows with `internal: true`.
 */
export async function fetchCalendarTasks(
  field: "publish_date" | "deadline",
  from: string,
  to: string,
  opts: { client?: string; category?: string; assignee?: string; platform?: string; campaign?: string; meId?: string; internal: boolean },
): Promise<(TaskRow & { calDate: string })[]> {
  const wantClients = opts.client !== "internal";
  const wantInternal = opts.internal && (!opts.client || opts.client === "internal") && !opts.platform && !opts.campaign;
  const person = opts.assignee === "me" ? opts.meId : opts.assignee;
  const [clientWork, internal] = await Promise.all([
    wantClients ? fetchTasksInRange(field, from, to, { ...opts, client: opts.client || "clients" }) : [],
    wantInternal ? fetchOpsDue(from, to, { person, category: opts.category }) : [],
  ]);
  return [
    ...clientWork.map((t) => ({ ...t, calDate: t[field]! })),
    ...internal.map(
      (t) =>
        ({
          ...t,
          status: t.status === "done" ? "done" : t.status === "in_progress" ? "in_progress" : "todo",
          internal: true,
          client: null,
          client_id: null,
          platforms: [],
          content_type: null,
          calDate: t.due_date!,
        }) as unknown as TaskRow & { calDate: string },
    ),
  ];
}

/** WFH days and public holidays between two dates. The database returns none to people whose role can't see them. */
export async function fetchCalendarDays(from: string, to: string): Promise<CalendarDay[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("calendar_days").select("day, kind, note").gte("day", from).lte("day", to).order("day");
  return (data ?? []) as CalendarDay[];
}
