import { getCustomJobRoles, getJobRoles, requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AdminPanel } from "@/components/admin-panel";
import type { Client, Profile } from "@/lib/types";

export default async function AdminPage() {
  const me = await requireAdmin();
  const supabase = await createClient();
  const [{ data: clients }, { data: people }, { data: members }, { data: invites }, roles, customRoles] = await Promise.all([
    supabase.from("clients").select("*").order("name"),
    supabase.from("profiles").select("*").order("kind", { ascending: false }).order("full_name"),
    supabase.from("client_members").select("client_id,user_id"),
    supabase.from("invites").select("*").order("created_at", { ascending: false }),
    getJobRoles(),
    getCustomJobRoles(),
  ]);
  return (
    <div className="space-y-2">
      <h1 className="page-title">Team & clients</h1>
      <p className="text-sm text-zinc-500">
        People only see the clients they&apos;re assigned to. Admins see everything. Clients only see posts marked &quot;Send to client&quot;.
      </p>
      <AdminPanel
        meId={me.id}
        clients={(clients ?? []) as Client[]}
        people={(people ?? []) as Profile[]}
        members={members ?? []}
        invites={invites ?? []}
        roles={roles}
        customRoles={customRoles}
      />
    </div>
  );
}
