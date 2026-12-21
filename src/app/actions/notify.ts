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

/** For the push check panel: is this browser's push address saved for me, and how many browsers do I have? */
export async function pushDeviceStatus(endpoint: string | null) {
  const me = await getMe();
  const supabase = await createClient();
  const { data, error } = await supabase.from("push_subscriptions").select("endpoint").eq("user_id", me.id);
  if (error) return { error: NOT_SET_UP };
  const list = (data ?? []).map((r) => r.endpoint as string);
  return { ok: true, savedHere: !!endpoint && list.includes(endpoint), devices: list.length, serverKeys: pushConfigured() };
}

/** Sends a test push to this browser only, and reports what the push service answered. */
export async function sendTestPushHere(endpoint: string) {
  const me = await getMe();
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth")
    .eq("user_id", me.id)
    .eq("endpoint", endpoint)
    .maybeSingle();
  if (!s) return { error: "This browser isn't saved for push on your account. Click “Reset push in this browser”." };
  if (!pushConfigured()) return { error: "Push keys aren't set up on the server yet" };
  try {
    await sendOnePush(s, {
      title: "Hattrick HQ test",
      body: "If you can read this, push works in this browser.",
      url: me.kind === "client" ? "/portal/notifications" : "/notifications",
      tag: "test",
    });
    return { ok: true };
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
    return { error: `The push service refused it (${status ?? "network error"}). Click “Reset push in this browser”.` };
  }
}
