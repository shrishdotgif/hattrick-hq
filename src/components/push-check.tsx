"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { pushDeviceStatus, sendTestPushHere } from "@/app/actions/notify";
import { disablePush, enablePush } from "@/lib/push-client";

type Row = { label: string; value: string; ok: boolean | null };

/** A step-by-step check of push in this browser, to find where alerts get lost. */
export function PushCheck() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = useCallback(async () => {
    const out: Row[] = [];
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    out.push({ label: "Browser supports push", value: supported ? "Yes" : "No", ok: supported });
    if (!supported) return { out, ep: null };
    const perm = Notification.permission;
    out.push({
      label: "Site permission",
      value: perm === "granted" ? "Allowed" : perm === "denied" ? "Blocked" : "Not asked yet",
      ok: perm === "granted",
    });
    const reg = await navigator.serviceWorker.getRegistration("/");
    out.push({
      label: "Background worker",
      value: reg?.active ? "Running" : reg ? "Installing" : "Not installed",
      ok: !!reg?.active,
    });
    const sub = await reg?.pushManager.getSubscription();
    out.push({ label: "Push address in this browser", value: sub ? new URL(sub.endpoint).host : "None", ok: !!sub });
    const st = await pushDeviceStatus(sub?.endpoint ?? null);
    if ("error" in st) out.push({ label: "Saved on your account", value: st.error ?? "", ok: false });
    else {
      out.push({ label: "Saved on your account", value: st.savedHere ? "Yes" : "No", ok: st.savedHere });
      out.push({ label: "Server push keys", value: st.serverKeys ? "Set" : "Missing", ok: st.serverKeys });
      out.push({ label: "Browsers with push on (all yours)", value: String(st.devices), ok: null });
    }
    return { out, ep: sub?.endpoint ?? null };
  }, []);

  const refresh = useCallback(() => {
    run().then(({ out, ep }) => {
      setRows(out);
      setEndpoint(ep);
    });
  }, [run]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-zinc-600">Not getting alerts? Check this browser</summary>
      <div className="mt-3 space-y-3">
        {!rows ? (
          <p className="text-zinc-500">Checking…</p>
        ) : (
          <ul className="space-y-1">
            {rows.map((r) => (
              <li key={r.label} className="flex justify-between gap-4">
                <span>
                  {r.ok === null ? "•" : r.ok ? "✓" : "✗"} {r.label}
                </span>
                <span className={r.ok === false ? "text-red-700" : "text-zinc-600"}>{r.value}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if (Notification.permission !== "granted") return setMsg("Allow notifications for this site first.");
                const reg = await navigator.serviceWorker.getRegistration("/");
                if (!reg) return setMsg("The background worker isn't installed. Click “Reset push in this browser”.");
                await reg.showNotification("Hattrick HQ local test", { body: "Shown by this computer, without the internet.", tag: "local-test" });
                setMsg("Local alert sent. If nothing appeared, your computer or browser is hiding alerts (see the tips below).");
              })
            }
          >
            1. Show an alert on this computer
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={pending || !endpoint}
            onClick={() =>
              start(async () => {
                const r = await sendTestPushHere(endpoint!);
                setMsg(r.error ?? "Push sent through the internet. It should appear within a few seconds.");
              })
            }
          >
            2. Send a push to this browser
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await disablePush().catch(() => {});
                const r = await enablePush();
                setMsg(r.error ?? "Push was reset and saved for this browser.");
                refresh();
              })
            }
          >
            Reset push in this browser
          </button>
        </div>
        {msg && <p className="text-zinc-700">{msg}</p>}
        <div className="text-xs text-zinc-500">
          <p>
            If test 1 shows nothing, the computer is hiding alerts. On Windows: Settings → System → Notifications → turn on
            Notifications and Google Chrome, and turn off Do not disturb / Focus. In Chrome: chrome://settings/content/notifications
            → this site under Allowed. On Mac: System Settings → Notifications → Google Chrome → Allow.
          </p>
          <p className="mt-1">If test 1 works but test 2 doesn&apos;t, click Reset push in this browser and try test 2 again.</p>
        </div>
      </div>
    </details>
  );
}
