"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { sendEmail, siteUrl } from "@/lib/email";
import { deleteObject, signUpload, storageConfigured } from "@/lib/storage";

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

const LOGO_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const clean = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;

/** A signed link the browser uses to upload a new client logo straight to storage. */
export async function requestClientLogoUpload(clientId: string, input: { filename: string; mime: string; size: number }) {
  await requireAdmin();
  if (!storageConfigured()) return { error: "File storage is not configured yet (see README: Cloudflare R2)" };
  if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(input.mime)) return { error: "Use a PNG, JPG, WebP, GIF or SVG image" };
  if (input.size > LOGO_MAX_BYTES) return { error: "Logo must be under 5 MB" };
  const ext = (input.filename.match(/\.([a-zA-Z0-9]{1,5})$/)?.[1] ?? "img").toLowerCase();
  const key = `clients/${clientId}/logo-${crypto.randomUUID()}.${ext}`;
  const url = await signUpload(key, input.mime);
  return { url, key };
}

/** Saves the Edit client form: name, colour, logo and contact details. */
export async function saveClientDetails(clientId: string, form: FormData) {
  await requireAdmin();
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Name is required" };
  const color = String(form.get("color") ?? "");
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: "Pick a colour" };
  const contact_email = clean(form.get("contact_email"));
  if (contact_email && !/^\S+@\S+\.\S+$/.test(contact_email)) return { error: "Enter a valid contact email" };
  let website = clean(form.get("website"));
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;

  const supabase = await createClient();
  const { data: current } = await supabase.from("clients").select("logo_key").eq("id", clientId).maybeSingle();
  if (!current) return { error: "Client not found" };

  // "keep" leaves the logo as it is, "" removes it, anything else is a freshly uploaded file.
  const logo = String(form.get("logo_key") ?? "keep");
  let logo_key: string | null = current.logo_key;
  if (logo !== "keep") {
    if (logo && !logo.startsWith(`clients/${clientId}/logo-`)) return { error: "Invalid logo upload" };
    logo_key = logo || null;
  }

  const { error } = await supabase
    .from("clients")
    .update({ name, color, logo_key, contact_name: clean(form.get("contact_name")), contact_email, website })
    .eq("id", clientId);
  if (error) return { error: error.message };
  // Tidy up the old logo file; not worth failing the save over.
  if (current.logo_key && current.logo_key !== logo_key) {
    await deleteObject(current.logo_key).catch(() => {});
  }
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
