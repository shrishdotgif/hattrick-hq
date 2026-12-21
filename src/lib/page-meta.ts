import "server-only";
import { cache } from "react";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getBranding } from "@/lib/branding";

/**
 * Tab title and link-preview tags for one page: the tab reads "<title> · <workspace name>"
 * (the template in the root layout), and Open Graph / Twitter tags carry the same text so a
 * pasted link or browser history entry shows the page, not just the app name.
 */
export async function pageMeta(title: string | null | undefined, fallback: string, description?: string): Promise<Metadata> {
  const { name } = await getBranding();
  const t = title?.trim() || fallback;
  const full = `${t} · ${name}`;
  return {
    title: t,
    ...(description ? { description } : {}),
    openGraph: { title: full, siteName: name, type: "website", ...(description ? { description } : {}) },
    twitter: { card: "summary", title: full },
  };
}

// Small lookups for titles only, through the signed-in person's own access (RLS):
// someone who can't see the item gets the generic title.
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export const taskTitle = cache(async (id: string) => {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("tasks").select("title").eq("id", id).maybeSingle();
  return (data?.title as string | undefined) ?? null;
});

export const assetTitle = cache(async (id: string) => {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("assets").select("title").eq("id", id).maybeSingle();
  return (data?.title as string | undefined) ?? null;
});

export const clientName = cache(async (id: string) => {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("clients").select("name").eq("id", id).maybeSingle();
  return (data?.name as string | undefined) ?? null;
});

export const opsTaskTitle = cache(async (id: string) => {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("ops_tasks").select("title").eq("id", id).maybeSingle();
  return (data?.title as string | undefined) ?? null;
});
