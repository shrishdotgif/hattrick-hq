import { getUserId } from "@/lib/auth";
import { loadNotifications } from "@/lib/notifications";
import { NotificationList } from "@/components/notification-list";

export default async function PortalNotifications() {
  const { items, actors, tasks } = await loadNotifications(await getUserId());
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="page-title">Notifications</h1>
      <NotificationList items={items} actors={actors} tasks={tasks} />
    </div>
  );
}
