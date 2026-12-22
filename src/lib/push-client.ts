"use client";

import { savePushSubscription, removePushSubscription } from "@/app/actions/notify";

export type PushState =
  | "unsupported" // this browser can't do web push
  | "ios-needs-home-screen" // iPhone/iPad Safari: add to Home Screen first
  | "no-keys" // the server isn't set up yet
  | "blocked" // the person said no; only browser settings can undo it
  | "off"
  | "on";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function registerWorker() {
  if (!("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export async function getPushState(): Promise<PushState> {
  if (typeof window === "undefined") return "unsupported";
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) return isIOS() && !isStandalone() ? "ios-needs-home-screen" : "unsupported";
  if (!VAPID) return "no-keys";
  if (Notification.permission === "denied") return "blocked";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Asks for permission (must run from a click) and saves this browser for push. */
export async function enablePush(): Promise<{ ok?: true; error?: string }> {
  if (!VAPID) return { error: "Push keys aren't set up yet" };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { error: "Notifications were not allowed in this browser" };
  const reg = await registerWorker();
  if (!reg) return { error: "This browser can't do push alerts" };
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) }));
  const json = sub.toJSON();
  const res = await savePushSubscription(
    { endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
    navigator.userAgent,
  );
  return res.error ? { error: res.error } : { ok: true };
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await removePushSubscription(sub.endpoint);
  await sub.unsubscribe();
}
