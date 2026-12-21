"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMe, displayName } from "@/lib/auth";
import { sendEmail, siteUrl, escapeHtml } from "@/lib/email";
import { fmtDate } from "@/lib/dates";
import { plainBody } from "@/lib/mentions";
import { deliverPush, wantEmail } from "@/lib/push";
import { canSeeInternal } from "@/lib/permissions";
import { cleanLink, OPS_REPEATS, OPS_STATUSES, peopleOf, type ChecklistItem, type OpsLink, type OpsTask } from "@/lib/ops";
import type { Profile } from "@/lib/types";

type Result = { ok: true; id?: string } | { error: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f-]{36}$/i;

async function me() {
  const m = await getMe();
  if (m.kind !== "team" || !canSeeInternal(m.role)) throw new Error("Your role can't use Internal & ops");
  return m;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = () => crypto.randomUUID();

/** Only known fields, each checked and tidied, so a bad value can never reach the database. */
function clean(patch: Record<string, unknown>) {
  const out: Partial<OpsTask> = {};
  if ("title" in patch) out.title = str(patch.title, 300);
  if ("notes" in patch) out.notes = str(patch.notes, 20000) || null;
  if ("status" in patch && OPS_STATUSES.some((s) => s.value === patch.status)) out.status = patch.status as OpsTask["status"];
  // Priorities are admin-edited; the database only accepts ones on its list.
  if ("priority" in patch && /^[a-z0-9_]{1,60}$/.test(String(patch.priority))) out.priority = patch.priority as OpsTask["priority"];
  if ("category" in patch) out.category = str(patch.category, 80) || null;
  if ("owner_id" in patch) out.owner_id = UUID_RE.test(String(patch.owner_id ?? "")) ? String(patch.owner_id) : null;
  if ("helper_ids" in patch && Array.isArray(patch.helper_ids))
    out.helper_ids = [...new Set(patch.helper_ids.map(String).filter((x) => UUID_RE.test(x)))];
  if ("reviewer_ids" in patch && Array.isArray(patch.reviewer_ids))
    out.reviewer_ids = [...new Set(patch.reviewer_ids.map(String).filter((x) => UUID_RE.test(x)))];
  if ("due_date" in patch) out.due_date = DATE_RE.test(String(patch.due_date ?? "")) ? String(patch.due_date) : null;
  if ("repeat" in patch && OPS_REPEATS.some((r) => r.value === patch.repeat)) out.repeat = patch.repeat as OpsTask["repeat"];
  if ("checklist" in patch && Array.isArray(patch.checklist))
    out.checklist = (patch.checklist as Partial<ChecklistItem>[])
      .map((i) => ({ id: str(i.id, 64) || id(), text: str(i.text, 500), done: !!i.done }))
      .filter((i) => i.text)
      .slice(0, 200);
  if ("links" in patch && Array.isArray(patch.links))
    out.links = (patch.links as Partial<OpsLink>[])
      .map((l) => {
        const url = cleanLink(str(l.url, 2000));
        return { id: str(l.id, 64) || id(), url, name: str(l.name, 200) || url };
      })
      .filter((l) => l.url && (l.url.startsWith("/") || /^https?:\/\//i.test(l.url)))
      .slice(0, 100);
  return out;
}

/** Email people newly put on a task (the in-app notification comes from the database). */
async function emailPeople(taskId: string, ids: string[], by: Profile, as: "assigned" | "review_requested" = "assigned") {
  const people = await wantEmail(ids.filter((x) => x && x !== by.id), as);
  if (!people.length) return;
  const supabase = await createClient();
  const [{ data: persons }, { data: task }] = await Promise.all([
    supabase.from("profiles").select("email").in("id", people),
    supabase.from("ops_tasks").select("title,priority,due_date,category").eq("id", taskId).single(),
  ]);
  if (!persons?.length || !task) return;
  const details = [
    `Internal & ops${task.category ? ` · ${task.category}` : ""}`,
    `Priority: ${task.priority}`,
    task.due_date && `Due: ${fmtDate(task.due_date, "EEE d MMM")}`,
  ].filter(Boolean) as string[];
  for (const p of persons) {
    await sendEmail(
      [p.email],
      `${as === "review_requested" ? "Review for you" : "New internal task for you"}: ${task.title}`,
      `<p><strong>${escapeHtml(displayName(by))}</strong> ${as === "review_requested" ? "asked you to review" : "put you on"} an internal task:</p>
       <p style="font-size:16px"><strong>${escapeHtml(task.title)}</strong></p>
       <p style="color:#555">${details.map(escapeHtml).join("<br>")}</p>
       <p><a href="${siteUrl(`/internal/${taskId}`)}">Open in Hattrick HQ</a></p>`,
    );
  }
}

function done() {
  revalidatePath("/", "layout");
}

export async function createOpsTask(input: Record<string, unknown>): Promise<Result> {
  try {
    const m = await me();
    const data = clean(input);
    if (!data.title) return { error: "Give the task a title" };
    const supabase = await createClient();
    const { data: row, error } = await supabase.from("ops_tasks").insert(data).select("id").single();
    if (error) return { error: error.message };
    const people = peopleOf({ owner_id: data.owner_id ?? null, helper_ids: data.helper_ids ?? [] });
    await emailPeople(row.id, people, m);
    await emailPeople(row.id, (data.reviewer_ids ?? []).filter((x) => !people.includes(x)), m, "review_requested");
    await deliverPush();
    done();
    return { ok: true, id: row.id };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function updateOpsTask(taskId: string, patch: Record<string, unknown>): Promise<Result> {
  try {
    const m = await me();
    const data = clean(patch);
    if ("title" in data && !data.title) return { error: "Title can't be empty" };
    if (!Object.keys(data).length) return { ok: true };
    const supabase = await createClient();
    const touchesPeople = "owner_id" in data || "helper_ids" in data || "reviewer_ids" in data;
    const { data: before } = touchesPeople
      ? await supabase.from("ops_tasks").select("owner_id,helper_ids,reviewer_ids").eq("id", taskId).single()
      : { data: null };
    const { data: after, error } = await supabase
      .from("ops_tasks")
      .update(data)
      .eq("id", taskId)
      .select("owner_id,helper_ids,reviewer_ids")
      .single();
    if (error) return { error: error.code === "PGRST116" ? "This task no longer exists" : error.message };
    if (touchesPeople) {
      const had = new Set(before ? peopleOf(before) : []);
      const workers = peopleOf(after);
      await emailPeople(taskId, workers.filter((x) => !had.has(x)), m);
      const hadReview = new Set((before?.reviewer_ids as string[] | undefined) ?? []);
      await emailPeople(taskId, ((after.reviewer_ids as string[]) ?? []).filter((x) => !hadReview.has(x) && !workers.includes(x)), m, "review_requested");
      await deliverPush();
    }
    done();
    return { ok: true };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deleteOpsTask(taskId: string, back = "/internal") {
  await me();
  const supabase = await createClient();
  const { data, error } = await supabase.from("ops_tasks").delete().eq("id", taskId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only the person who created it, or a role that can delete any task, can delete this" };
  done();
  redirect(back.startsWith("/internal") ? back : "/internal");
}

export async function addOpsComment(taskId: string, body: string): Promise<Result> {
  try {
    const m = await me();
    const text = body.trim();
    if (!text) return { error: "Comment is empty" };
    const supabase = await createClient();
    const { data: c, error } = await supabase
      .from("ops_comments")
      .insert({ task_id: taskId, body: text, author_id: m.id })
      .select("id")
      .single();
    if (error) return { error: error.message };
    const [{ data: recipients }, { data: task }] = await Promise.all([
      supabase.rpc("ops_comment_email_recipients", { cid: c.id }),
      supabase.from("ops_tasks").select("title").eq("id", taskId).single(),
    ]);
    if (recipients?.length && task) {
      for (const r of recipients as { email: string }[]) {
        await sendEmail(
          [r.email],
          `${displayName(m)} mentioned you on "${task.title}"`,
          `<p><strong>${escapeHtml(displayName(m))}</strong> wrote on <strong>${escapeHtml(task.title)}</strong>:</p>
           <blockquote style="border-left:3px solid #ddd;padding-left:12px;color:#333">${escapeHtml(plainBody(text))}</blockquote>
           <p><a href="${siteUrl(`/internal/${taskId}`)}">Open in Hattrick HQ</a></p>`,
        );
      }
    }
    await deliverPush();
    done();
    return { ok: true, id: c.id };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function deleteOpsComment(commentId: string): Promise<Result> {
  await me();
  const supabase = await createClient();
  const { data, error } = await supabase.from("ops_comments").delete().eq("id", commentId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can only delete your own comments" };
  done();
  return { ok: true };
}

/**
 * Makes a fresh copy of an internal task: notes, people, due date, links and checklist (all unticked).
 * It starts as To do, doesn't repeat (so a repeating task never turns into two series), and has no comments.
 */
export async function duplicateOpsTask(taskId: string): Promise<Result> {
  try {
    await me();
    const supabase = await createClient();
    const { data: src } = await supabase.from("ops_tasks").select("*").eq("id", taskId).maybeSingle();
    if (!src) return { error: "This task no longer exists" };
    const t = src as OpsTask;
    return await createOpsTask({
      title: `${t.title.slice(0, 290)} (copy)`,
      notes: t.notes,
      priority: t.priority,
      category: t.category,
      owner_id: t.owner_id,
      helper_ids: t.helper_ids,
      reviewer_ids: t.reviewer_ids,
      due_date: t.due_date,
      checklist: (t.checklist ?? []).map((i) => ({ text: i.text, done: false })),
      links: (t.links ?? []).map((l) => ({ name: l.name, url: l.url })),
    });
  } catch (e) {
    return { error: (e as Error).message };
  }
}
