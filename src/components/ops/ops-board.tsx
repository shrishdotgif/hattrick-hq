"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ListChecks, MessageSquare } from "lucide-react";
import { updateOpsTask } from "@/app/actions/ops";
import { checklistProgress, OPS_STATUSES, peopleOf, type OpsStatus, type OpsTask } from "@/lib/ops";
import { priorityMeta } from "@/lib/constants";
import type { Profile } from "@/lib/types";
import { PriorityBars } from "@/components/badges";
import { DueChip, PeopleStack } from "./ops-bits";

type Row = OpsTask & { comment_count: number };
type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;

/** Kanban by status. Drag a card to another column, or use the menu on touch screens. */
export function OpsBoard({ tasks, people }: { tasks: Row[]; people: Person[] }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [moved, setMoved] = useState<Record<string, OpsStatus>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<OpsStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(people.map((p) => [p.id, p]));
  const statusOf = (t: Row) => moved[t.id] ?? t.status;

  function move(id: string, to: OpsStatus) {
    const t = tasks.find((x) => x.id === id);
    if (!t || statusOf(t) === to) return;
    setMoved((m) => ({ ...m, [id]: to }));
    setError(null);
    start(async () => {
      const res = await updateOpsTask(id, { status: to });
      if ("error" in res) {
        setError(res.error);
        setMoved((m) => ({ ...m, [id]: t.status }));
      } else router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {OPS_STATUSES.map((col) => {
          const rows = tasks.filter((t) => statusOf(t) === col.value);
          return (
            <div
              key={col.value}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(col.value);
              }}
              onDragLeave={() => setOver((o) => (o === col.value ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain") || dragId;
                if (id) move(id, col.value);
                setDragId(null);
              }}
              className={`flex min-h-40 flex-col rounded-2xl border p-2.5 transition ${
                over === col.value ? "border-violet-300 bg-violet-50/60" : "border-zinc-200/80 bg-zinc-50/70"
              }`}
            >
              <div className="mb-2 flex items-center gap-2 px-1.5 pt-0.5">
                <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                <span className="text-sm font-semibold text-zinc-800">{col.label}</span>
                <span className="count">{rows.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-2">
                {rows.map((t) => {
                  const prog = checklistProgress(t);
                  const pm = priorityMeta(t.priority);
                  return (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", t.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(t.id);
                      }}
                      onDragEnd={() => setDragId(null)}
                      className={`rounded-xl border border-zinc-200/80 bg-white p-3 shadow-xs transition hover:border-zinc-300 ${dragId === t.id ? "opacity-50" : ""}`}
                    >
                      <Link href={`/internal/${t.id}`} className="block text-sm font-medium leading-snug text-zinc-900 hover:text-violet-700">
                        {t.title}
                      </Link>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        {t.category && <span className="rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700">{t.category}</span>}
                        {(t.priority === "urgent" || t.priority === "high") && (
                          <span className={t.priority === "urgent" ? "text-rose-600" : "text-orange-500"} title={`${pm.label} priority`}>
                            <PriorityBars bars={pm.bars} />
                          </span>
                        )}
                        {prog.total > 0 && (
                          <span className={`inline-flex items-center gap-1 ${prog.done === prog.total ? "text-emerald-600" : ""}`}>
                            <ListChecks className="h-3.5 w-3.5" /> {prog.done}/{prog.total}
                          </span>
                        )}
                        {t.comment_count > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3.5 w-3.5" /> {t.comment_count}
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <DueChip task={{ ...t, status: statusOf(t) }} />
                        <span className="ml-auto flex items-center gap-2">
                          <PeopleStack ids={peopleOf(t)} people={byId} size={20} />
                          {/* Touch screens can't drag: a small menu moves the card instead. */}
                          <select
                            value={statusOf(t)}
                            onChange={(e) => move(t.id, e.target.value as OpsStatus)}
                            className="rounded-md border-0 bg-transparent py-0 pl-0 pr-5 text-xs text-zinc-400 md:hidden"
                            aria-label="Move to"
                          >
                            {OPS_STATUSES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </span>
                      </div>
                    </div>
                  );
                })}
                {!rows.length && <p className="px-1.5 py-6 text-center text-xs text-zinc-400">Drop tasks here</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
