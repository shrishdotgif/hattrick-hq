import { getMe } from "@/lib/auth";
import { loadNotifications } from "@/lib/notifications";
import { NotificationList } from "@/components/notification-list";

export default async function PortalNotifications() {
  const me = await getMe();
  const { items, actors, tasks } = await loadNotifications(me.id);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="page-title">Notifications</h1>
      <NotificationList items={items} actors={actors} tasks={tasks} />
    </div>
  );
}
