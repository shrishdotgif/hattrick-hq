import Link from "next/link";
import { Suspense } from "react";
import { requireTeam, getMyClients, getTeam, getUserId, getJobRoles } from "@/lib/auth";
import { fetchTasks, readFilters } from "@/lib/queries";
import { TaskFilters } from "@/components/task-filters";
import { getCampaigns, getTaskOptions } from "@/lib/fields";
import { TaskTable } from "@/components/task-table";
import { canSeeInternal } from "@/lib/permissions";

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const f = readFilters(await searchParams);
  const meId = await getUserId();
  const [me, tasks, clients, team, roles, options, campaigns] = await Promise.all([
    requireTeam(),
    fetchTasks(f, meId),
    getMyClients(),
    getTeam(),
    getJobRoles(),
    getTaskOptions(),
    getCampaigns(),
  ]);
  const clientIds = new Set(clients.map((c) => c.id));
  const campaignNames = [
    ...new Set(campaigns.filter((c) => clientIds.has(c.client_id) && (!f.client || c.client_id === f.client)).map((c) => c.campaign)),
  ];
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
          platforms={options.filter((o) => o.kind === "platform").map((o) => o.label)}
          tags={options.filter((o) => o.kind === "tag").map((o) => o.label)}
          campaigns={campaignNames}
          showInternal={canSeeInternal(me.role)}
          categories={f.client === "internal" ? options.filter((o) => o.kind === "category").map((o) => o.label) : []}
        />
      </Suspense>
      <p className="text-xs text-zinc-500">{tasks.length} tasks</p>
      <TaskTable tasks={tasks} />
    </div>
  );
}
