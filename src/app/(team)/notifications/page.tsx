import { requireTeam, getUserId } from "@/lib/auth";
import { loadNotifications } from "@/lib/notifications";
import { NotificationList } from "@/components/notification-list";
import { markNotificationsRead } from "@/app/actions/misc";
import { PushPrompt } from "@/components/push-controls";

export default async function NotificationsPage() {
  const [, { items, actors, tasks }] = await Promise.all([requireTeam(), getUserId().then(loadNotifications)]);
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Notifications</h1>
        {unread > 0 && (
          <form action={async () => { "use server"; await markNotificationsRead(); }}>
            <button className="btn-secondary">Mark all as read</button>
          </form>
        )}
      </div>
      <PushPrompt settingsHref="/settings" />
      <NotificationList items={items} actors={actors} tasks={tasks} />
    </div>
  );
}
