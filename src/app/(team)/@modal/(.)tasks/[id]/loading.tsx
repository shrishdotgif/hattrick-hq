import { Modal } from "@/components/modal";
import { TaskSkeleton } from "@/components/skeleton";

// The pop-up opens straight away with placeholders, then fills in.
export default function Loading() {
  return (
    <Modal>
      <TaskSkeleton />
    </Modal>
  );
}
