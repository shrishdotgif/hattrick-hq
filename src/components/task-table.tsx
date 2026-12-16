import Link from "next/link";
import { ListTodo } from "lucide-react";
import type { TaskRow } from "@/lib/queries";
import type { Profile } from "@/lib/types";
import { fmtDate, isOverdue } from "@/lib/dates";
import { Avatar, PriorityBadge, TaskOwnerTag } from "./badges";
import { StatusSelect } from "./status-select";
import { EmptyState } from "./empty-state";
import { getMe, getTeam } from "@/lib/auth";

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

export async function TaskTable({
  tasks,
  showClient = true,
  compact,
  empty,
}: {
  tasks: TaskRow[];
  showClient?: boolean;
  compact?: boolean;
  empty?: React.ReactNode;
}) {
  const [me, team] = await Promise.all([getMe(), getTeam()]);
  const byId = new Map(team.map((p) => [p.id, p]));
  const canSignOff = me.role ? me.role.approve_status : true;
  if (tasks.length === 0) {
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
        {tasks.map((t) => (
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
              <PriorityBadge priority={t.priority} />
              {showClient && <TaskOwnerTag task={t} />}
              <span className="ml-auto">
                <Due date={t.deadline} status={t.status} label="Due" />
              </span>
            </div>
          </li>
        ))}
      </ul>

      {/* Tablet and up: table */}
      <div className="card hidden overflow-x-auto md:block">
        <table className="table">
          <thead>
            <tr>
              <th>Task</th>
              {showClient && <th>Client</th>}
              {!compact && <th>Assigned to</th>}
              <th>Priority</th>
              <th>Status</th>
              <th>Deadline</th>
              {!compact && <th>Delivery</th>}
              {!compact && <th>Publish</th>}
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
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
                <td>
                  <PriorityBadge priority={t.priority} />
                </td>
                <td>
                  <StatusSelect taskId={t.id} status={t.status} canSignOff={canSignOff} internal={t.internal} />
                </td>
                <td className="text-xs">
                  <Due date={t.deadline} status={t.status} />
                </td>
                {!compact && <td className="text-xs text-zinc-700 tabular-nums">{fmtDate(t.delivery_date) || <span className="text-zinc-300">—</span>}</td>}
                {!compact && <td className="text-xs text-zinc-700 tabular-nums">{fmtDate(t.publish_date) || <span className="text-zinc-300">—</span>}</td>}
              </tr>
            ))}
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
