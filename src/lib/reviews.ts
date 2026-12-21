import "server-only";
import { cache } from "react";
import { subDays } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import type { Client } from "@/lib/types";

/**
 * The Review tray: tasks someone is asked to review, from client work (tasks) and the
 * Internal & ops tracker (ops_tasks), in one shape.
 */

export type ReviewTab = "ready" | "upcoming" | "reviewed";
export type ReviewDecision = { reviewer_id: string; decision: "approved" | "changes_requested"; decided_at: string };

export type ReviewItem = {
  kind: "task" | "ops";
  id: string;
  title: string;
  status: string;
  priority: string;
  due: string | null;
  client: Pick<Client, "id" | "name" | "color" | "logo_key"> | null;
  /** Ops tasks: their category. Client tasks: format and platforms. */
  meta: string;
  round: number;
  sentAt: string | null;
  sentBy: string | null;
  reviewerIds: string[];
  /** People doing the work (assignees, or owner and helpers). */
  workerIds: string[];
  /** Decisions in the current round. */
  decisions: ReviewDecision[];
  /** My latest decision on this task (any round), for the Reviewed tab. */
  myLast: ReviewDecision | null;
  /** Latest version of the first deliverable, for a thumbnail. */
  thumb: { versionId: string; kind: "image" | "video" | "document" } | null;
};

export type ReviewFilters = {
  tab: ReviewTab;
  /** "me" (default) | "anyone" | a person's id */
  reviewer: string;
  client?: string; // uuid | "internal"
  submitter?: string;
  priority?: string;
  q?: string;
  sort?: string; // waiting (default) | deadline | priority
};

const UUID_RE = /^[0-9a-f-]{36}$/i;

export function readReviewFilters(sp: Record<string, string | string[] | undefined>): ReviewFilters {
  const g = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const tab = g("tab");
  const reviewer = g("reviewer");
  return {
    tab: tab === "upcoming" || tab === "reviewed" ? tab : "ready",
    reviewer: reviewer === "anyone" || (reviewer && UUID_RE.test(reviewer)) ? reviewer : "me",
    client: g("client"),
    submitter: UUID_RE.test(g("submitter") ?? "") ? g("submitter") : undefined,
    priority: g("priority"),
    q: g("q"),
    sort: g("sort"),
  };
}

const TASK_REVIEW_SELECT =
  "id,title,status,priority,deadline,content_type,platforms,assignee_ids,reviewer_ids,review_round,review_sent_at,review_sent_by,client:clients(id,name,color,logo_key)";
const OPS_REVIEW_SELECT = "id,title,status,priority,due_date,category,owner_id,helper_ids,reviewer_ids,review_round,review_sent_at,review_sent_by";

const CLIENT_STATUSES: Record<ReviewTab, string[]> = {
  ready: ["internal_review"],
  upcoming: ["todo", "in_progress", "changes_requested"],
  reviewed: [],
};
const OPS_STATUSES: Record<ReviewTab, string[]> = {
  ready: ["review"],
  upcoming: ["todo", "in_progress", "waiting"],
  reviewed: [],
};

type TaskRowLite = {
  id: string; title: string; status: string; priority: string; deadline: string | null; content_type: string | null;
  platforms: string[] | null; assignee_ids: string[]; reviewer_ids: string[]; review_round: number;
  review_sent_at: string | null; review_sent_by: string | null; client: ReviewItem["client"];
};
type OpsRowLite = {
  id: string; title: string; status: string; priority: string; due_date: string | null; category: string | null;
  owner_id: string | null; helper_ids: string[]; reviewer_ids: string[]; review_round: number;
  review_sent_at: string | null; review_sent_by: string | null;
};

/**
 * Review items for a tab. `reviewer` narrows to one person (me by default) or "anyone"
 * (every task with a reviewer). Returns [] before the 0013 database update.
 */
