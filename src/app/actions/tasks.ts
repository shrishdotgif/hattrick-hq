"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMe, displayName } from "@/lib/auth";
import { sendEmail, siteUrl, escapeHtml } from "@/lib/email";
import { fmtDate } from "@/lib/dates";
import type { Profile } from "@/lib/types";

/** Email someone when a task is assigned to them (in-app notification is created by the database). */
async function emailAssignee(taskId: string, assigneeId: string | null | undefined, me: Profile) {
  if (!assigneeId || assigneeId === me.id) return;
  const supabase = await createClient();
  const [{ data: person }, { data: task }] = await Promise.all([
    supabase.from("profiles").select("email,full_name").eq("id", assigneeId).single(),
    supabase.from("tasks").select("title,priority,deadline,publish_date,client:clients(name)").eq("id", taskId).single(),
  ]);
  if (!person || !task) return;
  const client = (task.client as unknown as { name: string } | null)?.name ?? "";
  const details = [
    client && `Client: ${client}`,
    `Priority: ${task.priority}`,
    task.deadline && `Deadline: ${fmtDate(task.deadline, "EEE d MMM")}`,
    task.publish_date && `Publish: ${fmtDate(task.publish_date, "EEE d MMM")}`,
  ].filter(Boolean) as string[];
  await sendEmail(
    [person.email],
    `New task for you: ${task.title}${client ? ` (${client})` : ""}`,
    `<p><strong>${escapeHtml(displayName(me))}</strong> assigned you a task:</p>
     <p style="font-size:16px"><strong>${escapeHtml(task.title)}</strong></p>
     <p style="color:#555">${details.map(escapeHtml).join("<br>")}</p>
     <p><a href="${siteUrl(`/tasks/${taskId}`)}">Open in Hattrick HQ</a></p>`,
  );
}

const FIELDS = [
  "client_id", "title", "description", "status", "priority", "assignee_id", "job_role",
  "deadline", "delivery_date", "publish_date", "platform", "content_type", "caption",
] as const;

function readTask(form: FormData) {
  const out: Record<string, string | boolean | null> = {};
  for (const f of FIELDS) {
    if (!form.has(f)) continue;
    const v = String(form.get(f) ?? "").trim();
    out[f] = v === "" ? null : v;
  }
  if (form.has("client_visible_present")) out.client_visible = form.get("client_visible") === "on";
  return out;
}

export async function createTask(form: FormData) {
  const me = await getMe();
  const supabase = await createClient();
  const data = readTask(form);
  if (!data.title || !data.client_id) return { error: "Title and client are required" };
  const { data: task, error } = await supabase
    .from("tasks")
    .insert({ ...data, created_by: me.id })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await emailAssignee(task.id, data.assignee_id as string | null, me);
  revalidatePath("/", "layout");
  redirect(`/tasks/${task.id}`);
}

export async function updateTask(id: string, form: FormData) {
  const me = await getMe();
  const supabase = await createClient();
  const data = readTask(form);
  if ("title" in data && !data.title) return { error: "Title is required" };
  const { data: before } = await supabase.from("tasks").select("assignee_id").eq("id", id).single();
  const { error } = await supabase.from("tasks").update(data).eq("id", id);
  if (error) return { error: error.message };
  if ("assignee_id" in data && data.assignee_id !== before?.assignee_id) {
    await emailAssignee(id, data.assignee_id as string | null, me);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setTaskField(id: string, field: "status" | "priority" | "assignee_id", value: string | null) {
  const me = await getMe();
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update({ [field]: value || null }).eq("id", id);
  if (error) return { error: error.message };
  if (field === "assignee_id") await emailAssignee(id, value, me);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function moveTaskDate(id: string, field: "publish_date" | "delivery_date" | "deadline", date: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update({ [field]: date }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTask(id: string) {
  const supabase = await createClient();
  const { error, count } = await supabase.from("tasks").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Your role can't delete this task" };
  revalidatePath("/", "layout");
  redirect("/tasks");
}

export async function clientDecideTask(id: string, decision: "approved" | "changes_requested") {
  const supabase = await createClient();
  const { error } = await supabase.rpc("client_decide_task", { tid: id, decision });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
