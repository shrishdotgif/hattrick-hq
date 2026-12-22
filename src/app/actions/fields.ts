"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/auth";

// Workspace options and fields need "Manage workspace task fields"; a client's own ones also
// "Set up client fields". The database checks which applies to each row.
const requireFieldEditor = () => requirePerm("manage_fields", "setup_client_fields");
import { OPTION_COLORS } from "@/lib/constants";
import { BUILTIN_FIELDS, WORKFLOW_COLORS } from "@/lib/workflow";
import type { OptionKind, TaskFieldType } from "@/lib/types";

const KINDS: OptionKind[] = ["platform", "format", "size", "tag", "category", "campaign", "stage"];
const TYPES: TaskFieldType[] = ["text", "long_text", "number", "date", "select", "multi_select", "person", "people", "link", "checkbox"];
const NEEDS_MIGRATION = "Task fields need a one-time database update: run supabase/migrations/0005_task_fields.sql, 0006_internal_tasks.sql and 0007_client_fields.sql in the Supabase SQL Editor.";

const NEEDS_STAGES = "Stages need a one-time database update: run supabase/migrations/0020_creative_stages.sql in the Supabase SQL Editor.";

const clean = (s: string, max = 40) => s.replace(/\s+/g, " ").trim().slice(0, max);
const friendly = (e: { code?: string; message: string }) =>
  e.code === "42P01" || e.code === "PGRST205"
    ? NEEDS_MIGRATION
    : e.code === "23514" && e.message.includes("task_options_kind_check")
      ? NEEDS_STAGES
      : e.code === "23505"
      ? "That option already exists"
      : e.message;
const NOT_ALLOWED = "Your role can't change this";
const done = () => {
  revalidatePath("/", "layout");
  return { ok: true as const };
};

// ---------------------------------------------------------------------------
// Pick-list options
// ---------------------------------------------------------------------------

/** Add to a workspace list, or (with clientId) to one client's own list. */
export async function addOption(kind: OptionKind, rawLabel: string, clientId?: string | null) {
  await requireFieldEditor();
  const label = clean(rawLabel, kind === "campaign" ? 80 : 40);
  if (!KINDS.includes(kind)) return { error: "Unknown list" };
  if (kind === "campaign" && !clientId) return { error: "Campaigns belong to a client" };
  if (!label) return { error: "Type a name" };
  const supabase = await createClient();
  if (kind === "stage" && clientId) {
    const { data: shared } = await supabase.from("task_options").select("label").eq("kind", kind).is("client_id", null);
    if (shared?.some((o) => (o.label as string).toLowerCase() === label.toLowerCase()))
      return { error: `${label} is already a workspace stage. Switch it on above instead.` };
  }
  const { data: last } = await supabase.from("task_options").select("sort").eq("kind", kind).order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase
    .from("task_options")
    .insert({ kind, label, sort: (last?.sort ?? 0) + 1, client_id: clientId ?? null });
  if (error) return { error: friendly(error) };
  return done();
}

