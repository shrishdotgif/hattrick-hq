import { CheckCheck } from "lucide-react";
import { requireTeam, getUserId } from "@/lib/auth";
import { loadNotifications } from "@/lib/notifications";
import { NotificationList } from "@/components/notification-list";
import { markNotificationsRead } from "@/app/actions/misc";
import { PushPrompt } from "@/components/push-controls";
import { pageMeta } from "@/lib/page-meta";

export async function generateMetadata() {
  return pageMeta("Notifications", "Notifications");
}

export default async function NotificationsPage() {
  const [, { items, actors, tasks }] = await Promise.all([requireTeam(), getUserId().then(loadNotifications)]);
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Notifications</h1>
          <p className="page-subtitle">{unread > 0 ? `${unread} unread` : "Nothing new"}</p>
        </div>
        {unread > 0 && (
          <form action={async () => { "use server"; await markNotificationsRead(); }}>
            <button className="btn-secondary">
              <CheckCheck className="h-4 w-4" /> Mark all as read
            </button>
          </form>
        )}
      </div>
      <PushPrompt settingsHref="/settings" />
      <NotificationList items={items} actors={actors} tasks={tasks} />
    </div>
  );
}
