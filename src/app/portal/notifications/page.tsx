import { getUserId } from "@/lib/auth";
import { loadNotifications } from "@/lib/notifications";
import { NotificationList } from "@/components/notification-list";
import { PushPrompt } from "@/components/push-controls";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("Notifications", "Notifications");
}

export default async function PortalNotifications() {
  const { items, actors, tasks } = await loadNotifications(await getUserId());
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="page-title">Notifications</h1>
      <PushPrompt settingsHref="/portal/settings" />
      <NotificationList items={items} actors={actors} tasks={tasks} />
    </div>
  );
}
