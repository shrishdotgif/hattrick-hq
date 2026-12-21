import Link from "next/link";
import { ListTodo } from "lucide-react";
import type { TaskRow } from "@/lib/queries";
import type { Profile } from "@/lib/types";
import { fmtDate, isOverdue } from "@/lib/dates";
import { hasPriority } from "@/lib/constants";
import { Avatar, InternalTag, PriorityBadge, TaskOwnerTag } from "./badges";
import { CategoryChip, OpsStatusChip } from "./ops/ops-bits";
import { getTaskOptions } from "@/lib/fields";
import type { MyOpsTask } from "@/lib/ops-data";
import { PrioritySelect, StatusSelect } from "./status-select";
import { TaskRowMenu } from "./duplicate-task";
import { EmptyState } from "./empty-state";
import { getMe, getTeam } from "@/lib/auth";
import { getWorkflowHelpers } from "@/lib/workflow-data";

function Meta({ t, showClient }: { t: TaskRow; showClient: boolean }) {
  const bits = [!showClient && t.internal ? t.category : null, t.campaign, t.content_type, (t.platforms ?? []).join(" + ")].filter(Boolean);
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500">
      {bits.join(" · ")}
      {t.client_visible && (
        <span className="inline-flex items-center gap-1 font-medium text-amber-700">
          <span className="h-1 w-1 rounded-full bg-amber-500" /> Sent to client
        </span>
      )}
    </div>
  );
}

function Due({ date, status, label }: { date: string | null; status: string; label?: string }) {
  if (!date) return <span className="text-zinc-300">—</span>;
  const late = isOverdue(date, status);
  return (
    <span className={`whitespace-nowrap tabular-nums ${late ? "inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 font-medium text-rose-700 ring-1 ring-rose-600/15 ring-inset" : "text-zinc-700"}`}>
      {label && <span className="text-zinc-400">{label} </span>}
      {fmtDate(date)}
    </span>
  );
}

type Entry = { kind: "task"; t: TaskRow } | { kind: "ops"; o: MyOpsTask };
const entryDue = (e: Entry) => (e.kind === "task" ? e.t.deadline : e.o.due_date);
const opsPeople = (o: MyOpsTask) => [...new Set([o.owner_id, ...(o.helper_ids ?? []), ...(o.reviewer_ids ?? [])].filter((x): x is string => !!x))];

/**
 * Content tasks, plus (optionally) Internal & ops tracker tasks shown in the same list.
 * Tracker rows link to /internal and show a purple Internal tag where the client would be.
 * With mergeByDue, both kinds are interleaved by due date; otherwise tracker rows follow.
 */
