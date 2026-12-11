import { requireTeam, getMyClients, getTeam } from "@/lib/auth";
import { TaskForm } from "@/components/task-form";

export default async function NewTaskPage({ searchParams }: PageProps<"/tasks/new">) {
  await requireTeam();
  const { client } = await searchParams;
  const [clients, team] = await Promise.all([getMyClients(), getTeam()]);
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
          <h1 className="page-title">New task</h1>
          <p className="page-subtitle">Fill in what you know now. You can change any of it later.</p>
        </div>
      <div className="card p-5">
        <TaskForm clients={clients} team={team} defaultClientId={typeof client === "string" ? client : undefined} />
      </div>
    </div>
  );
}
