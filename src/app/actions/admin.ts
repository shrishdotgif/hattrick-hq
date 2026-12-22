"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePerm } from "@/lib/auth";
import { sendEmail, siteUrl } from "@/lib/email";
import { deleteObject, signUpload, storageConfigured } from "@/lib/storage";
import { cleanJobRole } from "@/lib/constants";
import { DELETE_SCOPES, ROLE_FIELDS, type Role } from "@/lib/permissions";

/** Postgres / PostgREST codes for "the roles table doesn't exist yet". */
const MISSING_TABLE = new Set(["42P01", "42703", "PGRST200", "PGRST204", "PGRST205"]);
const NEEDS_MIGRATION =
  "Roles need a one-time database update: run supabase/migrations/0004_roles_permissions.sql in the Supabase SQL Editor.";
const friendly = (e: { code?: string; message: string }) =>
  e.code && MISSING_TABLE.has(e.code) ? NEEDS_MIGRATION : e.code === "23505" ? "A role with that name already exists" : e.message;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Make a role named `rawName` with the same access as `copyFromId`. */
async function insertRole(supabase: Supabase, rawName: string, copyFromId: string) {
  const name = cleanJobRole(rawName);
  if (!name) return { error: "Enter a role name" };
  const { data: base, error: readError } = await supabase.from("roles").select("*").eq("id", copyFromId).single();
  if (readError || !base) return { error: readError ? friendly(readError) : "Pick a role to copy access from" };
  const row: Record<string, unknown> = { name };
  for (const f of ROLE_FIELDS) row[f] = (base as Role)[f];
  const { data, error } = await supabase.from("roles").insert(row).select("id,name").single();
  if (error) return { error: friendly(error) };
  return { id: data.id as string, name: data.name as string };
}

export async function createClientAccount(form: FormData) {
  await requirePerm("manage_clients");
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
  await requirePerm("manage_clients");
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
  await requirePerm("manage_clients");
  if (!storageConfigured()) return { error: "File storage is not configured yet (see README: Cloudflare R2)" };
  if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(input.mime)) return { error: "Use a PNG, JPG, WebP, GIF or SVG image" };
  if (input.size > LOGO_MAX_BYTES) return { error: "Logo must be under 5 MB" };
  const ext = (input.filename.match(/\.([a-zA-Z0-9]{1,5})$/)?.[1] ?? "img").toLowerCase();
  const key = `clients/${clientId}/logo-${crypto.randomUUID()}.${ext}`;
  const url = await signUpload(key);
  return { url, key };
}

/** Saves the Edit client form: name, colour, logo and contact details. */
export async function saveClientDetails(clientId: string, form: FormData) {
  await requirePerm("manage_clients");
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
  const me = await requirePerm("manage_team");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const kind = form.get("kind") === "client" ? "client" : "team";
  const client_ids = form.getAll("client_ids").map(String).filter(Boolean);
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email" };
  if (kind === "client" && client_ids.length === 0) return { error: "Pick the client this person belongs to" };
  const supabase = await createClient();

  let role_id: string | null = null;
  let newRole = false;
  if (kind === "team") {
    const newName = String(form.get("new_role_name") ?? "").trim();
    if (newName) {
      if (!me.role?.manage_roles) return { error: "Your role can't create roles" };
      const r = await insertRole(supabase, newName, String(form.get("copy_from") ?? ""));
      if ("error" in r) return r;
      role_id = r.id;
      newRole = true;
    } else {
      role_id = String(form.get("role_id") ?? "") || null;
      if (!role_id) return { error: "Pick a role" };
    }
  }
  const { error } = await supabase
    .from("invites")
    .upsert({ email, kind, role_id, client_ids, invited_by: me.id });
  if (error) return { error: friendly(error) };
  await sendInviteEmail(email, kind);
  if (newRole) revalidatePath("/", "layout");
  else revalidatePath("/admin");
  return { ok: true };
}

