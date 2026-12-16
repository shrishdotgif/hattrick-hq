import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { CONTENT_TYPES, PLATFORMS } from "@/lib/constants";
import type { OptionKind, TaskField, TaskOption } from "@/lib/types";

const DEFAULTS: Record<OptionKind, string[]> = {
  platform: PLATFORMS.filter((p) => p !== "Other"),
  format: CONTENT_TYPES.filter((p) => p !== "Other"),
  size: ["9:16", "4:5", "1:1", "16:9"],
  tag: [],
  category: ["Admin", "Finance", "Hiring", "Tools", "Marketing"],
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

/** Campaigns already used, per client, to suggest when typing one. */
export const getCampaigns = cache(async (): Promise<{ client_id: string; campaign: string }[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").select("client_id,campaign").not("campaign", "is", null).not("client_id", "is", null).limit(2000);
  if (error) return [];
  const seen = new Set<string>();
  const out: { client_id: string; campaign: string }[] = [];
  for (const r of (data ?? []) as { client_id: string; campaign: string }[]) {
    const k = `${r.client_id}|${r.campaign.toLowerCase()}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(r);
    }
  }
  return out.sort((a, b) => a.campaign.localeCompare(b.campaign));
});