export async function fetchReviews(
  f: ReviewFilters,
  meId: string,
  opts: { ops: boolean },
): Promise<ReviewItem[]> {
  const supabase = await createClient();
  const who = f.reviewer === "me" ? meId : f.reviewer === "anyone" ? null : f.reviewer;
  const since = subDays(new Date(), 30).toISOString();
  const wantClients = f.client !== "internal";
  const wantOps = opts.ops && (!f.client || f.client === "internal");

  // Reviewed: tasks with a decision by this person (or anyone) in the last 30 days.
  let reviewedTaskIds: string[] = [];
  let reviewedOpsIds: string[] = [];
  if (f.tab === "reviewed") {
    let rq = supabase.from("task_reviews").select("task_id,ops_task_id").gte("decided_at", since);
    if (who) rq = rq.eq("reviewer_id", who);
    const { data, error } = await rq.order("decided_at", { ascending: false }).limit(500);
    if (error) return [];
    reviewedTaskIds = [...new Set((data ?? []).map((r) => r.task_id as string | null).filter((x): x is string => !!x))];
    reviewedOpsIds = [...new Set((data ?? []).map((r) => r.ops_task_id as string | null).filter((x): x is string => !!x))];
  }

  const search = f.q ? `%${f.q.replace(/[%_,()]/g, "")}%` : null;

  const taskQuery = async (): Promise<TaskRowLite[]> => {
    if (!wantClients) return [];
    if (f.tab === "reviewed" && !reviewedTaskIds.length) return [];
    let q = supabase.from("tasks").select(TASK_REVIEW_SELECT).neq("reviewer_ids", "{}");
    if (f.tab === "reviewed") q = q.in("id", reviewedTaskIds);
    else q = q.in("status", CLIENT_STATUSES[f.tab]);
    if (who && f.tab !== "reviewed") q = q.contains("reviewer_ids", [who]);
    if (f.client && f.client !== "internal") q = q.eq("client_id", f.client);
    if (f.submitter) q = q.eq("review_sent_by", f.submitter);
    if (f.priority) q = q.in("priority", f.priority.split(","));
    if (search) q = q.ilike("title", search);
    const { data, error } = await q.limit(300);
    if (error) return [];
    return (data ?? []) as unknown as TaskRowLite[];
  };

  const opsQuery = async (): Promise<OpsRowLite[]> => {
    if (!wantOps) return [];
    if (f.tab === "reviewed" && !reviewedOpsIds.length) return [];
    let q = supabase.from("ops_tasks").select(OPS_REVIEW_SELECT).neq("reviewer_ids", "{}");
    if (f.tab === "reviewed") q = q.in("id", reviewedOpsIds);
    else q = q.in("status", OPS_STATUSES[f.tab]);
    if (who && f.tab !== "reviewed") q = q.contains("reviewer_ids", [who]);
    if (f.submitter) q = q.eq("review_sent_by", f.submitter);
    if (f.priority) q = q.in("priority", f.priority.split(","));
    if (search) q = q.ilike("title", search);
    const { data, error } = await q.limit(300);
    if (error) return [];
    return (data ?? []) as unknown as OpsRowLite[];
  };

  const [tasks, ops] = await Promise.all([taskQuery(), opsQuery()]);
  if (!tasks.length && !ops.length) return [];

  // Decisions (all rounds, so the Reviewed tab can show mine) and thumbnails.
  const [{ data: decisions }, { data: assets }] = await Promise.all([
    supabase
      .from("task_reviews")
      .select("task_id,ops_task_id,reviewer_id,round,decision,decided_at")
      .or(
        [
          tasks.length ? `task_id.in.(${tasks.map((t) => t.id).join(",")})` : null,
          ops.length ? `ops_task_id.in.(${ops.map((o) => o.id).join(",")})` : null,
        ]
          .filter(Boolean)
          .join(","),
      )
      .order("decided_at", { ascending: false }),
    tasks.length
      ? supabase
          .from("assets")
          .select("task_id,kind,created_at,asset_versions(id,version)")
          .in("task_id", tasks.map((t) => t.id))
          .order("created_at")
      : Promise.resolve({ data: [] as { task_id: string; kind: "image" | "video"; asset_versions: { id: string; version: number }[] }[] }),
  ]);

  type Dec = ReviewDecision & { task_id: string | null; ops_task_id: string | null; round: number };
  const decs = (decisions ?? []) as Dec[];
  const thumbs = new Map<string, ReviewItem["thumb"]>();
  for (const a of (assets ?? []) as { task_id: string; kind: "image" | "video"; asset_versions: { id: string; version: number }[] }[]) {
    if (thumbs.has(a.task_id)) continue;
    const latest = [...(a.asset_versions ?? [])].sort((x, y) => y.version - x.version)[0];
    if (latest) thumbs.set(a.task_id, { versionId: latest.id, kind: a.kind });
  }

  const forTask = (kind: "task" | "ops", id: string, round: number, reviewers: string[]) => {
    const mine = decs.filter((d) => (kind === "task" ? d.task_id : d.ops_task_id) === id);
    return {
      decisions: mine.filter((d) => d.round === Math.max(round, 1) && reviewers.includes(d.reviewer_id)),
      myLast: mine.find((d) => d.reviewer_id === (who ?? meId)) ?? null,
    };
  };

  const items: ReviewItem[] = [
    ...tasks.map((t) => ({
      kind: "task" as const,
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
      due: t.deadline,
      client: t.client,
      meta: [t.content_type, (t.platforms ?? []).join(" + ")].filter(Boolean).join(" · "),
      round: t.review_round ?? 0,
      sentAt: t.review_sent_at,
      sentBy: t.review_sent_by,
      reviewerIds: t.reviewer_ids ?? [],
      workerIds: t.assignee_ids ?? [],
      thumb: thumbs.get(t.id) ?? null,
      ...forTask("task", t.id, t.review_round ?? 0, t.reviewer_ids ?? []),
    })),
    ...ops.map((o) => ({
      kind: "ops" as const,
      id: o.id,
      title: o.title,
      status: o.status,
      priority: o.priority,
      due: o.due_date,
      client: null,
      meta: o.category ?? "",
      round: o.review_round ?? 0,
      sentAt: o.review_sent_at,
      sentBy: o.review_sent_by,
      reviewerIds: o.reviewer_ids ?? [],
      workerIds: [o.owner_id, ...(o.helper_ids ?? [])].filter((x): x is string => !!x),
      thumb: null,
      ...forTask("ops", o.id, o.review_round ?? 0, o.reviewer_ids ?? []),
    })),
  ];

  // Ready: only what this person hasn't decided yet this round.
  const visible =
    f.tab === "ready" && who
      ? items.filter((i) => !i.decisions.some((d) => d.reviewer_id === who))
      : items;
  return sortReviews(visible, f);
}

const RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

function sortReviews(items: ReviewItem[], f: ReviewFilters) {
  const byDue = (a: ReviewItem, b: ReviewItem) => (a.due ?? "9999").localeCompare(b.due ?? "9999");
  if (f.tab === "reviewed")
    return [...items].sort((a, b) => (b.myLast?.decided_at ?? "").localeCompare(a.myLast?.decided_at ?? ""));
  if (f.sort === "deadline") return [...items].sort(byDue);
  if (f.sort === "priority") return [...items].sort((a, b) => (RANK[a.priority] ?? 9) - (RANK[b.priority] ?? 9) || byDue(a, b));
  // Waiting longest first.
  return [...items].sort((a, b) => (a.sentAt ?? "9999").localeCompare(b.sentAt ?? "9999") || byDue(a, b));
}

/** How many tasks are ready for my review right now (the sidebar badge). 0 before the 0013 update. */
export const countMyReviews = cache(async (meId: string, ops: boolean) => {
  const items = await fetchReviews({ tab: "ready", reviewer: "me" }, meId, { ops });
  return items.length;
});

/** Decisions on one task's current round, for the Review panel. Empty before the 0013 update. */
export async function fetchTaskReviews(kind: "task" | "ops", id: string, round: number) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("task_reviews")
    .select("reviewer_id,decision,decided_at,round")
    .eq(kind === "task" ? "task_id" : "ops_task_id", id)
    .order("decided_at", { ascending: false });
  if (error) return { current: [] as ReviewDecision[], history: [] as (ReviewDecision & { round: number })[] };
  const all = (data ?? []) as (ReviewDecision & { round: number })[];
  return { current: all.filter((d) => d.round === Math.max(round, 1)), history: all.filter((d) => d.round < round) };
}
