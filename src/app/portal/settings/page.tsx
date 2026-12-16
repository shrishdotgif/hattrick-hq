import { getMe } from "@/lib/auth";
import { NotificationSettings } from "@/components/notification-settings";

function stillMuted(until: string | null | undefined) {
  return until && Date.parse(until) > Date.now() ? until : null;
}

export default async function PortalSettingsPage() {
  const me = await getMe();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="page-title">Notification settings</h1>
      <NotificationSettings prefs={me.notify_prefs ?? {}} mutedUntil={stillMuted(me.muted_until)} client />
    </div>
  );
}
