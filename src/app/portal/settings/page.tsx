import { getMe } from "@/lib/auth";
import { NotificationSettings } from "@/components/notification-settings";
import { ProfilePictureCard } from "@/components/profile-picture";
import { pageMeta } from "@/lib/page-meta";

function stillMuted(until: string | null | undefined) {
  return until && Date.parse(until) > Date.now() ? until : null;
}

export async function generateMetadata() {
  return pageMeta("Settings", "Settings");
}

export default async function PortalSettingsPage() {
  const me = await getMe();
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Your picture, and what reaches you where.</p>
      </div>
      <ProfilePictureCard me={{ id: me.id, full_name: me.full_name, email: me.email, avatar_url: me.avatar_url }} />
      <NotificationSettings prefs={me.notify_prefs ?? {}} mutedUntil={stillMuted(me.muted_until)} client />
    </div>
  );
}