async function sendInviteEmail(email: string, kind: string) {
  await sendEmail(
    [email],
    "You're invited to Hattrick HQ",
    `<p>You've been invited to Hattrick HQ.</p><p><a href="${siteUrl("/login")}">Sign in here</a>${
      kind === "team" ? " with your Google account" : " with this email address"
    }.</p>`,
  );
}

/** Change a pending invite's role or clients before they sign in. */
export async function updateInvite(email: string, patch: { role_id?: string; client_ids?: string[] }) {
  await requirePerm("manage_team");
  const supabase = await createClient();
  const { error } = await supabase.from("invites").update(patch).eq("email", email);
  if (error) return { error: friendly(error) };
  revalidatePath("/admin");
  return { ok: true };
}

export async function resendInvite(email: string) {
  await requirePerm("manage_team");
  const supabase = await createClient();
  const { data } = await supabase.from("invites").select("kind").eq("email", email).maybeSingle();
  if (!data) return { error: "That invite no longer exists" };
  await sendInviteEmail(email, data.kind);
  return { ok: true };
}

export async function deleteInvite(email: string) {
  await requirePerm("manage_team");
  const supabase = await createClient();
  const { error } = await supabase.from("invites").delete().eq("email", email);
  if (error) return { error: error.message };
  revalidatePath("/admin");
  return { ok: true };
}

export async function setMembership(clientId: string, userId: string, member: boolean) {
  await requirePerm("manage_team");
  const supabase = await createClient();
  const { error } = member
    ? await supabase.from("client_members").upsert({ client_id: clientId, user_id: userId })
    : await supabase.from("client_members").delete().eq("client_id", clientId).eq("user_id", userId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Give someone a different role. The database stops the last Admin being removed. */
export async function setPersonRole(userId: string, roleId: string) {
  await requirePerm("manage_team");
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ role_id: roleId }).eq("id", userId);
  if (error) return { error: friendly(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeUser(userId: string) {
  const me = await requirePerm("manage_team");
  if (userId === me.id) return { error: "You can't remove yourself" };
  const supabase = await createClient();
  // Removing all memberships revokes access to every client; the profile stays for history.
  const { error } = await supabase.from("client_members").delete().eq("user_id", userId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

export async function createRole(name: string, copyFromId: string) {
  await requirePerm("manage_roles");
  const supabase = await createClient();
  const r = await insertRole(supabase, name, copyFromId);
  if ("error" in r) return r;
  revalidatePath("/", "layout");
  return { ok: true, id: r.id };
}

export async function renameRole(id: string, raw: string) {
  await requirePerm("manage_roles");
  const name = cleanJobRole(raw);
  if (!name) return { error: "Enter a role name" };
  const supabase = await createClient();
  const { error } = await supabase.from("roles").update({ name }).eq("id", id);
  if (error) return { error: friendly(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

type PermValue = boolean | "any" | "own" | "none";

export async function setRolePermission(id: string, key: (typeof ROLE_FIELDS)[number], value: PermValue) {
  await requirePerm("manage_roles");
  if (!ROLE_FIELDS.includes(key)) return { error: "Unknown permission" };
  if (key === "delete_tasks" ? !DELETE_SCOPES.some((d) => d.value === value) : typeof value !== "boolean") {
    return { error: "Invalid value" };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("roles").update({ [key]: value }).eq("id", id);
  if (error && (key === "see_calendar_days" || key === "mark_calendar_days") && MISSING_TABLE.has(error.code)) {
    return { error: "WFH and holidays need a one-time database update: run supabase/migrations/0018_calendar_days.sql in the Supabase SQL Editor." };
  }
  if (error) return { error: friendly(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Delete a role, moving its people, invites and tasks to another role first. */
export async function deleteRole(id: string, moveTo: string) {
  await requirePerm("manage_roles");
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_role", { rid: id, move_to: moveTo });
  if (error) return { error: friendly(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
