import { createClient } from "@/lib/supabase/server";
import type { VaultFile } from "@/lib/types";
import { TaskVaultLinks } from "./task-vault-links";

/** Client vault files linked onto a task (team only). Loads on its own so the rest of the page doesn't wait. */
export async function TaskVault({ taskId, clientId, canEdit }: { taskId: string; clientId: string; canEdit: boolean }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("task_vault_links")
    .select("created_at, file:client_files(*)")
    .eq("task_id", taskId)
    .order("created_at");
  // Before the vault migration has run there's nothing to show.
  if (error) return null;
  const files = (data ?? []).map((r) => r.file as unknown as VaultFile | null).filter((f): f is VaultFile => !!f);
  return <TaskVaultLinks taskId={taskId} clientId={clientId} files={files} canEdit={canEdit} />;
}
