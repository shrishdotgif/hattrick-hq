"use client";

import { useEffect, useState, useTransition } from "react";
import { CalendarDays, House, Lock, PartyPopper, X } from "lucide-react";
import { markDays, unmarkDays } from "@/app/actions/calendar-days";
import { MAX_MARK_DAYS, MAX_NOTE, daysBetween, type CalendarDay, type CalendarDayKind } from "@/lib/calendar-days";

export const DAY_KINDS: Record<CalendarDayKind, { label: string; short: string; hint: string; icon: typeof House; chip: string; cell: string; text: string }> = {
  holiday: {
    label: "Public holiday", short: "Holiday", hint: "Office closed", icon: PartyPopper,
    chip: "bg-amber-100 text-amber-900", cell: "bg-amber-50/70", text: "text-amber-800",
  },
  wfh: {
    label: "Work from home", short: "WFH", hint: "Everyone works remotely", icon: House,
    chip: "bg-teal-100 text-teal-900", cell: "bg-teal-50/60", text: "text-teal-800",
  },
};

/** Legend entries next to the client colours. */
export function DayKindLegend() {
  return (Object.keys(DAY_KINDS) as CalendarDayKind[]).map((k) => {
    const { label, icon: Icon, text } = DAY_KINDS[k];
    return (
      <span key={k} className={`inline-flex items-center gap-1 text-xs font-medium ${text}`}>
        <Icon className="h-3 w-3" /> {label}
      </span>
    );
  });
}

/** A marked day's label: small beside the date in the month grid, full width in the phone list. Opens the form for people who can change it. */
export function DayMark({ mark, wide = false, onEdit }: { mark: CalendarDay; wide?: boolean; onEdit?: () => void }) {
  const k = DAY_KINDS[mark.kind];
  const Icon = k.icon;
  const full = mark.note ? `${k.label} · ${mark.note}` : k.label;
  const cls = `${k.chip} ${
    wide
      ? "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold"
      : "inline-flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
  }`;
  const body = (
    <>
      <Icon className={`shrink-0 ${wide ? "h-4 w-4" : "h-3 w-3"}`} aria-hidden />
      {wide ? (
        <span className="min-w-0 truncate">
          {mark.note && mark.kind === "holiday" ? mark.note : k.label}
          {mark.note && <span className="font-normal"> · {mark.kind === "holiday" ? k.label : mark.note}</span>}
        </span>
      ) : (
        <span className="truncate">{mark.kind === "holiday" ? mark.note ?? k.short : mark.note ? `${k.short} · ${mark.note}` : k.short}</span>
      )}
    </>
  );
  return onEdit ? (
    <button type="button" onClick={onEdit} title={`${full}. Click to change or remove`} aria-label={`${full}. Change or remove`} className={`${cls} transition hover:brightness-95`}>
      {body}
    </button>
  ) : (
    <span title={full} className={cls}>{body}</span>
  );
}

export type MarkDraft = { from: string; to: string; kind: CalendarDayKind; note: string; editing: boolean };

/** The Mark days form. Saving and removing act on exactly the dates shown. */
export function MarkDaysDialog({ draft, onClose }: { draft: MarkDraft; onClose: () => void }) {
  const [form, setForm] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const count = daysBetween(form.from, form.to)?.length ?? 0;
  const days = count === 1 ? "1 day" : `${count} days`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = (fn: () => Promise<{ error?: string } | { ok: boolean }>) =>
    start(async () => {
      const r = await fn();
      if ("error" in r && r.error) setError(r.error);
      else onClose();
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="mark-days-title"
        className="max-h-[94vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-2xl bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-pop ring-1 ring-zinc-900/5 sm:rounded-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => markDays(form));
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="mark-days-title" className="text-lg font-semibold">{draft.editing ? "Change marked days" : "Mark days on the calendar"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Type of day">
          {(Object.keys(DAY_KINDS) as CalendarDayKind[]).map((k) => {
            const { label, hint, icon: Icon, chip } = DAY_KINDS[k];
            return (
              <label
                key={k}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500 ${
                  form.kind === k ? "border-brand-500 bg-brand-50/50 ring-4 ring-brand-500/10" : "border-zinc-200 hover:border-zinc-300"
                }`}
              >
                <input type="radio" name="kind" className="sr-only" checked={form.kind === k} onChange={() => setForm({ ...form, kind: k })} />
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${chip}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-zinc-500">{hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="label" htmlFor="mark-from">From</label>
            <input
              id="mark-from"
              type="date"
              required
              className="input min-w-0"
              value={form.from}
              // Moving the start past the end takes the end along.
              onChange={(e) => setForm({ ...form, from: e.target.value, to: form.to < e.target.value ? e.target.value : form.to })}
            />
          </div>
          <div className="min-w-0">
            <label className="label" htmlFor="mark-to">To</label>
            <input id="mark-to" type="date" required min={form.from} className="input min-w-0" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="mark-note">Name or note (optional)</label>
          <input
            id="mark-note"
            className="input"
            maxLength={MAX_NOTE}
            placeholder={form.kind === "holiday" ? "e.g. Christmas" : "e.g. Office repairs"}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        </div>
        <div className="space-y-1.5 rounded-lg bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600">
          <p className="flex items-start gap-2">
            <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
            {draft.editing ? "Saving or removing affects only the dates above." : "A day that is already marked gets this mark instead."}
          </p>
          <p className="flex items-start gap-2">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
            Only team members whose role can see WFH and holidays will see this. Clients never do.
          </p>
        </div>
        {count === 0 && form.from && form.to && (
          <p className="text-sm text-rose-600">Pick a To date on or after the From date, up to {MAX_MARK_DAYS} days.</p>
        )}
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {draft.editing && (
            <button type="button" disabled={pending || !count} className="btn-danger mr-auto" onClick={() => run(() => unmarkDays(form.from, form.to))}>
              Remove {count ? days : ""}
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button disabled={pending || !count} className="btn">
            {draft.editing ? "Save" : "Mark"} {count ? days : "days"}
          </button>
        </div>
      </form>
    </div>
  );
}
