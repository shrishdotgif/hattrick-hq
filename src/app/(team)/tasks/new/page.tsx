import { requireTeam, getMyClients, getTeam } from "@/lib/auth";
import { getCampaigns, getTaskFields, getTaskOptions } from "@/lib/fields";
import { TaskForm } from "@/components/task-form";

export default async function NewTaskPage({ searchParams }: PageProps<"/tasks/new">) {
  const { client } = await searchParams;
  const [me, clients, team, options, fields, campaigns] = await Promise.all([
    requireTeam(), getMyClients(), getTeam(), getTaskOptions(), getTaskFields(), getCampaigns(),
  ]);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="page-title mb-5">New task</h1>
      <div className="card p-6">
        <TaskForm clients={clients} team={team} options={options} fields={fields} campaigns={campaigns} perms={me.role} defaultClientId={typeof client === "string" ? client : undefined} />
      </div>
    </div>
  );
}
