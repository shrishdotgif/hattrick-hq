import "server-only";
import { addDays, format, subDays } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import type { TaskFilters } from "@/lib/queries";
import { sortOps, type OpsComment, type OpsTask } from "@/lib/ops";

export type OpsRow = OpsTask & { comment_count: number };

export type OpsFilters = {
  mine?: boolean;
  category?: string;
  person?: string;
  priority?: string;
  showDone?: boolean;
  q?: string;
};

export function readOpsFilters(sp: Record<string, string | string[] | undefined>): OpsFilters {
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  return {
    mine: g("mine") === "1",
    category: g("category"),
    person: /^[0-9a-f-]{36}$/i.test(g("person") ?? "") ? g("person") : undefined,
    priority: g("priority"),
    showDone: g("done") === "1",
    q: g("q"),
  };
}

/** Open tasks plus done ones (the last 14 days unless every done task is asked for). */
export async function fetchOpsTasks(f: OpsFilters, meId: string): Promise<OpsRow[]> {
  const supabase = await createClient();
  let q = supabase.from("ops_tasks").select("*, ops_comments(count)");
  // "My tasks" is the work I do; tasks I only review live in the Review tray.
  if (f.mine) q = q.or(`owner_id.eq.${meId},helper_ids.cs.{${meId}}`);
  else if (f.person) q = q.or(`owner_id.eq.${f.person},helper_ids.cs.{${f.person}},reviewer_ids.cs.{${f.person}}`);
  if (f.category) q = q.eq("category", f.category);
  if (f.priority) q = q.in("priority", f.priority.split(","));
  if (f.q) q = q.ilike("title", `%${f.q.replace(/[%_,()]/g, "")}%`);
  if (!f.showDone) q = q.or(`status.neq.done,completed_at.gte.${subDays(new Date(), 14).toISOString()}`);
  const { data, error } = await q.order("due_date", { ascending: true, nullsFirst: false }).limit(800);
  if (error) throw new Error(error.message);
  return ((data ?? []) as (OpsTask & { ops_comments: { count: number }[] })[])
    .map(({ ops_comments, ...t }) => ({ ...t, comment_count: ops_comments?.[0]?.count ?? 0 }))
    .sort(sortOps);
}

export async function fetchOpsTask(id: string) {
  const supabase = await createClient();
  const [{ data: task }, { data: comments }] = await Promise.all([
    supabase.from("ops_tasks").select("*").eq("id", id).maybeSingle(),
    supabase.from("ops_comments").select("*").eq("task_id", id).order("created_at"),
  ]);
  return { task: task as OpsTask | null, comments: (comments ?? []) as OpsComment[] };
}

/** Tracker tasks due in a date range, for the calendar. Empty before the migration has run. */
export async function fetchOpsDue(from: string, to: string, opts: { person?: string; category?: string }) {
  const supabase = await createClient();
  let q = supabase.from("ops_tasks").select("id,title,status,priority,category,due_date").gte("due_date", from).lte("due_date", to);
  if (opts.person) q = q.or(`owner_id.eq.${opts.person},helper_ids.cs.{${opts.person}},reviewer_ids.cs.{${opts.person}}`);
  if (opts.category) q = q.eq("category", opts.category);
  const { data, error } = await q.order("due_date").limit(1000);
  if (error) return [];
  return (data ?? []) as Pick<OpsTask, "id" | "title" | "status" | "priority" | "category" | "due_date">[];
}

/** Team members whose role can use the tracker (people to put on a task or @mention). */
export async function getOpsPeople() {
  const { getTeam, getRoles } = await import("@/lib/auth");
  const [team, roles] = await Promise.all([getTeam(), getRoles()]);
  if (!roles.length) return team;
  const allowed = new Set(roles.filter((r) => r.internal_tasks).map((r) => r.id));
  return team.filter((p) => !p.role_id || allowed.has(p.role_id));
}

/**
 * The open tracker tasks someone owns or helps on, for "My tasks" lists (Home and /tasks?assignee=me).
 * Tasks they only review are in the Review tray instead.
 * Narrowed by the task-list filters that also make sense here; filters with no tracker meaning
 * (a client, platform, tag, campaign, job role or content status) leave the tracker out.
 * Empty before the migration has run.
 */
export async function fetchMyOpsTasks(meId: string, f: Pick<TaskFilters, "client" | "platform" | "tag" | "campaign" | "role" | "status" | "deadline" | "priority" | "stage" | "q" | "category"> = {}) {
  if ((f.client && f.client !== "internal") || f.platform || f.tag || f.campaign || f.role || f.stage) return [];
  if (f.status && f.status !== "open" && f.status !== "all") return [];
  const supabase = await createClient();
  const today = format(new Date(), "yyyy-MM-dd");
  let q = supabase
    .from("ops_tasks")
    .select("id,title,status,priority,category,due_date,repeat,owner_id,helper_ids,reviewer_ids")
    .or(`owner_id.eq.${meId},helper_ids.cs.{${meId}}`)
    .neq("status", "done");
  if (f.category) q = q.eq("category", f.category);
  if (f.priority) q = q.in("priority", f.priority.split(","));
  if (f.q) q = q.ilike("title", `%${f.q.replace(/[%_,()]/g, "")}%`);
  if (f.deadline === "overdue") q = q.lt("due_date", today);
  else if (f.deadline === "today") q = q.eq("due_date", today);
  else if (f.deadline === "week") q = q.gte("due_date", today).lte("due_date", format(addDays(new Date(), 7), "yyyy-MM-dd"));
  else if (f.deadline === "none") q = q.is("due_date", null);
  const { data, error } = await q.order("due_date", { ascending: true, nullsFirst: false }).limit(300);
  if (error) return [];
  return (data ?? []) as MyOpsTask[];
}

export type MyOpsTask = Pick<OpsTask, "id" | "title" | "status" | "priority" | "category" | "due_date" | "repeat" | "owner_id" | "helper_ids" | "reviewer_ids">;
