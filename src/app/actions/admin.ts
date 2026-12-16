"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { sendEmail, siteUrl } from "@/lib/email";
import { JOB_ROLES, cleanJobRole } from "@/lib/constants";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Postgres / PostgREST codes for "the job_roles table doesn't exist yet". */
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);
const NEEDS_MIGRATION =
  "Custom roles need a one-time database update: run supabase/migrations/0003_custom_job_roles.sql in the Supabase SQL Editor.";

/**
 * Save a role to the shared list if it's new. Returns the stored spelling
 * (an existing role with different capitals wins) or an error.
 */
async function saveJobRole(supabase: Supabase, raw: string, meId: string): Promise<{ name: string } | { error: string }> {
  const name = cleanJobRole(raw);
  if (!name) return { error: "Enter a role name" };
  const builtIn = JOB_ROLES.find((r) => r.toLowerCase() === name.toLowerCase());
  if (builtIn) return { name: builtIn };
  const { data: existing, error: readError } = await supabase.from("job_roles").select("name").ilike("name", name.replace(/[\\%_]/g, "\\$&"));
  if (readError) return { error: MISSING_TABLE.has(readError.code) ? NEEDS_MIGRATION : readError.message };
  if (existing && existing.length) return { name: existing[0].name };
  const { error } = await supabase.from("job_roles").insert({ name, created_by: meId });
  if (error) return { error: MISSING_TABLE.has(error.code) ? NEEDS_MIGRATION : error.message };
  return { name };
}

export async function addJobRole(raw: string) {
  const me = await requireAdmin();
  const supabase = await createClient();
  const r = await saveJobRole(supabase, raw, me.id);
  if ("error" in r) return r;
  revalidatePath("/", "layout");
  return { ok: true, name: r.name };
}

/** Removes a custom role from the list. People and tasks that already have it keep it. */
export async function deleteJobRole(name: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("job_roles").delete().eq("name", name);
  if (error) return { error: MISSING_TABLE.has(error.code) ? NEEDS_MIGRATION : error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function createClientAccount(form: FormData) {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim();
  const color = String(form.get("color") ?? "#6366f1");
  if (!name) return { error: "Name is required" };
  const supabase = await createClient();
  const { error } = await supabase.from("clients").insert({ name, color });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateClientAccount(id: string, patch: { name?: string; color?: string; archived?: boolean }) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("clients").update(patch).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function inviteUser(form: FormData) {
  const me = await requireAdmin();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const kind = form.get("kind") === "client" ? "client" : "team";
  const app_role = kind === "client" ? "member" : String(form.get("app_role") ?? "member");
  if (!["admin", "manager", "member"].includes(app_role)) return { error: "Pick an access level" };
  let job_role = kind === "client" ? null : cleanJobRole(String(form.get("job_role") ?? "")) || null;
  const client_ids = form.getAll("client_ids").map(String).filter(Boolean);
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email" };
  if (kind === "client" && client_ids.length === 0) return { error: "Pick the client this person belongs to" };
  const supabase = await createClient();
  if (job_role && form.get("new_job_role") === "1") {
    const r = await saveJobRole(supabase, job_role, me.id);
    if ("error" in r) return r;
    job_role = r.name;
  }
  const { error } = await supabase
    .from("invites")
    .upsert({ email, kind, app_role, job_role, client_ids, invited_by: me.id });
  if (error) return { error: error.message };
  await sendEmail(
    [email],
    "You're invited to Hattrick HQ",
    `<p>You've been invited to Hattrick HQ.</p><p><a href="${siteUrl("/login")}">Sign in here</a>${
      kind === "team" ? " with your Google account" : " with this email address"
    }.</p>`,
  );
  // A new role shows up in task forms and filters too, so refresh everything.
  if (form.get("new_job_role") === "1") revalidatePath("/", "layout");
  else revalidatePath("/admin");
  return { ok: true };
}

export async function deleteInvite(email: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("invites").delete().eq("email", email);
  if (error) return { error: error.message };
  revalidatePath("/admin");
  return { ok: true };
}

export async function setMembership(clientId: string, userId: string, member: boolean) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = member
    ? await supabase.from("client_members").upsert({ client_id: clientId, user_id: userId })
    : await supabase.from("client_members").delete().eq("client_id", clientId).eq("user_id", userId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateProfile(userId: string, patch: { app_role?: string; job_role?: string | null }) {
  const me = await requireAdmin();
  if (userId === me.id && patch.app_role && patch.app_role !== "admin") {
    return { error: "You can't remove your own admin role" };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(patch).eq("id", userId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeUser(userId: string) {
  const me = await requireAdmin();
  if (userId === me.id) return { error: "You can't remove yourself" };
  const supabase = await createClient();
  // Removing all memberships revokes access to every client; the profile stays for history.
  const { error } = await supabase.from("client_members").delete().eq("user_id", userId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
