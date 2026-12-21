import { TaskDetail } from "@/components/task-detail";
import { pageMeta, taskTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/tasks/[id]">) {
  const { id } = await params;
  return pageMeta(await taskTitle(id), "Task");
}

export default async function TaskPage({ params }: PageProps<"/tasks/[id]">) {
  const { id } = await params;
  return <TaskDetail id={id} fullPage />;
}
