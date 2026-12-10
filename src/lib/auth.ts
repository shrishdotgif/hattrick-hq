import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Client, Profile } from "@/lib/types";

/** Current user's profile, or redirect to /login. Cached per request. */
export const getMe = cache(async (): Promise<Profile> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) redirect("/login?error=no_profile");
  return profile as Profile;
});

export async function requireTeam() {
  const me = await getMe();
  if (me.kind !== "team") redirect("/portal");
  return me;
}

export async function requireAdmin() {
  const me = await requireTeam();
  if (me.app_role !== "admin") redirect("/");
  return me;
}

/** Clients the current user may see (RLS does the filtering). */
export const getMyClients = cache(async (): Promise<Client[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("clients").select("*").eq("archived", false).order("name");
  return (data ?? []) as Client[];
});

/** Team members (for assignee pickers and mentions). */
export const getTeam = cache(async (): Promise<Profile[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("kind", "team").order("full_name");
  return (data ?? []) as Profile[];
});

export function displayName(p: Pick<Profile, "full_name" | "email"> | null | undefined) {
  if (!p) return "Hattrick team";
  return p.full_name || p.email.split("@")[0];
}
