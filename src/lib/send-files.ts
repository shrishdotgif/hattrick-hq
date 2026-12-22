import { diagnoseUpload } from "@/app/actions/assets";
import { BLOCKED, putWithProgress } from "@/components/asset-uploader";
import type { VaultFolder } from "@/lib/types";

/** Sends one file to storage. When the browser is blocked, finds out why (team only) for the error message. */
export async function sendFile(url: string, file: File, onProgress: (p: number) => void) {
  try {
    await putWithProgress(url, file, onProgress);
  } catch (e) {
    if ((e as Error).message !== BLOCKED) throw e;
    const why = await diagnoseUpload({ url, mime: file.type }).catch(() => null);
    throw new Error(why?.message ? `Upload failed. ${why.message}` : BLOCKED);
  }
}

/**
 * A dropped folder keeps its shape: "Shoot/Day 1" becomes those folders under `base`, reusing
 * any that already exist with the same name.
 */
export function folderMaker(
  folders: VaultFolder[],
  base: string | null,
  create: (parentId: string | null, name: string) => Promise<{ id: string } | { error: string }>,
) {
  const made = new Map<string, string | null>([["", base]]);
  return async function folderFor(dir: string): Promise<string | null> {
    if (made.has(dir)) return made.get(dir)!;
    const cut = dir.lastIndexOf("/");
    const parentId = await folderFor(cut < 0 ? "" : dir.slice(0, cut));
    const name = dir.slice(cut + 1);
    let id = folders.find((f) => f.parent_id === parentId && f.name === name)?.id ?? null;
    if (!id) {
      const r = await create(parentId, name);
      if ("error" in r) throw new Error(r.error);
      id = r.id;
    }
    made.set(dir, id);
    return id;
  };
}
