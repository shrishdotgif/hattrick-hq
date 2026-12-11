import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { requireTeam, getMyClients, getTeam } from "@/lib/auth";
import { fetchTasks, readFilters } from "@/lib/queries";
import { TaskFilters } from "@/components/task-filters";
import { TaskTable } from "@/components/task-table";

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const me = await requireTeam();
  const f = readFilters(await searchParams);
  const [tasks, clients, team] = await Promise.all([fetchTasks(f, me.id), getMyClients(), getTeam()]);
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
        <TaskFilters clients={clients} team={team} />
      </Suspense>
      <TaskTable tasks={tasks} />
    </div>
  );
}
