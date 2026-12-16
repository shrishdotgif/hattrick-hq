import { getRoles, requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTaskFields, getTaskOptions } from "@/lib/fields";
import { AdminPanel } from "@/components/admin-panel";
import type { Client, Profile } from "@/lib/types";

export default async function AdminPage() {
  const me = await requireAdmin();
  const supabase = await createClient();
  const [{ data: clients }, { data: people }, { data: members }, { data: invites }, roles, options, fields] = await Promise.all([
    supabase.from("clients").select("*").order("name"),
    supabase.from("profiles").select("*").order("kind", { ascending: false }).order("full_name"),
    supabase.from("client_members").select("client_id,user_id"),
    supabase.from("invites").select("*").order("created_at", { ascending: false }),
    getRoles(),
    getTaskOptions(),
    getTaskFields(),
  ]);
  return (
    <div className="space-y-6">
      <div>
      <h1 className="page-title">Team & clients</h1>
      <p className="page-subtitle max-w-2xl">
        People only see the clients they&apos;re assigned to, unless their role sees all clients. Clients only see posts marked &quot;Send to client&quot;.
      </p>
      </div>
      <AdminPanel
        me={me}
        clients={(clients ?? []) as Client[]}
        people={(people ?? []) as Profile[]}
        members={members ?? []}
        invites={invites ?? []}
        roles={roles}
        options={options}
        fields={fields}
      />
    </div>
  );
}