export async function TaskTable({
  tasks,
  ops = [],
  mergeByDue = true,
  limit,
  showClient = true,
  compact,
  empty,
}: {
  tasks: TaskRow[];
  ops?: MyOpsTask[];
  mergeByDue?: boolean;
  limit?: number;
  showClient?: boolean;
  compact?: boolean;
  empty?: React.ReactNode;
}) {
  const [me, team, options, wf] = await Promise.all([getMe(), getTeam(), ops.length ? getTaskOptions() : Promise.resolve([]), getWorkflowHelpers()]);
  const categoryColors = Object.fromEntries(options.filter((o) => o.kind === "category").map((o) => [o.label, o.color]));
  const byId = new Map(team.map((p) => [p.id, p]));
  const canSignOff = me.role ? me.role.approve_status : true;
  const canEdit = me.role ? me.role.edit_tasks : true;
  // Finished posts (Approved, Scheduled, Published) have no priority to show.
  const priorityOf = (t: TaskRow) =>
    !hasPriority(t.status) ? null : canEdit ? <PrioritySelect taskId={t.id} priority={t.priority} /> : <PriorityBadge priority={t.priority} />;
  const canCreate = me.role ? me.role.create_tasks : true;
  let entries: Entry[] = [...tasks.map((t) => ({ kind: "task" as const, t })), ...ops.map((o) => ({ kind: "ops" as const, o }))];
  if (ops.length && mergeByDue) {
    entries = entries
      .map((e, i) => ({ e, i }))
      .sort((a, b) => {
        const da = entryDue(a.e), db = entryDue(b.e);
        if (da === db) return a.i - b.i;
        if (!da) return 1;
        if (!db) return -1;
        return da < db ? -1 : 1;
      })
      .map((x) => x.e);
  }
  if (limit) entries = entries.slice(0, limit);
  if (entries.length === 0) {
    return (
      <div className="card">
        {empty ?? (
          <EmptyState icon={ListTodo} title="No tasks found">
            Try clearing a filter or two, or create a new task.
          </EmptyState>
        )}
      </div>
    );
  }
  return (
    <>
      {/* Phones: stacked cards */}
      <ul className="card divide-y divide-zinc-100 overflow-hidden md:hidden">
        {entries.map((e) => {
          if (e.kind === "ops") {
            const o = e.o;
            return (
              <li key={`ops-${o.id}`} className="relative px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/internal/${o.id}`} className="font-medium text-zinc-900 after:absolute after:inset-0">
                      {o.title}
                    </Link>
                    {o.category && (
                      <div className="mt-0.5 text-xs">
                        <CategoryChip label={o.category} colors={categoryColors} />
                      </div>
                    )}
                  </div>
                  <Assignees ids={opsPeople(o)} byId={byId} compact />
                </div>
                <div className="relative z-10 mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <OpsStatusChip status={o.status} />
                  <PriorityBadge priority={o.priority} />
                  {showClient && <InternalTag />}
                  <span className="ml-auto">
                    <Due date={o.due_date} status={o.status} label="Due" />
                  </span>
                  <TaskRowMenu kind="ops" id={o.id} title={o.title} />
                </div>
              </li>
            );
          }
          const t = e.t;
          return (
          <li key={t.id} className="relative px-4 py-3.5">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Link href={`/tasks/${t.id}`} className="font-medium text-zinc-900 after:absolute after:inset-0">
                  {t.title}
                </Link>
                <Meta t={t} showClient={showClient} />
              </div>
              <Assignees ids={t.assignee_ids ?? (t.assignee_id ? [t.assignee_id] : [])} byId={byId} compact />
            </div>
            <div className="relative z-10 mt-2.5 flex flex-wrap items-center gap-2 text-xs">
              <StatusSelect taskId={t.id} status={t.status} canSignOff={canSignOff} internal={t.internal} />
              {priorityOf(t)}
              {showClient && <TaskOwnerTag task={t} />}
              {/* Due date and menu wrap together, so the menu never sits on a line of its own. */}
              <span className="ml-auto flex items-center gap-2">
                <Due date={t.deadline} status={t.status} label="Due" />
                <TaskRowMenu kind="task" id={t.id} title={t.title} canDuplicate={canCreate} />
              </span>
            </div>
          </li>
          );
        })}
      </ul>

      {/* Tablet and up: table */}
      <div className="card hidden overflow-x-auto md:block">
        <table className="table">
          <thead>
            <tr>
              <th>Task</th>
              {showClient && <th>Client</th>}
              {!compact && <th>{wf.label("assignees", "Assigned to")}</th>}
              <th>{wf.label("priority", "Priority")}</th>
              <th>{wf.label("status", "Status")}</th>
              <th>{wf.label("deadline", "Deadline")}</th>
              {!compact && <th>{wf.label("publish_date", "Publish")}</th>}
              <th className="w-10"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => {
              if (e.kind === "ops") {
                const o = e.o;
                return (
                  <tr key={`ops-${o.id}`}>
                    <td className="min-w-56">
                      <Link href={`/internal/${o.id}`} className="font-medium text-zinc-900 hover:text-brand-700">
                        {o.title}
                      </Link>
                      {o.category && (
                        <div className="mt-1 text-xs">
                          <CategoryChip label={o.category} colors={categoryColors} />
                        </div>
                      )}
                    </td>
                    {showClient && (
                      <td>
                        <Link href="/internal" className="hover:underline">
                          <InternalTag />
                        </Link>
                      </td>
                    )}
                    {!compact && (
                      <td>
                        <Assignees ids={opsPeople(o)} byId={byId} />
                      </td>
                    )}
                    <td>
                      <PriorityBadge priority={o.priority} />
                    </td>
                    <td>
                      <OpsStatusChip status={o.status} />
                    </td>
                    <td className="text-xs">
                      <Due date={o.due_date} status={o.status} />
                    </td>
                    {!compact && <td className="text-xs text-zinc-300">—</td>}
                    <td className="text-right">
                      <TaskRowMenu kind="ops" id={o.id} title={o.title} />
                    </td>
                  </tr>
                );
              }
              const t = e.t;
              return (
              <tr key={t.id}>
                <td className="min-w-56">
                  <Link href={`/tasks/${t.id}`} className="font-medium text-zinc-900 hover:text-brand-700">
                    {t.title}
                  </Link>
                  <Meta t={t} showClient={showClient} />
                </td>
                {showClient && (
                  <td>
                    <TaskOwnerTag task={t} />
                  </td>
                )}
                {!compact && (
                <td>
                  <Assignees ids={t.assignee_ids ?? (t.assignee_id ? [t.assignee_id] : [])} byId={byId} />
                </td>
                )}
                <td>{priorityOf(t) ?? <span className="text-xs text-zinc-300">—</span>}</td>
                <td>
                  <StatusSelect taskId={t.id} status={t.status} canSignOff={canSignOff} internal={t.internal} />
                </td>
                <td className="text-xs">
                  <Due date={t.deadline} status={t.status} />
                </td>
                {!compact && <td className="text-xs text-zinc-700 tabular-nums">{fmtDate(t.publish_date) || <span className="text-zinc-300">—</span>}</td>}
                <td className="text-right">
                  <TaskRowMenu kind="task" id={t.id} title={t.title} canDuplicate={canCreate} />
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Assignees({ ids, byId, compact }: { ids: string[]; byId: Map<string, Profile>; compact?: boolean }) {
  const people = ids.map((id) => byId.get(id)).filter((p): p is Profile => !!p);
  if (!people.length) return compact ? null : <span className="text-xs text-zinc-400">Unassigned</span>;
  if (people.length === 1 && !compact) {
    const p = people[0];
    return (
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <Avatar profile={p} size={22} />
        <span className="text-xs font-medium text-zinc-700">{p.full_name || p.email}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center -space-x-1.5" title={people.map((p) => p.full_name || p.email).join(", ")}>
      {people.slice(0, 4).map((p) => (
        <span key={p.id} className="rounded-full ring-2 ring-white">
          <Avatar profile={p} size={compact ? 24 : 22} />
        </span>
      ))}
      {people.length > 4 && <span className="pl-2.5 text-xs text-zinc-500">+{people.length - 4}</span>}
    </span>
  );
}
