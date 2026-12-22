import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Notification, Profile } from "@/lib/types";

export async function loadNotifications(userId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  const items = (data ?? []) as Notification[];
  const actorIds = [...new Set(items.map((n) => n.actor_id).filter(Boolean))] as string[];
  const taskIds = [...new Set(items.map((n) => n.task_id).filter(Boolean))] as string[];
  const opsIds = [...new Set(items.map((n) => n.ops_task_id).filter(Boolean))] as string[];
  const clientIds = [...new Set(items.map((n) => n.client_id).filter(Boolean))] as string[];
  const [{ data: actors }, { data: tasks }, { data: ops }, { data: clients }] = await Promise.all([
    actorIds.length ? supabase.from("profiles").select("*").in("id", actorIds) : Promise.resolve({ data: [] }),
    taskIds.length ? supabase.from("tasks").select("id,title").in("id", taskIds) : Promise.resolve({ data: [] }),
    opsIds.length ? supabase.from("ops_tasks").select("id,title").in("id", opsIds) : Promise.resolve({ data: [] }),
    clientIds.length ? supabase.from("clients").select("id,title:name").in("id", clientIds) : Promise.resolve({ data: [] }),
  ]);
  return {
    items,
    actors: new Map(((actors ?? []) as Profile[]).map((p) => [p.id, p])),
    tasks: new Map(([...(tasks ?? []), ...(ops ?? []), ...(clients ?? [])] as { id: string; title: string }[]).map((t) => [t.id, t.title])),
  };
}
