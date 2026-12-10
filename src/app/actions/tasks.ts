"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMe } from "@/lib/auth";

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
  revalidatePath("/", "layout");
  redirect(`/tasks/${task.id}`);
}

export async function updateTask(id: string, form: FormData) {
  const supabase = await createClient();
  const data = readTask(form);
  if ("title" in data && !data.title) return { error: "Title is required" };
  const { error } = await supabase.from("tasks").update(data).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setTaskField(id: string, field: "status" | "priority" | "assignee_id", value: string | null) {
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update({ [field]: value || null }).eq("id", id);
  if (error) return { error: error.message };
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
  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) return { error: error.message };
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
