"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type SaveState = "idle" | "pending" | "saving" | "saved" | "error";

/** What a save reports: an error to show, or `skipped` when there was nothing new to send. */
export type SaveResult = { error?: string | null; skipped?: boolean } | void;

/**
 * Saves a moment after the last edit, one save at a time. An edit made while a save is
 * running is saved straight after it, so the newest value always lands last. Anything still
 * waiting is saved when the component goes away (closing the pop-up, moving to another page)
 * or the tab is closed.
 */
export function useAutoSave(save: () => Promise<SaveResult>, delay = 800) {
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const again = useRef(false);
  const savedOnce = useRef(false);

  const api = useMemo(() => {
    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    /** Saves now. Resolves false if the save failed. */
    const flush = async (): Promise<boolean> => {
      clear();
      if (running.current) {
        again.current = true;
        return true;
      }
      running.current = true;
      setState("saving");
      let r: SaveResult;
      try {
        r = await saveRef.current();
      } catch (e) {
        r = { error: e instanceof Error ? e.message : "Couldn't save. Check your connection and try again." };
      }
      running.current = false;
      if (again.current) {
        again.current = false;
        return flush();
      }
      if (r && r.error) {
        setError(r.error);
        setState("error");
        return false;
      }
      setError(null);
      if (r && r.skipped) {
        setState(savedOnce.current ? "saved" : "idle");
        return true;
      }
      savedOnce.current = true;
      setState("saved");
      return true;
    };
    const schedule = (ms = delay) => {
      clear();
      setState((s) => (s === "saving" ? s : "pending"));
      timer.current = setTimeout(() => void flush(), ms);
    };
    /** Drops a save that hasn't started yet, e.g. before deleting the task. */
    const cancel = () => {
      clear();
      setState(savedOnce.current ? "saved" : "idle");
    };
    /** True while an edit is waiting or being saved. */
    const busy = () => !!timer.current || running.current;
    return { flush, schedule, cancel, busy };
  }, [delay]);

  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!api.busy()) return;
      void api.flush();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      if (timer.current) void api.flush();
    };
  }, [api]);

  return { state, error, ...api };
}
