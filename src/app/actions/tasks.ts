"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMe, displayName } from "@/lib/auth";
import { sendEmail, siteUrl, escapeHtml } from "@/lib/email";
import { fmtDate } from "@/lib/dates";
import { hasPriority } from "@/lib/constants";
import { deliverPush, wantEmail } from "@/lib/push";
import { deleteTaskObjects, storageConfigured } from "@/lib/storage";
import type { Profile } from "@/lib/types";

/** Email people newly added to a task (in-app notifications are created by the database). */
async function emailAssignees(taskId: string, ids: string[], me: Profile, as: "assignee" | "reviewer" = "assignee") {
  const people = await wantEmail(
    ids.filter((id) => id && id !== me.id),
    as === "reviewer" ? "review_requested" : "assigned",
  );
  if (!people.length) return;
  const supabase = await createClient();
  const [{ data: persons }, { data: task }] = await Promise.all([
    supabase.from("profiles").select("email,full_name").in("id", people),
    supabase.from("tasks").select("title,status,priority,deadline,publish_date,category,client:clients(name)").eq("id", taskId).single(),
  ]);
  if (!persons?.length || !task) return;
  const clientName = (task.client as unknown as { name: string } | null)?.name;
  const client = clientName ?? "Internal";
  const details = [
    clientName ? `Client: ${clientName}` : `Internal & ops${task.category ? ` · ${task.category}` : ""}`,
    hasPriority(task.status) && `Priority: ${task.priority}`,
    task.deadline && `Deadline: ${fmtDate(task.deadline, "EEE d MMM")}`,
    task.publish_date && `Publish: ${fmtDate(task.publish_date, "EEE d MMM")}`,
  ].filter(Boolean) as string[];
  const verb = as === "reviewer" ? "asked you to review" : "assigned you";
  for (const person of persons) {
    await sendEmail(
      [person.email],
      `${as === "reviewer" ? "Review" : "New task"} for you: ${task.title}${client ? ` (${client})` : ""}`,
      `<p><strong>${escapeHtml(displayName(me))}</strong> ${verb} a task:</p>
       <p style="font-size:16px"><strong>${escapeHtml(task.title)}</strong></p>
       <p style="color:#555">${details.map(escapeHtml).join("<br>")}</p>
       <p><a href="${siteUrl(`/tasks/${taskId}`)}">Open in Hattrick HQ</a></p>`,
    );
  }
}

const FIELDS = [
  "client_id", "title", "description", "status", "stage", "priority", "deadline", "publish_date",
  "content_type", "caption", "campaign", "live_url", "category",
] as const;

/** The client picker's value for an internal (no client) task. */
const INTERNAL = "internal";

const LISTS = ["assignee_ids", "reviewer_ids", "platforms", "sizes", "tags"] as const;

/** A pasted link without https:// still works. */
function cleanUrl(v: string) {
  if (!v) return v;
  return /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
}

function readTask(form: FormData) {
  const out: Record<string, unknown> = {};
  for (const f of FIELDS) {
    if (!form.has(f)) continue;
    const v = String(form.get(f) ?? "").trim();
    out[f] = v === "" ? null : f === "live_url" ? cleanUrl(v) : v;
  }
  // Multi-pick fields send one value per pick, plus a marker so "none picked" is saved too.
  for (const f of LISTS) {
    if (!form.has(`${f}__present`) && !form.has(f)) continue;
    out[f] = [...new Set(form.getAll(f).map((v) => String(v).trim()).filter(Boolean))];
  }
  if (form.has("custom")) {
    try {
      const parsed = JSON.parse(String(form.get("custom")));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) out.custom = parsed;
    } catch {
      // ignore a broken value rather than wiping the fields
    }
  }
  if (form.has("client_visible_present")) out.client_visible = form.get("client_visible") === "on";
  // "Internal" in the client picker means the task belongs to no client.
  if ("client_id" in out) {
    out.internal = out.client_id === INTERNAL;
    if (out.internal) {
      out.client_id = null;
      out.client_visible = false;
    } else {
      out.category = null;
    }
  }
  return out;
}

export async function createTask(form: FormData) {
  const me = await getMe();
  const supabase = await createClient();
  const data = readTask(form);
  if (!data.title || (!data.client_id && !data.internal)) return { error: "Title and client are required" };
  const { data: task, error } = await supabase
    .from("tasks")
    .insert({ ...data, created_by: me.id })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await emailAssignees(task.id, (data.assignee_ids as string[] | undefined) ?? [], me);
  await emailAssignees(task.id, (data.reviewer_ids as string[] | undefined) ?? [], me, "reviewer");
  await deliverPush();
  revalidatePath("/", "layout");
  redirect(`/tasks/${task.id}`);
}

