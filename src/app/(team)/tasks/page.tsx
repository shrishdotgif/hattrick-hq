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
  // Filter choices from every client shown (or the one picked).
  const clientIds = new Set(f.client ? [f.client] : clients.map((c) => c.id));
  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{f.assignee === "me" ? "My tasks" : "All tasks"}</h1>
          <p className="page-subtitle">
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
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
          showInternal={canSeeInternal(me.role)}
          categories={f.client === "internal" ? options.filter((o) => o.kind === "category").map((o) => o.label) : []}
        />
      </Suspense>
      <TaskTable tasks={tasks} />
    </div>
  );
}
