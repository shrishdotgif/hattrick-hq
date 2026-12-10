"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMe } from "@/lib/auth";

export async function markNotificationsRead(ids?: string[]) {
  const me = await getMe();
  const supabase = await createClient();
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", me.id).is("read_at", null);
  if (ids?.length) q = q.in("id", ids);
  await q;
  revalidatePath("/", "layout");
}

export async function updateMyName(form: FormData) {
  const me = await getMe();
  const supabase = await createClient();
  const full_name = String(form.get("full_name") ?? "").trim();
  if (full_name) await supabase.from("profiles").update({ full_name }).eq("id", me.id);
  revalidatePath("/", "layout");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
