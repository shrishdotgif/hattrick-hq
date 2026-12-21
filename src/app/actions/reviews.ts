"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireTeam } from "@/lib/auth";
import { deliverPush } from "@/lib/push";
import { canReview } from "@/lib/permissions";

export type ReviewKind = "task" | "ops";

const UUID_RE = /^[0-9a-f-]{36}$/i;

/**
 * A reviewer approves or requests changes. The database records the decision for this round and,
 * once every reviewer has approved, moves the task on (client work: Internally approved; ops: Done).
 */
export async function reviewDecide(kind: ReviewKind, id: string, decision: "approved" | "changes_requested", note?: string) {
  const me = await requireTeam();
  if (!canReview(me.role)) return { error: "Your role can't review tasks" };
  if ((kind !== "task" && kind !== "ops") || !UUID_RE.test(id)) return { error: "Task not found" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("review_decide", {
    kind,
    tid: id,
    decision,
    note: note?.slice(0, 2000) ?? null,
  });
  if (error) return { error: error.message };
  await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true, status: data as string };
}

/** Open tasks this role's people review, shown before reviewing is turned off for the role. */
export async function roleReviewLoad(roleId: string) {
  const me = await requireTeam();
  if (!me.role?.manage_roles || !UUID_RE.test(roleId)) return { tasks: [] as { title: string; others: number }[] };
  const supabase = await createClient();
  const { data } = await supabase.rpc("role_review_load", { rid: roleId });
  return { tasks: (data ?? []) as { title: string; others: number }[] };
}

/** Move a task into review (client work: Internal review; ops: In review). Reviewers are told. */
export async function sendForReview(kind: ReviewKind, id: string) {
  await requireTeam();
  if ((kind !== "task" && kind !== "ops") || !UUID_RE.test(id)) return { error: "Task not found" };
  const supabase = await createClient();
  const { error } =
    kind === "task"
      ? await supabase.from("tasks").update({ status: "internal_review" }).eq("id", id)
      : await supabase.from("ops_tasks").update({ status: "review" }).eq("id", id);
  if (error) return { error: error.message };
  await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true };
}
