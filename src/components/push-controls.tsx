"use client";

import { useEffect, useState, useTransition } from "react";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push-client";
import { sendTestPush } from "@/app/actions/notify";

const DISMISS_KEY = "hq:push-prompt-dismissed";

function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    let live = true;
    getPushState().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, []);
  return [state, setState] as const;
}

function IosSteps() {
  return (
    <p className="text-sm text-zinc-600">
      On iPhone and iPad, push alerts only work from the Home Screen app: tap <strong>Share</strong>, then{" "}
      <strong>Add to Home Screen</strong>, open Hattrick HQ from there and turn push on in Settings.
    </p>
  );
}

/** Push on/off for this browser, with a test button. Used on the settings page. */
export function PushControls() {
  const [state, setState] = usePushState();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (state === null) return <p className="text-sm text-zinc-500">Checking this browser…</p>;
  if (state === "ios-needs-home-screen") return <IosSteps />;
  if (state === "unsupported") return <p className="text-sm text-zinc-600">This browser can&apos;t show push alerts.</p>;
  if (state === "no-keys") return <p className="text-sm text-zinc-600">Push alerts aren&apos;t set up on the server yet.</p>;
  if (state === "blocked")
    return (
      <p className="text-sm text-zinc-600">
        Notifications are blocked for this site. Allow them in the browser&apos;s site settings (the icon left of the address), then reload.
      </p>
    );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {state === "on" ? (
          <>
            <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-600/20">On in this browser</span>
            <button
              type="button"
              className="btn-secondary"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await sendTestPush();
                  setMsg(r.error ?? "Test sent. It should appear in a few seconds.");
                })
              }
            >
              Send a test
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await disablePush();
                  setState("off");
                  setMsg(null);
                })
              }
            >
              Turn off here
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await enablePush();
                setState(await getPushState());
                setMsg(r.error ?? null);
              })
            }
          >
            Turn on push alerts in this browser
          </button>
        )}
      </div>
      {msg && <p className="text-sm text-zinc-600">{msg}</p>}
      <p className="text-xs text-zinc-500">Push is per browser and device: turn it on on each computer or phone you use.</p>
    </div>
  );
}

/** A one-time nudge on the Notifications page to turn push on. */
export function PushPrompt({ settingsHref }: { settingsHref: string }) {
  const [state, setState] = usePushState();
  const [dismissed, setDismissed] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Hidden until the browser check is done, and for good once dismissed.
  const hidden = state === null || dismissed || localStorage.getItem(DISMISS_KEY) === "1";

  if (hidden || (state !== "off" && state !== "ios-needs-home-screen")) return null;
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  };
  return (
    <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
      <div className="flex-1 text-sm">
        <div className="font-medium">Get alerts even when Hattrick HQ is closed</div>
        {state === "ios-needs-home-screen" ? (
          <IosSteps />
        ) : (
          <p className="text-zinc-600">
            Push alerts for mentions, new tasks and client feedback. Choose which ones in{" "}
            <a href={settingsHref} className="font-medium text-brand-700 hover:underline">
              Settings
            </a>
            .
          </p>
        )}
        {error && <p className="mt-1 text-rose-700">{error}</p>}
      </div>
      <div className="flex gap-2">
        {state === "off" && (
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await enablePush();
                if (r.error) setError(r.error);
                else setState("on");
              })
            }
          >
            Turn on
          </button>
        )}
        <button type="button" className="btn-ghost" onClick={dismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}
