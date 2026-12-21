import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { mergeJobRoles } from "@/lib/constants";
import { canManageAnything, canReview, legacyRole, sortRoles, type BoolPerm, type Role } from "@/lib/permissions";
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

/** Current user's profile with their role, or redirect to /login. Cached per request. */
export const getMe = cache(async (): Promise<Profile> => {
  const id = await getUserId();
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("*, role:roles(*)").eq("id", id).single();
  let profile = data as Profile | null;
  if (error && !profile) {
    // Before the roles migration has run there is no roles table yet.
    const { data: plain } = await supabase.from("profiles").select("*").eq("id", id).single();
    profile = plain as Profile | null;
  }
  if (!profile) redirect("/login?error=no_profile");
  if (profile.kind === "team" && !profile.role) profile.role = legacyRole(profile.app_role);
  if (profile.kind !== "team") profile.role = null;
  return profile;
});

export async function requireTeam() {
  const me = await getMe();
  if (me.kind !== "team") redirect("/portal");
  return me;
}

/** Signed-in team member whose role allows any of these. */
export async function requirePerm(...perms: BoolPerm[]) {
  const me = await requireTeam();
  if (!perms.some((p) => me.role?.[p])) redirect("/");
  return me;
}

/** Anyone who can open Team & clients (people, clients or roles). */
export async function requireAdmin() {
  const me = await requireTeam();
  if (!canManageAnything(me.role)) redirect("/");
  return me;
}

/** All roles, Admin first. Empty before the roles migration has run. */
export const getRoles = cache(async (): Promise<Role[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("roles").select("*");
  return sortRoles((data ?? []) as Role[]);
});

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

/** Ids of team members whose role can review (the reviewer picker). Everyone before roles exist. */
export const getReviewerIds = cache(async (): Promise<string[]> => {
  const [roles, team] = await Promise.all([getRoles(), getTeam()]);
  if (!roles.length) return team.map((p) => p.id);
  const ok = new Set(roles.filter((r) => canReview(r)).map((r) => r.id));
  const builtin = new Map(roles.filter((r) => r.builtin).map((r) => [r.builtin, r.id]));
  return team.filter((p) => ok.has(p.role_id ?? builtin.get(p.app_role) ?? "")).map((p) => p.id);
});

/** Role names to offer on tasks and in filters (plus any already in use). */
export const getJobRoles = cache(async (): Promise<string[]> => {
  const [roles, team] = await Promise.all([getRoles(), getTeam()]);
  if (!roles.length) return mergeJobRoles(team.map((p) => p.job_role));
  const names = roles.map((r) => r.name);
  const seen = new Set(names.map((n) => n.toLowerCase()));
  for (const p of team) if (p.job_role && !seen.has(p.job_role.toLowerCase())) names.push(p.job_role);
  return names;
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