export async function updateTask(id: string, form: FormData) {
  const me = await getMe();
  const supabase = await createClient();
  const data = readTask(form);
  if ("title" in data && !data.title) return { error: "Title is required" };
  const { data: before } = await supabase.from("tasks").select("assignee_ids,reviewer_ids").eq("id", id).single();
  const { data: rows, error } = await supabase.from("tasks").update(data).eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!rows?.length) return { error: "This change wasn't saved. You may not have access to this task any more; refresh and try again." };
  const added = (key: "assignee_ids" | "reviewer_ids") =>
    ((data[key] as string[] | undefined) ?? []).filter((x) => !(before?.[key] as string[] | undefined)?.includes(x));
  if ("assignee_ids" in data) await emailAssignees(id, added("assignee_ids"), me);
  if ("reviewer_ids" in data) await emailAssignees(id, added("reviewer_ids"), me, "reviewer");
  if ("assignee_ids" in data || "reviewer_ids" in data) await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setTaskField(id: string, field: "status" | "priority" | "stage", value: string | null) {
  if (field !== "status" && field !== "priority" && field !== "stage") return { error: "Can't change that field here" };
  // Only stage can be cleared.
  if (!value && field !== "stage") return { error: `Pick a ${field}` };
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").update({ [field]: value || null }).eq("id", id).select("id");
  if (error) return { error: error.message };
  // A blocked update changes no rows and returns no error, so say so instead of looking saved.
  if (!data?.length) return { error: "This change wasn't saved. You may not have access to this task any more; refresh and try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function moveTaskDate(id: string, field: "publish_date" | "deadline", date: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update({ [field]: date }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Removes a deleted task's uploads from storage. The task is already gone, so a problem here is
 * logged rather than shown, and if we can't tell whether the vault uses a file, the files stay.
 */
async function removeTaskFiles(taskId: string) {
  if (!storageConfigured()) return;
  try {
    const supabase = await createClient();
    const { data: inVault, error } = await supabase
      .from("client_files")
      .select("storage_key")
      .like("storage_key", `tasks/${taskId}/%`);
    if (error) throw new Error(error.message);
    const failed = await deleteTaskObjects(taskId, new Set(inVault.map((f) => f.storage_key as string)));
    if (failed) console.error(`Deleted task ${taskId}: ${failed} file(s) could not be removed from storage`);
  } catch (e) {
    console.error(`Deleted task ${taskId}: its files could not be removed from storage`, e);
  }
}

export async function deleteTask(id: string) {
  const supabase = await createClient();
  const { data: deleted, error } = await supabase.from("tasks").delete().eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!deleted?.length) return { error: "Your role can't delete this task" };
  await removeTaskFiles(deleted[0].id);
  revalidatePath("/", "layout");
  redirect("/tasks");
}

/** A client edits a post's caption (until it's scheduled). The database checks they can see the post. */
export async function clientUpdateCaption(id: string, caption: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("client_update_caption", { tid: id, body: caption.slice(0, 5000) });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883")
      return { error: "Caption editing needs a one-time database update: run supabase/migrations/0010_client_captions.sql." };
    return { error: error.message };
  }
  await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function clientDecideTask(id: string, decision: "approved" | "changes_requested") {
  const supabase = await createClient();
  const { error } = await supabase.rpc("client_decide_task", { tid: id, decision });
  if (error) return { error: error.message };
  await deliverPush();
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Columns a duplicate carries over. Status, stage, client visibility, the live link and history start fresh. */
const COPY_FIELDS = [
  "client_id", "internal", "category", "title", "description", "priority", "assignee_ids", "reviewer_ids",
  "deadline", "delivery_date", "publish_date", "shoot_date", "platforms", "content_type", "sizes", "tags",
  "campaign", "custom", "caption",
] as const;

/**
 * Makes a fresh copy of a task: its details, people and dates, plus its links and vault files.
 * Not copied: comments, deliverables and their reviews, uploaded attachments (each upload has one owner
 * in storage), the live link, and whether the client can see it. The copy starts as To do.
 */
export async function duplicateTask(id: string): Promise<{ ok: true; id: string } | { error: string }> {
  try {
    const me = await getMe();
    if (me.kind !== "team") return { error: "Only the team can duplicate tasks" };
    if (me.role && !me.role.create_tasks) return { error: "Your role can't create tasks" };
    const supabase = await createClient();
    const { data: src, error: readError } = await supabase.from("tasks").select(COPY_FIELDS.join(",")).eq("id", id).single();
    if (readError || !src) return { error: "This task no longer exists" };
    const row = src as unknown as Record<string, unknown>;
    const { data: copy, error } = await supabase
      .from("tasks")
      .insert({
        ...row,
        title: `${String(row.title ?? "").slice(0, 290)} (copy)`,
        status: "todo",
        client_visible: false,
        created_by: me.id,
      })
      .select("id")
      .single();
    if (error) return { error: error.message };

    // Links and vault files point at things that already exist, so the copy can share them.
    const [{ data: links }, { data: vault }, { data: vaultFolders }] = await Promise.all([
      supabase.from("task_files").select("name,url").eq("task_id", id).eq("kind", "link"),
      supabase.from("task_vault_links").select("file_id,section").eq("task_id", id),
      supabase.from("task_vault_folder_links").select("folder_id,section").eq("task_id", id),
    ]);
    if (links?.length)
      await supabase.from("task_files").insert(links.map((l) => ({ ...l, task_id: copy.id, kind: "link", created_by: me.id })));
    if (vault?.length)
      await supabase.from("task_vault_links").insert(vault.map((v) => ({ ...v, task_id: copy.id, created_by: me.id })));
    if (vaultFolders?.length)
      await supabase.from("task_vault_folder_links").insert(vaultFolders.map((v) => ({ ...v, task_id: copy.id, created_by: me.id })));

    await emailAssignees(copy.id, (row.assignee_ids as string[] | null) ?? [], me);
    await emailAssignees(copy.id, (row.reviewer_ids as string[] | null) ?? [], me, "reviewer");
    await deliverPush();
    revalidatePath("/", "layout");
    return { ok: true, id: copy.id };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
