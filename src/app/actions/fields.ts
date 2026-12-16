"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/auth";
import { OPTION_COLORS } from "@/lib/constants";
import type { OptionKind, TaskFieldType } from "@/lib/types";

const KINDS: OptionKind[] = ["platform", "format", "size", "tag", "category"];
const TYPES: TaskFieldType[] = ["text", "long_text", "number", "date", "select", "multi_select", "person", "people", "link", "checkbox"];
const NEEDS_MIGRATION = "Task fields need a one-time database update: run supabase/migrations/0005_task_fields.sql in the Supabase SQL Editor.";

const clean = (s: string, max = 40) => s.replace(/\s+/g, " ").trim().slice(0, max);
const friendly = (e: { code?: string; message: string }) =>
  e.code === "42P01" || e.code === "PGRST205"
    ? NEEDS_MIGRATION
    : e.code === "23505"
      ? "That option already exists"
      : e.message;
const done = () => {
  revalidatePath("/", "layout");
  return { ok: true as const };
};

// ---------------------------------------------------------------------------
// Pick-list options
// ---------------------------------------------------------------------------

export async function addOption(kind: OptionKind, rawLabel: string) {
  await requirePerm("manage_fields");
  const label = clean(rawLabel);
  if (!KINDS.includes(kind)) return { error: "Unknown list" };
  if (!label) return { error: "Type a name" };
  const supabase = await createClient();
  const { data: last } = await supabase.from("task_options").select("sort").eq("kind", kind).order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("task_options").insert({ kind, label, sort: (last?.sort ?? 0) + 1 });
  if (error) return { error: friendly(error) };
  return done();
}

export async function renameOption(id: string, rawLabel: string) {
  await requirePerm("manage_fields");
  const label = clean(rawLabel);
  if (!label) return { error: "Type a name" };
  const supabase = await createClient();
  const { error } = await supabase.from("task_options").update({ label }).eq("id", id);
  if (error) return { error: friendly(error) };
  return done();
}

export async function setOptionColor(id: string, color: string | null) {
  await requirePerm("manage_fields");
  if (color && !OPTION_COLORS[color]) return { error: "Unknown colour" };
  const supabase = await createClient();
  const { error } = await supabase.from("task_options").update({ color }).eq("id", id);
  if (error) return { error: friendly(error) };
  return done();
}

export async function deleteOption(id: string) {
  await requirePerm("manage_fields");
  const supabase = await createClient();
  const { error } = await supabase.from("task_options").delete().eq("id", id);
  if (error) return { error: friendly(error) };
  return done();
}

/** Save a list's new order (ids, top to bottom). */
export async function reorderOptions(ids: string[]) {
  await requirePerm("manage_fields");
  const supabase = await createClient();
  const results = await Promise.all(ids.map((id, i) => supabase.from("task_options").update({ sort: i + 1 }).eq("id", id)));
  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: friendly(failed.error) };
  return done();
}

// ---------------------------------------------------------------------------
// Custom fields
// ---------------------------------------------------------------------------

function cleanOptions(options: string[]) {
  const seen = new Set<string>();
  return options.map((o) => clean(o)).filter((o) => o && !seen.has(o.toLowerCase()) && seen.add(o.toLowerCase()));
}

export async function addField(input: { name: string; type: TaskFieldType; options?: string[] }) {
  await requirePerm("manage_fields");
  const name = clean(input.name);
  if (!name) return { error: "Name the field" };
  if (!TYPES.includes(input.type)) return { error: "Pick a field type" };
  const options = input.type === "select" || input.type === "multi_select" ? cleanOptions(input.options ?? []) : [];
  if ((input.type === "select" || input.type === "multi_select") && !options.length) return { error: "Add at least one option" };
  const supabase = await createClient();
  const { data: last } = await supabase.from("task_fields").select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("task_fields").insert({ name, type: input.type, options, sort: (last?.sort ?? 0) + 1 });
  if (error) return { error: friendly(error) };
  return done();
}

export async function updateField(id: string, input: { name?: string; options?: string[]; archived?: boolean }) {
  await requirePerm("manage_fields");
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    patch.name = clean(input.name);
    if (!patch.name) return { error: "Name the field" };
  }
  if (input.options !== undefined) patch.options = cleanOptions(input.options);
  if (input.archived !== undefined) patch.archived = input.archived;
  const supabase = await createClient();
  const { error } = await supabase.from("task_fields").update(patch).eq("id", id);
  if (error) return { error: friendly(error) };
  return done();
}

export async function reorderFields(ids: string[]) {
  await requirePerm("manage_fields");
  const supabase = await createClient();
  const results = await Promise.all(ids.map((id, i) => supabase.from("task_fields").update({ sort: i + 1 }).eq("id", id)));
  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: friendly(failed.error) };
  return done();
}

/** Delete a field for good. Tasks stop showing its values. */
export async function deleteField(id: string) {
  await requirePerm("manage_fields");
  const supabase = await createClient();
  const { error } = await supabase.from("task_fields").delete().eq("id", id);
  if (error) return { error: friendly(error) };
  return done();
}
