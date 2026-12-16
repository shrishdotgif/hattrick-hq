import { requireTeam, getMyClients, getTeam, getJobRoles } from "@/lib/auth";
import { TaskForm } from "@/components/task-form";

export default async function NewTaskPage({ searchParams }: PageProps<"/tasks/new">) {
  const { client } = await searchParams;
  const [, clients, team, roles] = await Promise.all([requireTeam(), getMyClients(), getTeam(), getJobRoles()]);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="page-title mb-5">New task</h1>
      <div className="card p-6">
        <TaskForm clients={clients} team={team} roles={roles} defaultClientId={typeof client === "string" ? client : undefined} />
      </div>
    </div>
  );
}
