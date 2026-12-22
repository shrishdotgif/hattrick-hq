import "server-only";
import { createClient } from "@/lib/supabase/server";
import { deleteObjects } from "@/lib/storage";

/**
 * Deletes files from storage once nothing in the app uses them. Call it after deleting the rows.
 * A deliverable filed in the vault is one stored file shared by the task and the vault, so
 * deleting it from one side must not take it away from the other.
 * If we can't tell whether a file is still used, it stays.
 */
export async function deleteUnusedObjects(keys: (string | null | undefined)[]) {
  const all = [...new Set(keys.filter((k): k is string => !!k))];
  if (!all.length) return;
  const supabase = await createClient();
  const used = new Set<string>();
  // Supabase returns at most 1,000 rows per request.
  for (let i = 0; i < all.length; i += 500) {
    const { data, error } = await supabase.rpc("storage_keys_in_use", { keys: all.slice(i, i + 500) });
    if (error) {
      // Before the 0022 database update nothing is filed automatically, so no file is shared.
      if (error.code === "PGRST202" || error.code === "42883") break;
      console.error("Files were left in storage: could not check whether they are still used", error.message);
      return;
    }
    for (const k of data as string[]) used.add(k);
  }
  const failed = await deleteObjects(all.filter((k) => !used.has(k)));
  if (failed.length) console.error(`${failed.length} file(s) could not be removed from storage`);
}
