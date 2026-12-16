import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { mergeJobRoles } from "@/lib/constants";
import type { Client, Profile } from "@/lib/types";

/**
 * Signed-in user's id, read from the verified sign-in token. With Supabase's
 * signing keys this is checked locally, so it costs no network round trip.
 */
export const getUserId = cache(async (): Promise<string> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/login");
  return id;
});

/** Current user's profile, or redirect to /login. Cached per request. */
export const getMe = cache(async (): Promise<Profile> => {
  const id = await getUserId();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", id).single();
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

/** Custom roles admins added (empty if the job_roles migration hasn't run yet). */
export const getCustomJobRoles = cache(async (): Promise<string[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("job_roles").select("name").order("name");
  return (data ?? []).map((r: { name: string }) => r.name);
});

/** Every internal role to offer in pickers: built-in, custom, and any already in use. */
export const getJobRoles = cache(async (): Promise<string[]> => {
  const [custom, team] = await Promise.all([getCustomJobRoles(), getTeam()]);
  return mergeJobRoles([...custom, ...team.map((p) => p.job_role)]);
});

export function displayName(p: Pick<Profile, "full_name" | "email"> | null | undefined) {
  if (!p) return "Hattrick team";
  return p.full_name || p.email.split("@")[0];
}

/** Unread notification count for the signed-in user. */
export const getUnreadCount = cache(async (): Promise<number> => {
  const id = await getUserId();
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", id)
    .is("read_at", null);
  return count ?? 0;
});
