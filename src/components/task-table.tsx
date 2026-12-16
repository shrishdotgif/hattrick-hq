import Link from "next/link";
import type { TaskRow } from "@/lib/queries";
import type { Profile } from "@/lib/types";
import { fmtDate, isOverdue } from "@/lib/dates";
import { Avatar, PriorityBadge, TaskOwnerTag } from "./badges";
import { StatusSelect } from "./status-select";
import { getMe, getTeam } from "@/lib/auth";

export async function TaskTable({ tasks, showClient = true }: { tasks: TaskRow[]; showClient?: boolean }) {
  const [me, team] = await Promise.all([getMe(), getTeam()]);
  const byId = new Map(team.map((p) => [p.id, p]));
  const canSignOff = me.role ? me.role.approve_status : true;
  if (tasks.length === 0) {
    return <div className="card p-10 text-center text-sm text-zinc-500">No tasks match these filters.</div>;
  }
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs font-medium uppercase tracking-wide text-zinc-500">
            <th className="px-4 py-2.5">Task</th>
            {showClient && <th className="px-3 py-2.5">Client</th>}
            <th className="px-3 py-2.5">Assigned to</th>
            <th className="px-3 py-2.5">Priority</th>
            <th className="px-3 py-2.5">Status</th>
            <th className="px-3 py-2.5">Deadline</th>
            <th className="px-3 py-2.5">Delivery</th>
            <th className="px-3 py-2.5">Publish</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id} className="border-b border-zinc-100 last:border-0 hover:bg-zinc-50">
              <td className="px-4 py-2.5">
                <Link href={`/tasks/${t.id}`} className="font-medium text-zinc-900 hover:underline">
                  {t.title}
                </Link>
                <div className="text-xs text-zinc-500">
                  {[!showClient && t.internal ? t.category : null, t.campaign, t.content_type, (t.platforms ?? []).join(" + ")].filter(Boolean).join(" · ")}
                  {t.client_visible && <span className="ml-1.5 text-amber-700">· Sent to client</span>}
                </div>
              </td>
              {showClient && (
                <td className="px-3 py-2.5">
                  <TaskOwnerTag task={t} />
                </td>
              )}
              <td className="px-3 py-2.5">
                <Assignees ids={t.assignee_ids ?? (t.assignee_id ? [t.assignee_id] : [])} byId={byId} />
              </td>
              <td className="px-3 py-2.5">
                <PriorityBadge priority={t.priority} />
              </td>
              <td className="px-3 py-2.5">
                <StatusSelect taskId={t.id} status={t.status} canSignOff={canSignOff} internal={t.internal} />
              </td>
              <td className={`px-3 py-2.5 text-xs ${isOverdue(t.deadline, t.status) ? "font-semibold text-red-600" : ""}`}>
                {fmtDate(t.deadline)}
              </td>
              <td className="px-3 py-2.5 text-xs">{fmtDate(t.delivery_date)}</td>
              <td className="px-3 py-2.5 text-xs">{fmtDate(t.publish_date)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Assignees({ ids, byId }: { ids: string[]; byId: Map<string, Profile> }) {
  const people = ids.map((id) => byId.get(id)).filter((p): p is Profile => !!p);
  if (!people.length) return <span className="text-xs text-zinc-400">Unassigned</span>;
  if (people.length === 1) {
    const p = people[0];
    return (
      <span className="inline-flex items-center gap-1.5">
        <Avatar profile={p} size={20} />
        <span className="text-xs">{p.full_name || p.email}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center -space-x-1.5" title={people.map((p) => p.full_name || p.email).join(", ")}>
      {people.slice(0, 4).map((p) => (
        <span key={p.id} className="rounded-full ring-2 ring-white">
          <Avatar profile={p} size={20} />
        </span>
      ))}
      {people.length > 4 && <span className="pl-2.5 text-xs text-zinc-500">+{people.length - 4}</span>}
    </span>
  );
}
