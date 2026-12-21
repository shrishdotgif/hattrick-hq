import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { requireTeam, getMyClients, getTeam, getUserId, getJobRoles } from "@/lib/auth";
import { fetchTasks, readFilters } from "@/lib/queries";
import { TaskFilters } from "@/components/task-filters";
import { getTaskOptions } from "@/lib/fields";
import { optionLabels } from "@/lib/field-setup";
import { TaskTable } from "@/components/task-table";
import { canSeeInternal } from "@/lib/permissions";
import { fetchMyOpsTasks } from "@/lib/ops-data";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata({ searchParams }: PageProps<"/tasks">) {
  const { assignee } = await searchParams;
  return pageMeta(assignee === "me" ? "My tasks" : "All tasks", "Tasks");
}

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const f = readFilters(await searchParams);
  const meId = await getUserId();
  const [me, tasks, clients, team, roles, options] = await Promise.all([
    requireTeam(),
    fetchTasks(f, meId),
    getMyClients(),
    getTeam(),
    getJobRoles(),
    getTaskOptions(),
  ]);
  // My tasks also lists my Internal & ops tracker tasks (when my role can see them).
  const ops = f.assignee === "me" && canSeeInternal(me.role) ? await fetchMyOpsTasks(meId, f) : [];
  const total = tasks.length + ops.length;
  // Filter choices from every client shown (or the one picked).
  const clientIds = new Set(f.client ? [f.client] : clients.map((c) => c.id));
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{f.assignee === "me" ? "My tasks" : "All tasks"}</h1>
          <p className="page-subtitle">
            {total} {total === 1 ? "task" : "tasks"}
          </p>
        </div>
        <Link href={`/tasks/new${f.client ? `?client=${f.client}` : ""}`} className="btn">
          <Plus className="h-4 w-4" /> New task
        </Link>
      </div>
      <Suspense>
        <TaskFilters
          clients={clients}
          team={team}
          roles={roles}
          platforms={optionLabels("platform", options, clientIds)}
          tags={optionLabels("tag", options, clientIds)}
          campaigns={optionLabels("campaign", options, clientIds)}
        />
      </Suspense>
      <TaskTable tasks={tasks} ops={ops} mergeByDue={!f.sort || f.sort === "deadline"} />
    </div>
  );
}