export async function renameOption(id: string, rawLabel: string) {
  await requireFieldEditor();
  const label = clean(rawLabel, 80);
  if (!label) return { error: "Type a name" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("task_options").update({ label }, { count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: NOT_ALLOWED };
  return done();
}

export async function setOptionColor(id: string, color: string | null) {
  await requireFieldEditor();
  if (color && !OPTION_COLORS[color]) return { error: "Unknown colour" };
  const supabase = await createClient();
  const { error, count } = await supabase.from("task_options").update({ color }, { count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: NOT_ALLOWED };
  return done();
}

export async function deleteOption(id: string) {
  await requireFieldEditor();
  const supabase = await createClient();
  const { error, count } = await supabase.from("task_options").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: NOT_ALLOWED };
  return done();
}

/** Save a list's new order (ids, top to bottom). */
export async function reorderOptions(ids: string[]) {
  await requireFieldEditor();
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

export async function addField(input: { name: string; type: TaskFieldType; options?: string[]; clientId?: string | null }) {
  await requireFieldEditor();
  const name = clean(input.name);
  if (!name) return { error: "Name the field" };
  if (!TYPES.includes(input.type)) return { error: "Pick a field type" };
  const options = input.type === "select" || input.type === "multi_select" ? cleanOptions(input.options ?? []) : [];
  if ((input.type === "select" || input.type === "multi_select") && !options.length) return { error: "Add at least one option" };
  const supabase = await createClient();
  const { data: last } = await supabase.from("task_fields").select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("task_fields").insert({ name, type: input.type, options, sort: (last?.sort ?? 0) + 1, client_id: input.clientId ?? null });
  if (error) return { error: friendly(error) };
  return done();
}

export async function updateField(id: string, input: { name?: string; options?: string[]; archived?: boolean }) {
  await requireFieldEditor();
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    patch.name = clean(input.name);
    if (!patch.name) return { error: "Name the field" };
  }
  if (input.options !== undefined) patch.options = cleanOptions(input.options);
  if (input.archived !== undefined) patch.archived = input.archived;
  const supabase = await createClient();
  const { error, count } = await supabase.from("task_fields").update(patch, { count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: NOT_ALLOWED };
  return done();
}

export async function reorderFields(ids: string[]) {
  await requireFieldEditor();
  const supabase = await createClient();
  const results = await Promise.all(ids.map((id, i) => supabase.from("task_fields").update({ sort: i + 1 }).eq("id", id)));
  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: friendly(failed.error) };
  return done();
}

/** Delete a field for good. Tasks stop showing its values. */
export async function deleteField(id: string) {
  await requireFieldEditor();
  const supabase = await createClient();
  const { error, count } = await supabase.from("task_fields").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: friendly(error) };
  if (!count) return { error: NOT_ALLOWED };
  return done();
}

// ---------------------------------------------------------------------------
// One client's setup
// ---------------------------------------------------------------------------

type SetupList = "hidden_builtins" | "hidden_options" | "hidden_fields";

/** Turn a built-in field, workspace option or workspace custom field on or off for one client. */
export async function setClientShows(clientId: string, list: SetupList, id: string, show: boolean) {
  const me = await requireFieldEditor();
  if (!["hidden_builtins", "hidden_options", "hidden_fields"].includes(list)) return { error: "Unknown setting" };
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from("client_field_setup")
    .select("hidden_builtins,hidden_options,hidden_fields")
    .eq("client_id", clientId)
    .maybeSingle();
  if (readError) return { error: friendly(readError) };
  const row = { hidden_builtins: [] as string[], hidden_options: [] as string[], hidden_fields: [] as string[], ...(current ?? {}) };
  const set = new Set(row[list]);
  if (show) set.delete(id);
  else set.add(id);
  const { error } = await supabase.from("client_field_setup").upsert({
    client_id: clientId,
    ...row,
    [list]: [...set],
    updated_at: new Date().toISOString(),
    updated_by: me.id,
  });
  if (error) return { error: error.code === "42501" ? "Your role can't set up this client's fields" : friendly(error) };
  return done();
}

/** Save the order one client's stages are shown in (option ids, first to last). */
export async function setStageOrder(clientId: string, ids: string[]) {
  const me = await requireFieldEditor();
  const supabase = await createClient();
  const { error } = await supabase
    .from("client_field_setup")
    .upsert({ client_id: clientId, stage_order: ids, updated_at: new Date().toISOString(), updated_by: me.id });
  if (error) {
    if (error.code === "42501") return { error: "Your role can't set up this client's fields" };
    return { error: error.code === "PGRST204" || error.code === "42703" ? NEEDS_STAGES : friendly(error) };
  }
  return done();
}

/** Back to the workspace setup: everything on again. The client's own options and fields stay. */
export async function resetClientSetup(clientId: string) {
  await requireFieldEditor();
  const supabase = await createClient();
  const { error } = await supabase.from("client_field_setup").delete().eq("client_id", clientId);
  if (error) return { error: friendly(error) };
  return done();
}

/** Copy what another client turned off, plus its own options and fields. */
export async function copyClientSetup(toClientId: string, fromClientId: string) {
  await requireFieldEditor();
  const supabase = await createClient();
  const { error } = await supabase.rpc("copy_client_field_setup", { from_client: fromClientId, to_client: toClientId });
  if (error) return { error: friendly(error) };
  return done();
}

// ---------------------------------------------------------------------------
// Statuses, priorities and built-in fields (workspace-wide, "Manage workspace task fields")
// ---------------------------------------------------------------------------

type WorkflowList = "status" | "priority";
const TABLE = { status: "task_statuses", priority: "task_priorities" } as const;
const NEEDS_WORKFLOW_MIGRATION =
  "Editing statuses and priorities needs a one-time database update: run supabase/migrations/0013_editable_statuses.sql in the Supabase SQL Editor.";
const workflowError = (e: { code?: string; message: string }, list: WorkflowList) =>
  e.code === "42P01" || e.code === "PGRST205"
    ? NEEDS_WORKFLOW_MIGRATION
    : e.code === "23503"
      ? `Some tasks still use this ${list}. Move them to another ${list} first, or hide it instead.`
      : e.code === "23505"
        ? `That ${list} already exists`
        : e.message;
const WORKFLOW_COLOR_KEYS = Object.keys(WORKFLOW_COLORS);
const isList = (l: string): l is WorkflowList => l === "status" || l === "priority";

export async function addWorkflowItem(list: WorkflowList, rawLabel: string, color = "gray") {
  await requirePerm("manage_fields");
  if (!isList(list)) return { error: "Unknown list" };
  const label = clean(rawLabel);
  if (!label) return { error: "Type a name" };
  const supabase = await createClient();
  const { data: all } = await supabase.from(TABLE[list]).select("label,sort");
  if (all?.some((r) => (r.label as string).toLowerCase() === label.toLowerCase())) return { error: `That ${list} already exists` };
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || list;
  const value = `${slug}_${Math.random().toString(36).slice(2, 7)}`;
  const sort = Math.max(0, ...(all ?? []).map((r) => (r.sort as number) ?? 0)) + 1;
  const { error } = await supabase
    .from(TABLE[list])
    .insert({ value, label, color: WORKFLOW_COLOR_KEYS.includes(color) ? color : "gray", sort });
  if (error) return { error: workflowError(error, list) };
  return done();
}

export async function updateWorkflowItem(list: WorkflowList, value: string, patch: { label?: string; color?: string; hidden?: boolean }) {
  await requirePerm("manage_fields");
  if (!isList(list)) return { error: "Unknown list" };
  const out: Record<string, unknown> = {};
  if (patch.label !== undefined) {
    out.label = clean(patch.label);
    if (!out.label) return { error: "Type a name" };
  }
  if (patch.color !== undefined) {
    if (!WORKFLOW_COLOR_KEYS.includes(patch.color)) return { error: "Unknown colour" };
    out.color = patch.color;
  }
  if (patch.hidden !== undefined) out.hidden = !!patch.hidden;
  if (!Object.keys(out).length) return { ok: true as const };
  const supabase = await createClient();
  const { data, error } = await supabase.from(TABLE[list]).update(out).eq("value", value).select("value");
  if (error) return { error: workflowError(error, list) };
  if (!data?.length) return { error: NOT_ALLOWED };
  return done();
}

/** Saves a new order: the values, top first. */
export async function reorderWorkflow(list: WorkflowList, values: string[]) {
  await requirePerm("manage_fields");
  if (!isList(list)) return { error: "Unknown list" };
  const supabase = await createClient();
  for (const [i, value] of values.entries()) {
    const { error } = await supabase.from(TABLE[list]).update({ sort: i + 1 }).eq("value", value);
    if (error) return { error: workflowError(error, list) };
  }
  return done();
}

/** Removes a status or priority you added. The database refuses while tasks still use it. */
export async function deleteWorkflowItem(list: WorkflowList, value: string) {
  await requirePerm("manage_fields");
  if (!isList(list)) return { error: "Unknown list" };
  const supabase = await createClient();
  const { data, error } = await supabase.from(TABLE[list]).delete().eq("value", value).select("value");
  if (error) return { error: workflowError(error, list) };
  if (!data?.length) return { error: NOT_ALLOWED };
  return done();
}

/** Renames a built-in field (blank puts the original name back) and turns optional ones on or off on every board. */
export async function updateBuiltinField(key: string, patch: { label?: string; hidden?: boolean }) {
  const me = await requirePerm("manage_fields");
  const field = BUILTIN_FIELDS.find((f) => f.key === key);
  if (!field) return { error: "Unknown field" };
  const supabase = await createClient();
  const { data: row, error: readError } = await supabase.from("workspace_field_setup").select("labels,hidden_builtins").maybeSingle();
  if (readError) return { error: workflowError(readError, "status") };
  const labels = { ...((row?.labels as Record<string, string> | null) ?? {}) };
  let hidden = [...((row?.hidden_builtins as string[] | null) ?? [])];
  if (patch.label !== undefined) {
    const label = clean(patch.label);
    if (!label || label === field.label) delete labels[key];
    else labels[key] = label;
  }
  if (patch.hidden !== undefined) {
    if (!field.optional) return { error: `${field.label} is always on` };
    hidden = patch.hidden ? [...new Set([...hidden, key])] : hidden.filter((k) => k !== key);
  }
  const { data, error } = await supabase
    .from("workspace_field_setup")
    .update({ labels, hidden_builtins: hidden, updated_at: new Date().toISOString(), updated_by: me.id })
    .eq("id", true)
    .select("id");
  if (error) return { error: workflowError(error, "status") };
  if (!data?.length) return { error: NOT_ALLOWED };
  return done();
}
