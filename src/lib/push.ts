import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createClient } from "@/lib/supabase/server";
import { plainBody } from "@/lib/mentions";

type Job = {
  notification_id: string;
  user_id: string;
  type: string;
  task_id: string | null;
  asset_id: string | null;
  message: string | null;
  recipient_kind: "team" | "client";
  task_title: string | null;
  actor_name: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
};

let configured: boolean | null = null;
/** Whether the push keys are set (and loads them once). */
export function pushConfigured() {
  return configure();
}
function configure() {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    console.warn("Push not sent: NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set");
    return (configured = false);
  }
  // Apple rejects pushes whose contact is missing; the site address works as one.
  setVapidDetails(process.env.VAPID_SUBJECT || process.env.NEXT_PUBLIC_SITE_URL || "mailto:hq@example.com", pub, priv);
  return (configured = true);
}

function text(j: Job) {
  const who = j.actor_name || "Someone";
  const task = j.task_title || "a task";
  switch (j.type) {
    case "mention":
      return { title: `${who} mentioned you on ${task}`, body: plainBody(j.message ?? "") };
    case "assigned":
      return { title: `New task for you: ${task}`, body: `Assigned by ${who}` };
    case "review_requested":
      return { title: `Review for you: ${task}`, body: `Asked by ${who}` };
    case "review_ready":
      return { title: `Ready for your review: ${task}`, body: `Sent by ${who}` };
    case "review_decision":
      return { title: j.message || `${who} reviewed ${task}`, body: `From ${who}` };
    case "client_comment":
      return { title: `${who} commented on ${task}`, body: plainBody(j.message ?? "") };
    case "client_files":
      return { title: `${who} added files to ${task}`, body: j.message ?? "" };
    case "client_decision":
      return { title: j.message || `${who} responded on ${task}`, body: `From ${who}` };
    default:
      return { title: `${who} updated ${task}`, body: "" };
  }
}

/**
 * Sends browser push for the notifications the signed-in person's last action created.
 * Call it after any action that can notify someone (comments, assignments, client decisions).
 * Never throws: push is a bonus on top of the in-app inbox.
 */
export async function deliverPush() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("claim_push_jobs");
    if (error) {
      // Before 0009 is run the function doesn't exist yet; nothing to push.
      if (error.code !== "PGRST202") console.error("Push: claim failed", error.message);
      return;
    }
    const jobs = (data ?? []) as Job[];
    if (!jobs.length || !configure()) return;
    await Promise.all(
      jobs.map(async (j) => {
        const { title, body } = text(j);
        const payload = JSON.stringify({
          title,
          body: body.slice(0, 180),
          url: `/n/${j.notification_id}`,
          tag: j.notification_id,
        });
        try {
          await sendNotification({ endpoint: j.endpoint, keys: { p256dh: j.p256dh, auth: j.auth } }, payload, {
            TTL: 60 * 60 * 24,
            urgency: "high",
          });
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await supabase.rpc("drop_push_subscription", { ep: j.endpoint });
          } else {
            console.error("Push send failed", status ?? e);
          }
        }
      }),
    );
  } catch (e) {
    console.error("Push failed", e);
  }
}

/** One push to one browser. Throws like web-push (statusCode 404/410 means the browser is gone). */
export async function sendOnePush(sub: { endpoint: string; p256dh: string; auth: string }, payload: object) {
  if (!configure()) throw new Error("Push keys aren't set up on the server yet");
  await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload));
}

/** Which of these people want an email about this kind of notification (everyone, before 0009 is run). */
export async function wantEmail(ids: string[], type: string) {
  if (!ids.length) return ids;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("filter_email_recipients", { uids: ids, ntype: type });
  if (error) return ids;
  return (data ?? []) as string[];
}
