"use client";

import { useState, useSyncExternalStore } from "react";
import { Smartphone } from "lucide-react";
import { isIOS, isStandalone } from "@/lib/push-client";
import { canPromptInstall, promptInstall, subscribeInstall } from "@/lib/install";

type Device = "installed" | "ios" | "android" | "computer";

function device(): Device {
  if (isStandalone()) return "installed";
  if (isIOS()) return "ios";
  return /Android/i.test(navigator.userAgent) ? "android" : "computer";
}

const never = () => () => {};

/** Settings card: how to put the app on this phone. Hidden inside the installed app. */
export function InstallApp({ name, iconUrl }: { name: string; iconUrl: string }) {
  const on = useSyncExternalStore<Device | null>(never, device, () => null);
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const [done, setDone] = useState(false);
  if (on === null || on === "installed") return null;

  return (
    <section className="card flex items-start gap-4 p-5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={iconUrl} alt="" className="h-14 w-14 shrink-0 rounded-2xl ring-1 ring-black/10" />
      <div className="min-w-0 flex-1 space-y-2">
        <h2 className="section-title">Get {name} on your phone</h2>
        {done ? (
          <p className="text-sm text-zinc-600">Installing. Look for {name} on your Home screen.</p>
        ) : on === "ios" ? (
          <p className="text-sm text-zinc-600">
            Tap <strong>Share</strong> in your browser, then <strong>Add to Home Screen</strong>. {name} opens full screen from its own icon.
          </p>
        ) : on === "android" && !canPrompt ? (
          <p className="text-sm text-zinc-600">
            Open the browser&apos;s <strong>⋮</strong> menu and tap <strong>Add to Home screen</strong> or <strong>Install app</strong>. {name} opens full
            screen from its own icon.
          </p>
        ) : on === "android" ? (
          <p className="text-sm text-zinc-600">It opens full screen from its own icon.</p>
        ) : (
          <p className="text-sm text-zinc-600">
            Open this site on your phone. On iPhone tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. On Android open the{" "}
            <strong>⋮</strong> menu, then <strong>Add to Home screen</strong>.
          </p>
        )}
        {on === "android" && canPrompt && !done && (
          <button type="button" className="btn" onClick={async () => setDone(await promptInstall())}>
            <Smartphone className="h-4 w-4" /> Install app
          </button>
        )}
      </div>
    </section>
  );
}
