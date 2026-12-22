import { requireTeam } from "@/lib/auth";
import { NotificationSettings } from "@/components/notification-settings";
import { ProfilePictureCard } from "@/components/profile-picture";
import { InstallApp } from "@/components/install-app";
import { appIconUrl, getBranding } from "@/lib/branding";
import { pageMeta } from "@/lib/page-meta";

function stillMuted(until: string | null | undefined) {
  return until && Date.parse(until) > Date.now() ? until : null;
}

export async function generateMetadata() {
  return pageMeta("Settings", "Settings");
}

export default async function SettingsPage() {
  const [me, branding] = await Promise.all([requireTeam(), getBranding()]);
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Your picture, and what reaches you where.</p>
      </div>
      <ProfilePictureCard me={{ id: me.id, full_name: me.full_name, email: me.email, avatar_url: me.avatar_url }} />
      <InstallApp name={branding.name} iconUrl={appIconUrl(branding, 192)} />
      <NotificationSettings prefs={me.notify_prefs ?? {}} mutedUntil={stillMuted(me.muted_until)} />
    </div>
  );
}
