"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, parseISO, startOfMonth, startOfWeek,
} from "date-fns";
import { CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Eye, EyeOff, GripVertical, Lock } from "lucide-react";
import { moveTaskDate } from "@/app/actions/tasks";
import { updateOpsTask } from "@/app/actions/ops";
import { useWorkflow } from "./workflow-provider";
import { DATE_FIELDS } from "@/lib/calendar";
import { runAround, type CalendarDay } from "@/lib/calendar-days";
import { DAY_KINDS, DayMark, MarkDaysDialog, type MarkDraft } from "./calendar-days";
import { EmptyState } from "./empty-state";
import { ClientMark } from "./badges";

export type CalTask = {
  id: string;
  title: string;
  status: string;
  priority: string;
  platforms: string[];
  content_type: string | null;
  date: string; // yyyy-MM-dd for the chosen field
  client: { id: string; name: string; color: string; logo_key?: string | null } | null;
  /** Internal & ops tracker task: drawn dashed purple, placed by its due date, opens in the tracker. */
  internal?: boolean;
  category?: string | null;
};

/** Finished work: drawn faded and struck through, and left off when "Hide done" is on. */
const DONE_STATUSES = new Set(["done", "published"]);
export const isDoneTask = (t: Pick<CalTask, "status">) => DONE_STATUSES.has(t.status);
const HIDE_DONE_KEY = "calendar:hide-done";
const hideDoneListeners = new Set<() => void>();
function subscribeHideDone(listener: () => void) {
  hideDoneListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    hideDoneListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function Calendar({
  tasks,
  month,
  field,
  linkBase,
  canDrag,
  showClient = true,
  fields = ["publish", "deadline"],
  days: marked = [],
  canMarkDays = false,
}: {
  tasks: CalTask[];
  month: string; // yyyy-MM
  field: string;
  linkBase: string;
  canDrag: boolean;
  showClient?: boolean;
  fields?: string[];
  /** WFH days and public holidays. Main team calendar only: never pass these to a client's calendar. */
  days?: CalendarDay[];
  canMarkDays?: boolean;
}) {
  const { statusMeta } = useWorkflow();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});
  const hideDone = useSyncExternalStore(subscribeHideDone, () => localStorage.getItem(HIDE_DONE_KEY) === "1", () => false);
  function toggleHideDone() {
    localStorage.setItem(HIDE_DONE_KEY, hideDone ? "0" : "1");
    hideDoneListeners.forEach((l) => l());
  }
  const [markDraft, setMarkDraft] = useState<MarkDraft | null>(null);
  const marks = new Map(marked.map((d) => [d.day, d]));
  const editMark = (m: CalendarDay) =>
    canMarkDays ? () => setMarkDraft({ ...runAround(m.day, marks), kind: m.kind, note: m.note ?? "", editing: true }) : undefined;
  function newMark() {
    // Today when this month is open, otherwise the first of the month on screen.
    const day = format(isSameMonth(new Date(), base) ? new Date() : base, "yyyy-MM-dd");
    setMarkDraft({ from: day, to: day, kind: "holiday", note: "", editing: false });
  }
  const doneCount = tasks.filter(isDoneTask).length;

  const base = parseISO(`${month}-01`);
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(base), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(base), { weekStartsOn: 1 }),
  });
  const column = DATE_FIELDS.find((f) => f.value === field)?.column ?? "publish_date";

  function go(params: Record<string, string>) {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(params)) next.set(k, v);
    router.replace(`${pathname}?${next.toString()}`);
  }

  const byDay = new Map<string, CalTask[]>();
  for (const t of tasks) {
    if (hideDone && isDoneTask(t)) continue;
    const d = optimistic[t.id] ?? t.date;
    byDay.set(d, [...(byDay.get(d) ?? []), t]);
  }

  const visibleDays = days.filter((d) => isSameMonth(d, base));
  const agenda = visibleDays.filter((d) => {
    const key = format(d, "yyyy-MM-dd");
    return marks.has(key) || (byDay.get(key) ?? []).length > 0;
  });

  return (
    <div className={`transition-opacity ${pending ? "opacity-70" : ""}`}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-zinc-200 bg-white shadow-xs">
          <button className="grid h-8 w-8 place-items-center rounded-l-lg text-zinc-600 hover:bg-zinc-50" onClick={() => go({ m: format(addMonths(base, -1), "yyyy-MM") })} aria-label="Previous month">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button className="h-8 border-x border-zinc-200 px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50" onClick={() => go({ m: format(new Date(), "yyyy-MM") })}>
            Today
          </button>
          <button className="grid h-8 w-8 place-items-center rounded-r-lg text-zinc-600 hover:bg-zinc-50" onClick={() => go({ m: format(addMonths(base, 1), "yyyy-MM") })} aria-label="Next month">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="ml-1 text-lg font-semibold tracking-tight">{format(base, "MMMM yyyy")}</div>
        {canMarkDays && (
          <button
            type="button"
            onClick={newMark}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-700 shadow-xs transition hover:bg-zinc-50"
            title="Mark public holidays and work-from-home days for the team"
          >
            <CalendarPlus className="h-3.5 w-3.5" /> Mark days
          </button>
        )}
        <button
          onClick={toggleHideDone}
          aria-pressed={hideDone}
          className={`${canMarkDays ? "" : "ml-auto "}inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium shadow-xs transition ${
            hideDone ? "border-zinc-800 bg-zinc-800 text-white hover:bg-zinc-700" : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
          }`}
          title={hideDone ? "Show done and published tasks" : "Hide done and published tasks"}
        >
          {hideDone ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {hideDone ? `Done hidden${doneCount ? ` (${doneCount})` : ""}` : "Hide done"}
        </button>
        {fields.length > 1 && (
          <div className="seg w-full sm:w-auto">
            {DATE_FIELDS.filter((f) => fields.includes(f.value)).map((f) => (
              <button key={f.value} onClick={() => go({ date: f.value })} data-active={field === f.value} className="seg-item flex-1 sm:flex-none">
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Phones: agenda list of the month's days that have something on them */}
      <div className="md:hidden">
        {agenda.length === 0 ? (
          <div className="card">
            <EmptyState icon={CalendarDays} title="Nothing this month" compact>
              {hideDone && doneCount ? `Only done tasks have a date in ${format(base, "MMMM")}.` : `No tasks have a date in ${format(base, "MMMM")}.`}
            </EmptyState>
          </div>
        ) : (
          <ol className="space-y-3">
            {agenda.map((day) => {
              const key = format(day, "yyyy-MM-dd");
              const mark = marks.get(key);
              return (
                <li key={key} className="flex gap-3">
                  <div className={`w-12 shrink-0 rounded-lg py-1.5 text-center ${isToday(day) ? "bg-brand-600 text-white" : "bg-white text-zinc-900 ring-1 ring-zinc-200/80"}`}>
                    <div className={`text-[10px] font-semibold uppercase tracking-wide ${isToday(day) ? "text-brand-100" : "text-zinc-500"}`}>{format(day, "EEE")}</div>
                    <div className="text-lg font-semibold leading-tight tabular-nums">{format(day, "d")}</div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {mark && <DayMark mark={mark} wide onEdit={editMark(mark)} />}
                    {(byDay.get(key) ?? []).map((t) => {
                      const done = isDoneTask(t);
                      return (
                      <Link
                        key={t.id}
                        href={`${t.internal ? "/internal/" : linkBase}${t.id}`}
                        className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${done ? "border-zinc-200/60 bg-zinc-50 opacity-60" : "border-zinc-200/80 bg-white shadow-xs"}`}
                        style={{ borderLeft: `3px ${t.internal ? "dashed" : "solid"} ${done ? "#d4d4d8" : t.internal ? "#7c3aed" : t.client?.color ?? "#a1a1aa"}` }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className={`flex items-center gap-1.5 truncate text-sm font-medium ${done ? "text-zinc-500" : ""}`}>
                            {done ? (
                              <Check className="h-3 w-3 shrink-0 text-zinc-400" aria-label="Done" />
                            ) : (
                              t.internal && <Lock className="h-3 w-3 shrink-0 text-violet-600" aria-label="Internal" />
                            )}
                            <span className={`truncate ${done ? "line-through decoration-zinc-400" : ""}`}>{t.title}</span>
                          </div>
                          <div className={`truncate text-xs ${done ? "text-zinc-400" : t.internal ? "text-violet-700" : "text-zinc-500"}`}>
                            {t.internal
                              ? `Internal${t.category ? ` · ${t.category}` : ""} · due`
                              : [showClient && t.client ? t.client.name : null, t.content_type, t.platforms.join(" + ")].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                        <span className={`chip-dot !h-2 !w-2 ${statusMeta(t.status).dot}`} title={statusMeta(t.status).label} />
                      </Link>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Tablet and up: month grid */}
      <div className="card hidden overflow-hidden md:block">
        <div className="grid grid-cols-7 border-b border-zinc-200/80 bg-zinc-50/80 text-xs font-medium text-zinc-500">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <div key={d} className="px-3 py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = format(day, "yyyy-MM-dd");
            const items = byDay.get(key) ?? [];
            const mark = marks.get(key);
            const inMonth = isSameMonth(day, base);
            const weekend = day.getDay() === 0 || day.getDay() === 6;
            return (
              <div
                key={key}
                onDragOver={(e) => {
                  if (!canDrag || !dragId) return;
                  e.preventDefault();
                  setOver(key);
                }}
                onDragLeave={() => setOver((o) => (o === key ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  if (!dragId) return;
                  const id = dragId;
                  const moved = tasks.find((t) => t.id === id);
                  setDragId(null);
                  setOptimistic((o) => ({ ...o, [id]: key }));
                  start(async () => {
                    const res = moved?.internal ? await updateOpsTask(id, { due_date: key }) : await moveTaskDate(id, column, key);
                    if (res && "error" in res) {
                      setOptimistic((o) => {
                        const n = { ...o };
                        delete n[id];
                        return n;
                      });
                      alert(res.error);
                    }
                  });
                }}
                className={`min-h-32 min-w-0 border-b border-r border-zinc-100 p-1.5 transition-colors [&:nth-child(7n)]:border-r-0 [&:nth-last-child(-n+7)]:border-b-0 ${
                  over === key ? "bg-brand-50 ring-2 ring-inset ring-brand-300" : mark ? DAY_KINDS[mark.kind].cell : !inMonth ? "bg-zinc-50/80" : weekend ? "bg-zinc-50/40" : "bg-white"
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-1">
                  <div
                    className={`ml-0.5 inline-grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1 text-xs tabular-nums ${
                      isToday(day) ? "bg-brand-600 font-semibold text-white" : inMonth ? "font-medium text-zinc-700" : "text-zinc-400"
                    }`}
                  >
                    {format(day, "d")}
                  </div>
                  {mark && <DayMark mark={mark} onEdit={editMark(mark)} />}
                </div>
                <div className="space-y-1">
                  {items.map((t) => {
                    const done = isDoneTask(t);
                    return (
                    <Link
                      key={t.id}
                      href={`${t.internal ? "/internal/" : linkBase}${t.id}`}
                      draggable={canDrag}
                      onDragStart={() => setDragId(t.id)}
                      onDragEnd={() => setDragId(null)}
                      title={`${t.internal ? `Internal${t.category ? ` · ${t.category}` : ""} · due` : t.client?.name ?? ""} · ${t.title} · ${statusMeta(t.status).label}`}
                      className={`block rounded-md px-2 py-1 text-[11px] leading-tight transition hover:brightness-95 hover:shadow-xs ${
                        done
                          ? "bg-zinc-100 opacity-60 ring-1 ring-inset ring-zinc-200 hover:opacity-90"
                          : t.internal
                          ? "border border-dashed border-violet-300 bg-[repeating-linear-gradient(45deg,#f5f3ff,#f5f3ff_5px,#ede9fe_5px,#ede9fe_10px)] hover:border-violet-500"
                          : "ring-1 ring-inset ring-black/5"
                      } ${canDrag ? "cursor-grab active:cursor-grabbing" : ""} ${dragId === t.id ? "opacity-40" : ""}`}
                      style={done || t.internal ? undefined : { background: `${t.client?.color ?? "#a1a1aa"}14`, boxShadow: `inset 3px 0 0 ${t.client?.color ?? "#a1a1aa"}` }}
                    >
                      <div className={`flex items-center gap-1 truncate font-semibold ${done ? "text-zinc-500" : "text-zinc-900"}`}>
                        {done ? (
                          <Check className="h-2.5 w-2.5 shrink-0 text-zinc-400" aria-label="Done" />
                        ) : (
                          t.internal && <Lock className="h-2.5 w-2.5 shrink-0 text-violet-600" aria-label="Internal" />
                        )}
                        <span className={`truncate ${done ? "line-through decoration-zinc-400" : ""}`}>{t.title}</span>
                      </div>
                      <div className={`mt-0.5 flex items-center gap-1 truncate ${done ? "text-zinc-400" : t.internal ? "text-violet-700" : "text-zinc-500"}`}>
                        <span className={`chip-dot ${statusMeta(t.status).dot}`} />
                        {showClient && !t.internal && t.client?.logo_key && <ClientMark client={t.client} size={12} />}
                        <span className="truncate">
                          {t.internal
                            ? t.category ?? "Internal"
                            : showClient && t.client
                              ? t.client.name
                              : [t.content_type, t.platforms.join(" + ")].filter(Boolean).join(" · ") || statusMeta(t.status).label}
                        </span>
                      </div>
                    </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {canDrag && (
        <p className="mt-2.5 hidden items-center gap-1.5 text-xs text-zinc-400 md:flex">
          <GripVertical className="h-3.5 w-3.5" /> Drag a task to another day to reschedule it.
        </p>
      )}
      {markDraft && <MarkDaysDialog draft={markDraft} onClose={() => setMarkDraft(null)} />}
    </div>
  );
}
