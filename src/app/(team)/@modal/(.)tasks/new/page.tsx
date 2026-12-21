import { requireTeam, getMyClients, getTeam } from "@/lib/auth";
import { getFieldConfig } from "@/lib/fields";
import { Modal } from "@/components/modal";
import { TaskForm } from "@/components/task-form";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("New task", "New task");
}

export default async function NewTaskModal({ searchParams }: PageProps<"/tasks/new">) {
  const { client } = await searchParams;
  const [me, clients, team, { options, fields, setups }] = await Promise.all([
    requireTeam(), getMyClients(), getTeam(), getFieldConfig(),
  ]);
  const c = typeof client === "string" ? client : undefined;
  return (
    <Modal fullPageHref={`/tasks/new${c ? `?client=${c}` : ""}`}>
      <div className="mx-auto max-w-2xl">
        <div className="mb-5">
          <h1 className="page-title">New task</h1>
          <p className="page-subtitle">Fill in what you know now. You can change any of it later.</p>
        </div>
        <div className="card p-5">
          <TaskForm clients={clients} team={team} options={options} fields={fields} setups={setups} perms={me.role} defaultClientId={c} />
        </div>
      </div>
    </Modal>
  );
}
