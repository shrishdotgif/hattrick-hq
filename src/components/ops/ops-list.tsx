"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, ChevronRight, ListChecks, MessageSquare } from "lucide-react";
import { updateOpsTask } from "@/app/actions/ops";
import { checklistProgress, groupOf, GROUP_LABEL, OPS_GROUPS, peopleOf, type OpsGroup, type OpsTask } from "@/lib/ops";
import { priorityMeta } from "@/lib/constants";
import type { Profile } from "@/lib/types";
import { PriorityBars } from "@/components/badges";
import { DueChip, OpsStatusChip, PeopleStack } from "./ops-bits";

type Row = OpsTask & { comment_count: number };
type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;

const GROUP_TONE: Partial<Record<OpsGroup, string>> = { overdue: "text-rose-600", today: "text-amber-700" };

export function OpsList({ tasks, people, openDone = false }: { tasks: Row[]; people: Person[]; openDone?: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [flip, setFlip] = useState<Record<string, OpsTask["status"]>>({});
  const [error, setError] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(openDone);
  const byId = new Map(people.map((p) => [p.id, p]));

  const statusOf = (t: Row) => flip[t.id] ?? t.status;
  // A task ticked off stays where it is until the page refreshes, so nothing jumps under the cursor.
  const groups = OPS_GROUPS.map((g) => ({ g, rows: tasks.filter((t) => groupOf(t) === g) })).filter((x) => x.rows.length);

  function toggle(t: Row) {
    const next = statusOf(t) === "done" ? "todo" : "done";
    setFlip((f) => ({ ...f, [t.id]: next }));
    setError(null);
    start(async () => {
      const res = await updateOpsTask(t.id, { status: next });
      if ("error" in res) {
        setError(res.error);
        setFlip((f) => ({ ...f, [t.id]: t.status }));
      } else {
        setTimeout(() => router.refresh(), 600);
      }
    });
  }

  return (
    <div className="space-y-5">
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      {groups.map(({ g, rows }) => {
        const collapsed = g === "done" && !doneOpen;
        return (
          <section key={g}>
            <button
              type="button"
              onClick={() => g === "done" && setDoneOpen((o) => !o)}
              className={`mb-2 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wide ${GROUP_TONE[g] ?? "text-zinc-500"} ${g === "done" ? "cursor-pointer" : "cursor-default"}`}
            >
              {g === "done" && <ChevronRight className={`h-3.5 w-3.5 transition ${collapsed ? "" : "rotate-90"}`} />}
              {GROUP_LABEL[g]}
              <span className="count">{rows.length}</span>
            </button>
            {!collapsed && (
              <ul className="card divide-y divide-zinc-100 overflow-hidden">
                {rows.map((t) => {
                  const st = statusOf(t);
                  const isDone = st === "done";
                  const prog = checklistProgress(t);
                  const pm = priorityMeta(t.priority);
                  return (
                    <li key={t.id} className="group flex items-center gap-3 px-3 py-2.5 transition hover:bg-zinc-50/80 sm:px-4">
                      <button
                        type="button"
                        onClick={() => toggle(t)}
                        aria-label={isDone ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`}
                        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition ${
                          isDone ? "border-emerald-500 bg-emerald-500 text-white" : "border-zinc-300 text-transparent hover:border-emerald-500 hover:text-emerald-500"
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </button>
                      <Link href={`/internal/${t.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                        <span className={`min-w-0 truncate text-sm font-medium ${isDone ? "text-zinc-400 line-through" : "text-zinc-900"}`}>{t.title}</span>
                        <span className="flex items-center gap-2.5 text-xs text-zinc-500">
                          {t.category && <span className="rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700">{t.category}</span>}
                          {(st === "in_progress" || st === "waiting") && <OpsStatusChip status={st} />}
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
                        </span>
                      </Link>
                      {(t.priority === "urgent" || t.priority === "high") && (
                        <span className={`hidden rounded px-1 py-0.5 sm:inline-flex ${t.priority === "urgent" ? "text-rose-600" : "text-orange-500"}`} title={`${pm.label} priority`}>
                          <PriorityBars bars={pm.bars} />
                        </span>
                      )}
                      <span className="w-24 text-right">
                        <DueChip task={{ ...t, status: st }} />
                      </span>
                      <span className="hidden w-16 justify-end sm:flex">
                        <PeopleStack ids={peopleOf(t)} people={byId} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
