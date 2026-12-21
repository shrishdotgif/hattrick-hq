import { requireTeam, getMyClients, getTeam, getReviewerIds } from "@/lib/auth";
import { getFieldConfig } from "@/lib/fields";
import { TaskForm } from "@/components/task-form";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("New task", "New task");
}

export default async function NewTaskPage({ searchParams }: PageProps<"/tasks/new">) {
  const { client } = await searchParams;
  const [me, clients, team, { options, fields, setups }, reviewerPool] = await Promise.all([
    requireTeam(), getMyClients(), getTeam(), getFieldConfig(), getReviewerIds(),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <h1 className="page-title">New task</h1>
        <p className="page-subtitle">Fill in what you know now. You can change any of it later.</p>
      </div>
      <div className="card p-5">
        <TaskForm clients={clients} team={team} options={options} fields={fields} setups={setups} perms={me.role} reviewerPool={reviewerPool} defaultClientId={typeof client === "string" ? client : undefined} />
      </div>
    </div>
  );
}
