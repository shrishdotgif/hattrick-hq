"use client";

/** Chrome's install prompt, which it hands over once, shortly after the first page loads. */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let saved: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Called from the root layout, so the prompt is caught whichever page opens first. */
export function listenForInstallPrompt() {
  const onPrompt = (e: Event) => {
    e.preventDefault();
    saved = e as InstallPromptEvent;
    changed();
  };
  const onInstalled = () => {
    saved = null;
    changed();
  };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const canPromptInstall = () => saved !== null;

/** Shows Chrome's install dialog. It can only be used once per page load. */
export async function promptInstall() {
  const event = saved;
  if (!event) return false;
  saved = null;
  await event.prompt();
  const accepted = (await event.userChoice).outcome === "accepted";
  changed();
  return accepted;
}
