import { requireTeam } from "@/lib/auth";
import { NotificationSettings } from "@/components/notification-settings";

function stillMuted(until: string | null | undefined) {
  return until && Date.parse(until) > Date.now() ? until : null;
}

export default async function SettingsPage() {
  const me = await requireTeam();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="page-title">Notification settings</h1>
        <p className="page-subtitle">Choose what reaches you, and where.</p>
      </div>
      <NotificationSettings prefs={me.notify_prefs ?? {}} mutedUntil={stillMuted(me.muted_until)} />
    </div>
  );
}
