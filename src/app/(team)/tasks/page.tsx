import Link from "next/link";
import { Suspense } from "react";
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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">{f.assignee === "me" ? "My tasks" : "All tasks"}</h1>
        <Link href={`/tasks/new${f.client ? `?client=${f.client}` : ""}`} className="btn">
          + New task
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
      <p className="text-xs text-zinc-500">{tasks.length} tasks</p>
      <TaskTable tasks={tasks} />
    </div>
  );
}
