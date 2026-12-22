import "server-only";
import { createClient } from "@/lib/supabase/server";
import { TASK_SELECT, type TaskRow } from "@/lib/queries";
import type { Asset, AssetVersion, Comment, LinkedVaultFile, LinkedVaultFolder, Profile, TaskFile, VaultFile, VaultFolder } from "@/lib/types";

/** Comments with their emoji reactions. */
const COMMENT_SELECT = "*, reactions:comment_reactions(user_id,emoji)";

export type AssetWithLatest = Asset & { latest: AssetVersion | null; versions: number };

/** Everything the task / post pages need. RLS decides what the viewer may see. */
export async function loadTask(id: string) {
  const supabase = await createClient();
  // One round of requests: the client's people come embedded with the task.
  const [{ data: task }, { data: comments }, { data: assets }, { data: captions }, { data: files }, { data: vaultLinks }, { data: folderLinks }, { data: filed }] = await Promise.all([
    supabase
      .from("tasks")
      .select(`${TASK_SELECT}, team_client:clients(client_members(profile:profiles(id,full_name,email,avatar_url,kind,job_role,app_role)))`)
      .eq("id", id)
      .maybeSingle(),
    supabase.from("comments").select(COMMENT_SELECT).eq("task_id", id).order("created_at"),
    supabase.from("assets").select("*, asset_versions(*)").eq("task_id", id).order("created_at"),
    supabase.from("caption_versions").select("*").eq("task_id", id).order("created_at", { ascending: false }).limit(20),
    // Team only (RLS): clients get an empty list.
    supabase.from("task_files").select("*").eq("task_id", id).order("created_at"),
    // Client vault files linked onto the task (team only; empty before the vault migration).
    supabase.from("task_vault_links").select("section, file:client_files(*)").eq("task_id", id).order("created_at"),
    // Whole vault folders linked onto the task (team only; empty before migration 0014).
    supabase.from("task_vault_folder_links").select("folder_id, section").eq("task_id", id).order("created_at"),
    // Where its deliverables are filed in the vault, once scheduled (team only; empty before migration 0022).
    supabase.from("client_folders").select("id, client_id, name, parent_id").eq("auto_task_id", id).maybeSingle(),
  ]);
  if (!task) return null;
  const { team_client, ...taskRow } = task as unknown as TaskRow & {
    team_client: { client_members: { profile: Profile | null }[] } | null;
  };
  const t = taskRow as TaskRow;
  const members = team_client?.client_members ?? [];

  const assetList: AssetWithLatest[] = (assets ?? []).map((a) => {
    const versions = ((a.asset_versions ?? []) as AssetVersion[]).sort((x, y) => y.version - x.version);
    const { asset_versions: _v, ...rest } = a;
    void _v;
    return { ...(rest as Asset), latest: versions[0] ?? null, versions: versions.length };
  });

  const versionToAsset = new Map<string, string>();
  for (const a of assets ?? []) for (const v of (a.asset_versions ?? []) as AssetVersion[]) versionToAsset.set(v.id, a.id);
  const allComments = (comments ?? []) as Comment[];
  const commentCounts: Record<string, number> = {};
  // The same counts with internal notes left out, for the team's client-view preview.
  const clientCommentCounts: Record<string, number> = {};
  for (const c of allComments) {
    if (!c.asset_version_id || c.parent_id) continue;
    const aid = versionToAsset.get(c.asset_version_id);
    if (!aid) continue;
    commentCounts[aid] = (commentCounts[aid] ?? 0) + 1;
    if (c.visibility === "client") clientCommentCounts[aid] = (clientCommentCounts[aid] ?? 0) + 1;
  }

  const clientPeople = members.map((m) => m.profile).filter((p): p is Profile => !!p);
  let filedFolder: { id: string; path: string } | null = null;
  if (filed && filed.client_id === t.client_id) {
    const [{ data: month }, { data: anyFile }] = await Promise.all([
      supabase.from("client_folders").select("name").eq("id", filed.parent_id ?? filed.id).maybeSingle(),
      supabase.from("client_files").select("id").eq("folder_id", filed.id).not("auto_asset_id", "is", null).limit(1),
    ]);
    // Everything filed may have been deleted or moved out of the folder since.
    if (anyFile?.length) filedFolder = { id: filed.id, path: filed.parent_id && month ? `${month.name} › ${filed.name}` : filed.name };
  }
  const vaultFolders = folderLinks?.length && t.client_id ? await loadLinkedFolders(t.client_id, folderLinks) : [];
  return {
    task: t,
    comments: allComments.filter((c) => !c.asset_version_id),
    allComments,
    assets: assetList,
    commentCounts,
    clientCommentCounts,
    captions: (captions ?? []) as { id: string; body: string; created_at: string; created_by: string | null }[],
    clientPeople,
    files: (files ?? []) as TaskFile[],
    vaultFiles: (vaultLinks ?? [])
      .filter((l) => l.file)
      .map((l) => ({ ...(l.file as unknown as LinkedVaultFile), section: l.section as LinkedVaultFile["section"] })),
    vaultFolders,
    filedFolder,
  };
}

/** What is inside each linked vault folder right now, sub-folders included. */
async function loadLinkedFolders(clientId: string, links: { folder_id: string; section: string }[]): Promise<LinkedVaultFolder[]> {
  const supabase = await createClient();
  const { data: folders } = await supabase.from("client_folders").select("*").eq("client_id", clientId).order("name");
  const all = (folders ?? []) as VaultFolder[];
  const below = (id: string) => {
    const inside = new Set([id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const f of all)
        if (f.parent_id && inside.has(f.parent_id) && !inside.has(f.id)) {
          inside.add(f.id);
          grew = true;
        }
    }
    return inside;
  };
  const trees = links
    .map((l) => ({ link: l, root: all.find((f) => f.id === l.folder_id) }))
    .filter((x): x is { link: typeof x.link; root: VaultFolder } => !!x.root)
    .map((x) => ({ ...x, inside: below(x.root.id) }));
  const ids = [...new Set(trees.flatMap((x) => [...x.inside]))];
  const { data: files } = ids.length
    ? await supabase.from("client_files").select("*").in("folder_id", ids).order("name")
    : { data: [] };
  return trees.map(({ link, root, inside }) => ({
    ...root,
    section: link.section as LinkedVaultFolder["section"],
    subfolders: all.filter((f) => f.id !== root.id && inside.has(f.id)),
    files: ((files ?? []) as VaultFile[]).filter((f) => f.folder_id && inside.has(f.folder_id)),
  }));
}

/** People who can be @mentioned / shown as authors on a task: the team plus this client's people. */
export function mergePeople(team: Profile[], clientPeople: Profile[]) {
  const map = new Map<string, Profile>();
  for (const p of [...team, ...clientPeople]) map.set(p.id, p);
  return [...map.values()];
}

export async function loadAsset(assetId: string, versionId?: string) {
  const supabase = await createClient();
  const { data: asset } = await supabase.from("assets").select("*, asset_versions(*)").eq("id", assetId).maybeSingle();
  if (!asset) return null;
  const versions = ((asset.asset_versions ?? []) as AssetVersion[]).sort((a, b) => b.version - a.version);
  if (!versions.length) return null;
  const version = versions.find((v) => v.id === versionId) ?? versions[0];
  const { data: comments } = await supabase
    .from("comments")
    .select(COMMENT_SELECT)
    .in("asset_version_id", versions.map((v) => v.id))
    .order("created_at");
  const { asset_versions: _v, ...rest } = asset;
  void _v;
  return { asset: rest as Asset, versions, version, comments: (comments ?? []) as Comment[] };
}
