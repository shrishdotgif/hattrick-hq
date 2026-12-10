"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { sendEmail, siteUrl } from "@/lib/email";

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
  const job_role = kind === "client" ? null : String(form.get("job_role") ?? "") || null;
  const client_ids = form.getAll("client_ids").map(String).filter(Boolean);
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email" };
  if (kind === "client" && client_ids.length === 0) return { error: "Pick the client this person belongs to" };
  const supabase = await createClient();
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
  revalidatePath("/admin");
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
