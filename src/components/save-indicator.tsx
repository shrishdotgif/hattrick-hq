"use client";

import { AlertCircle, Check, Loader2 } from "lucide-react";
import type { SaveState } from "@/lib/use-auto-save";

/** A quiet "Saving… / Saved" line for auto-saved edits, with a retry when a save fails. */
export function SaveIndicator({
  state,
  error,
  onRetry,
  note,
  className = "",
}: {
  state: SaveState;
  error?: string | null;
  onRetry?: () => void;
  /** A one-off message, e.g. "Status set to Approved". */
  note?: string | null;
  className?: string;
}) {
  const base = `inline-flex min-w-0 items-center gap-1 text-xs ${className}`;
  if (state === "error")
    return (
      <span role="alert" className={`${base} font-medium text-rose-600`}>
        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate" title={error ?? undefined}>
          Not saved{error ? `: ${error}` : ""}
        </span>
        {onRetry && (
          <button type="button" onClick={onRetry} className="shrink-0 underline underline-offset-2 hover:text-rose-700">
            Retry
          </button>
        )}
      </span>
    );
  if (state === "saving" || state === "pending")
    return (
      <span aria-live="polite" className={`${base} text-zinc-400`}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
      </span>
    );
  if (note)
    return (
      <span aria-live="polite" className={`${base} font-medium text-emerald-600`}>
        <Check className="h-3.5 w-3.5" /> {note}
      </span>
    );
  if (state === "saved")
    return (
      <span aria-live="polite" className={`${base} text-zinc-400`}>
        <Check className="h-3.5 w-3.5" /> Saved
      </span>
    );
  return <span aria-live="polite" className={base} />;
}
