import type { VaultFile, VaultFolder } from "@/lib/types";

/**
 * Which parts of a vault the client can see. The database enforces the same rule (0021):
 * a folder is open when the team shared it, when the client made it, when it is the
 * "Client uploads" folder, or when it sits inside one that is.
 */
const openItself = (x: Pick<VaultFolder, "shared" | "from_client" | "client_uploads">) =>
  !!(x.shared || x.from_client || x.client_uploads);

export function openFolders(folders: VaultFolder[]): Set<string> {
  const open = new Set(folders.filter(openItself).map((f) => f.id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders)
      if (f.parent_id && open.has(f.parent_id) && !open.has(f.id)) {
        open.add(f.id);
        grew = true;
      }
  }
  return open;
}

export const fileOpen = (f: VaultFile, open: Set<string>) => !!(f.shared || f.from_client || (f.folder_id && open.has(f.folder_id)));

/** Everything inside "Client uploads", at any depth, plus anything the client added that the team moved elsewhere. */
export function splitForClient(allFolders: VaultFolder[], allFiles: VaultFile[]) {
  const open = openFolders(allFolders);
  const folders = allFolders.filter((f) => open.has(f.id));
  const files = allFiles.filter((f) => fileOpen(f, open));
  const root = folders.find((f) => f.client_uploads) ?? null;
  const byId = new Map(folders.map((f) => [f.id, f]));
  // The client's own things stay under their uploads wherever the team files them.
  const theirs = (f: VaultFolder | undefined): boolean => {
    for (let at = f, n = 0; at && n < 50; at = at.parent_id ? byId.get(at.parent_id) : undefined, n++)
      if (at.client_uploads || at.from_client) return true;
    return false;
  };
  const mineFolders = folders.filter((f) => theirs(f) && !f.client_uploads);
  const mineFiles = files.filter((f) => f.from_client || theirs(f.folder_id ? byId.get(f.folder_id) : undefined));
  const mineFolderIds = new Set(mineFolders.map((f) => f.id));
  const mineFileIds = new Set(mineFiles.map((f) => f.id));
  const sharedFolders = folders.filter((f) => !f.client_uploads && !mineFolderIds.has(f.id));
  const sharedFiles = files.filter((f) => !mineFileIds.has(f.id));
  return { root, uploads: rooted(mineFolders, mineFiles), shared: rooted(sharedFolders, sharedFiles) };
}

/** Anything whose parent isn't in the list moves to the top level, so nothing is unreachable. */
function rooted(folders: VaultFolder[], files: VaultFile[]) {
  const ids = new Set(folders.map((f) => f.id));
  return {
    folders: folders.map((f) => (f.parent_id && !ids.has(f.parent_id) ? { ...f, parent_id: null } : f)),
    files: files.map((f) => (f.folder_id && !ids.has(f.folder_id) ? { ...f, folder_id: null } : f)),
  };
}
