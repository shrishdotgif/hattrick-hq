"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getMe } from "@/lib/auth";
import { pushConfigured, sendOnePush } from "@/lib/push";
import { NOTIFY_CHANNELS, NOTIFY_EVENTS, type NotifyPrefs } from "@/lib/notify-prefs";

const NOT_SET_UP = "Notification settings need the 0009 database update first";

export async function saveNotifyPrefs(prefs: NotifyPrefs) {
  const me = await getMe();
  // Keep only known events and channels, as true/false.
  const clean: NotifyPrefs = {};
  for (const e of NOTIFY_EVENTS) {
    for (const c of NOTIFY_CHANNELS) {
      const v = prefs[e.key]?.[c.key];
      if (typeof v === "boolean") (clean[e.key] ??= {})[c.key] = v;
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ notify_prefs: clean }).eq("id", me.id);
  if (error) return { error: error.code === "PGRST204" ? NOT_SET_UP : error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Quiet pop-ups and push for some minutes, or until a time; null turns mute off. */
export async function setMute(until: string | null) {
  const me = await getMe();
  if (until !== null && Number.isNaN(Date.parse(until))) return { error: "Invalid time" };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ muted_until: until }).eq("id", me.id);
  if (error) return { error: error.code === "PGRST204" ? NOT_SET_UP : error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }, ua: string) {
  if (!/^https:\/\//.test(sub.endpoint) || !sub.p256dh || !sub.auth) return { error: "This browser gave an invalid push address" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_push_subscription", {
    ep: sub.endpoint,
    key_p256dh: sub.p256dh,
    key_auth: sub.auth,
    ua: ua.slice(0, 300),
  });
  if (error) return { error: error.code === "PGRST202" ? NOT_SET_UP : error.message };
  return { ok: true };
}

export async function removePushSubscription(endpoint: string) {
  const supabase = await createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return { ok: true };
}

/** Sends a test push to every browser where I turned push on. */
export async function sendTestPush() {
  const me = await getMe();
  const supabase = await createClient();
  const { data: subs, error } = await supabase.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", me.id);
  if (error) return { error: NOT_SET_UP };
  if (!subs?.length) return { error: "Push isn't on in any browser yet" };
  if (!pushConfigured()) return { error: "Push keys aren't set up on the server yet" };
  const payload = {
    title: "Push alerts are on",
    body: "You'll get Hattrick HQ alerts here.",
    url: me.kind === "client" ? "/portal/notifications" : "/notifications",
    tag: "test",
  };
  let sent = 0;
  for (const s of subs) {
    try {
      await sendOnePush(s, payload);
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await supabase.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
    }
  }
  return sent ? { ok: true, sent } : { error: "No browser accepted the test. Try turning push off and on again." };
}
