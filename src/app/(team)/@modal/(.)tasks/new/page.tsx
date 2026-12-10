import { requireTeam, getMyClients, getTeam } from "@/lib/auth";
import { Modal } from "@/components/modal";
import { TaskForm } from "@/components/task-form";

export default async function NewTaskModal({ searchParams }: PageProps<"/tasks/new">) {
  await requireTeam();
  const { client } = await searchParams;
  const [clients, team] = await Promise.all([getMyClients(), getTeam()]);
  const c = typeof client === "string" ? client : undefined;
  return (
    <Modal fullPageHref={`/tasks/new${c ? `?client=${c}` : ""}`}>
      <div className="mx-auto max-w-2xl">
        <h1 className="page-title mb-5">New task</h1>
        <div className="card p-6">
          <TaskForm clients={clients} team={team} defaultClientId={c} />
        </div>
      </div>
    </Modal>
  );
}
