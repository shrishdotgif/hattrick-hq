import "server-only";
import { addDays, format } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import type { Client, Profile, Task } from "@/lib/types";

export type TaskRow = Task & {
  client: Pick<Client, "id" | "name" | "color"> | null;
  assignee: Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role"> | null;
};

export const TASK_SELECT =
  "*, client:clients(id,name,color), assignee:profiles!tasks_assignee_id_fkey(id,full_name,email,avatar_url,job_role)";

export type TaskFilters = {
  client?: string;
  assignee?: string; // uuid | "me" | "none"
  role?: string; // tasks where anyone assigned has this role
  platform?: string;
  tag?: string;
  campaign?: string;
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
    assignee: g("assignee"),
    role: g("role"),
    platform: g("platform"),
    tag: g("tag"),
    campaign: g("campaign"),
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
  if (f.client) q = q.eq("client_id", f.client);
  if (f.assignee === "me") q = q.contains("assignee_ids", [meId]);
  else if (f.assignee === "none") q = q.eq("assignee_ids", "{}");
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
  if (f.priority) q = q.in("priority", f.priority.split(","));
  if (!f.status || f.status === "open") q = q.not("status", "in", "(published)");
  else if (f.status !== "all") q = q.in("status", f.status.split(","));
  if (f.deadline === "overdue") q = q.lt("deadline", today()).not("status", "in", "(approved,scheduled,published)");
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
    const rank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
    rows = [...rows].sort((a, b) => rank[a.priority] - rank[b.priority]);
  }
  return rows;
}

export async function fetchTasksInRange(
  field: "publish_date" | "delivery_date" | "deadline",
  from: string,
  to: string,
  opts: { client?: string; assignee?: string; platform?: string; campaign?: string; clientVisibleOnly?: boolean; meId?: string },
) {
  const supabase = await createClient();
  let q = supabase.from("tasks").select(TASK_SELECT).gte(field, from).lte(field, to);
  if (opts.client) q = q.eq("client_id", opts.client);
  if (opts.assignee === "me" && opts.meId) q = q.contains("assignee_ids", [opts.meId]);
  else if (opts.assignee && opts.assignee !== "me") q = q.contains("assignee_ids", [opts.assignee]);
  if (opts.platform) q = q.contains("platforms", [opts.platform]);
  if (opts.campaign) q = q.eq("campaign", opts.campaign);
  if (opts.clientVisibleOnly) q = q.eq("client_visible", true);
  const { data, error } = await q.order(field).limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as TaskRow[];
}
