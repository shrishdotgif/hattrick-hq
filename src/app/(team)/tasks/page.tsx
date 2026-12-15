import Link from "next/link";
import { Suspense } from "react";
import { requireTeam, getMyClients, getTeam, getUserId } from "@/lib/auth";
import { fetchTasks, readFilters } from "@/lib/queries";
import { TaskFilters } from "@/components/task-filters";
import { TaskTable } from "@/components/task-table";

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const f = readFilters(await searchParams);
  const meId = await getUserId();
  const [, tasks, clients, team] = await Promise.all([requireTeam(), fetchTasks(f, meId), getMyClients(), getTeam()]);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">{f.assignee === "me" ? "My tasks" : "All tasks"}</h1>
        <Link href={`/tasks/new${f.client ? `?client=${f.client}` : ""}`} className="btn">
          + New task
        </Link>
      </div>
      <Suspense>
        <TaskFilters clients={clients} team={team} />
      </Suspense>
      <p className="text-xs text-zinc-500">{tasks.length} tasks</p>
      <TaskTable tasks={tasks} />
    </div>
  );
}
