import { Modal } from "@/components/modal";
import { TaskDetail } from "@/components/task-detail";
import { pageMeta, taskTitle } from "@/lib/page-meta";

export async function generateMetadata({ params }: PageProps<"/tasks/[id]">) {
  const { id } = await params;
  return pageMeta(await taskTitle(id), "Task");
}

// Opening a task from any list or calendar shows it in a pop-up; the URL still works as a full page.
export default async function TaskModal({ params }: PageProps<"/tasks/[id]">) {
  const { id } = await params;
  return (
    <Modal fullPageHref={`/tasks/${id}`}>
      <TaskDetail id={id} />
    </Modal>
  );
}
