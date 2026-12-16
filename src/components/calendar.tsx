"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, parseISO, startOfMonth, startOfWeek,
} from "date-fns";
import { moveTaskDate } from "@/app/actions/tasks";
import { statusMeta } from "@/lib/constants";
import { DATE_FIELDS } from "@/lib/calendar";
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
  /** Internal & ops task: drawn striped purple, always placed by its deadline. */
  internal?: boolean;
  category?: string | null;
};

export function Calendar({
  tasks,
  month,
  field,
  linkBase,
  canDrag,
  showClient = true,
  fields = ["publish", "delivery", "deadline"],
}: {
  tasks: CalTask[];
  month: string; // yyyy-MM
  field: string;
  linkBase: string;
  canDrag: boolean;
  showClient?: boolean;
  fields?: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});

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
    const d = optimistic[t.id] ?? t.date;
    byDay.set(d, [...(byDay.get(d) ?? []), t]);
  }

  return (
    <div className={pending ? "opacity-70" : ""}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn-secondary !px-2.5" onClick={() => go({ m: format(addMonths(base, -1), "yyyy-MM") })} aria-label="Previous month">
          ‹
        </button>
        <button className="btn-secondary !px-2.5" onClick={() => go({ m: format(addMonths(base, 1), "yyyy-MM") })} aria-label="Next month">
          ›
        </button>
        <div className="min-w-36 text-lg font-semibold">{format(base, "MMMM yyyy")}</div>
        <button className="btn-ghost" onClick={() => go({ m: format(new Date(), "yyyy-MM") })}>
          Today
        </button>
        {fields.length > 1 && (
          <div className="ml-auto flex gap-1 rounded-lg bg-zinc-100 p-1 text-sm">
            {DATE_FIELDS.filter((f) => fields.includes(f.value)).map((f) => (
              <button
                key={f.value}
                onClick={() => go({ date: f.value })}
                className={`rounded-md px-3 py-1 font-medium ${field === f.value ? "bg-white shadow-sm" : "text-zinc-500"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="card overflow-hidden">
        <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <div key={d} className="px-2 py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day) => {
            const key = format(day, "yyyy-MM-dd");
            const items = byDay.get(key) ?? [];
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
                    const res = await moveTaskDate(id, moved?.internal ? "deadline" : column, key);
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
                className={`min-h-28 border-b border-r border-zinc-100 p-1.5 [&:nth-child(7n)]:border-r-0 ${
                  isSameMonth(day, base) ? "bg-white" : "bg-zinc-50/70"
                } ${over === key ? "bg-indigo-50" : ""}`}
              >
                <div
                  className={`mb-1 inline-grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs ${
                    isToday(day) ? "bg-zinc-900 font-semibold text-white" : isSameMonth(day, base) ? "text-zinc-700" : "text-zinc-400"
                  }`}
                >
                  {format(day, "d")}
                </div>
                <div className="space-y-1">
                  {items.map((t) => (
                    <Link
                      key={t.id}
                      href={`${linkBase}${t.id}`}
                      draggable={canDrag}
                      onDragStart={() => setDragId(t.id)}
                      onDragEnd={() => setDragId(null)}
                      title={`${t.internal ? `Internal${t.category ? ` · ${t.category}` : ""} · due` : t.client?.name ?? ""} · ${t.title} · ${statusMeta(t.status).label}`}
                      className={
                        t.internal
                          ? "block rounded-md border border-dashed border-violet-400 bg-[repeating-linear-gradient(45deg,#f5f3ff,#f5f3ff_5px,#ede9fe_5px,#ede9fe_10px)] px-1.5 py-1 text-[11px] leading-tight hover:border-violet-600"
                          : "block rounded-md border-l-[3px] bg-zinc-50 px-1.5 py-1 text-[11px] leading-tight hover:bg-zinc-100"
                      }
                      style={t.internal ? undefined : { borderLeftColor: t.client?.color ?? "#999" }}
                    >
                      <div className="truncate font-medium text-zinc-900">
                        {t.internal && <span aria-label="Internal">🔒 </span>}
                        {t.title}
                      </div>
                      <div className={`flex items-center gap-1 truncate ${t.internal ? "text-violet-700" : "text-zinc-500"}`}>
                        <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta(t.status).color.split(" ")[0]}`} />
                        {showClient && !t.internal && t.client?.logo_key && <ClientMark client={t.client} size={12} />}
                        {t.internal
                          ? t.category ?? "Internal"
                          : showClient && t.client
                            ? t.client.name
                            : [t.content_type, t.platforms.join(" + ")].filter(Boolean).join(" · ")}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {canDrag && <p className="mt-2 text-xs text-zinc-400">Drag a task to another day to reschedule it.</p>}
    </div>
  );
}
