import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { CONTENT_TYPES, PLATFORMS } from "@/lib/constants";
import type { ClientFieldSetup, OptionKind, TaskField, TaskOption } from "@/lib/types";

const DEFAULTS: Record<OptionKind, string[]> = {
  platform: PLATFORMS.filter((p) => p !== "Other"),
  format: CONTENT_TYPES.filter((p) => p !== "Other"),
  size: ["9:16", "4:5", "1:1", "16:9"],
  tag: [],
  category: ["Admin", "Finance", "Hiring", "Tools", "Marketing"],
  campaign: [],
  stage: [],
};

/** Pick-lists for task fields, in the order admins set. Built-in lists until the fields migration has run. */
export const getTaskOptions = cache(async (): Promise<TaskOption[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("task_options").select("*").order("sort").order("label");
  if (error) {
    return (Object.keys(DEFAULTS) as OptionKind[]).flatMap((kind) =>
      DEFAULTS[kind].map((label, i) => ({ id: `default-${kind}-${i}`, kind, label, color: null, sort: i })),
    );
  }
  return (data ?? []) as TaskOption[];
});

/** Custom fields admins added, archived ones included (their values stay on tasks). */
export const getTaskFields = cache(async (): Promise<TaskField[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("task_fields").select("*").order("sort").order("created_at");
  if (error) return [];
  return (data ?? []) as TaskField[];
});

/** Each customised client's setup (what it turned off). Clients without one use the workspace setup. */
export const getClientSetups = cache(async (): Promise<ClientFieldSetup[]> => {
  const supabase = await createClient();
  const columns = "client_id,hidden_builtins,hidden_options,hidden_fields";
  const { data, error } = await supabase.from("client_field_setup").select(`${columns},stage_order`);
  if (!error) return (data ?? []) as ClientFieldSetup[];
  // Before the 0020 migration there is no stage order yet.
  const { data: plain } = await supabase.from("client_field_setup").select(columns);
  return (plain ?? []) as ClientFieldSetup[];
});

/** Options, custom fields and client setups, everything the task form and filters need. */
export async function getFieldConfig() {
  const [options, fields, setups] = await Promise.all([getTaskOptions(), getTaskFields(), getClientSetups()]);
  return { options, fields, setups };
}
