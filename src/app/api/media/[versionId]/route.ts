import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

// Streams media via a short-lived signed URL, only if the user can see the asset (RLS).
//   ?thumb=1     the picture of a PDF's first page (falls back to the file itself)
//   ?download=1  save the file under its deliverable title instead of opening it
export async function GET(req: Request, ctx: RouteContext<"/api/media/[versionId]">) {
  const { versionId } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const supabase = await createClient();
  const { data: v } = await supabase
    .from("asset_versions")
    // "*" rather than naming thumb_key, so this keeps working before 0017 has been run.
    .select("*, assets(title)")
    .eq("id", versionId)
    .single();
  if (!v) return new NextResponse("Not found", { status: 404 });
  if (q.has("thumb") && v.thumb_key) {
    const url = await signDownload(v.thumb_key);
    return NextResponse.redirect(url, { headers: { "Cache-Control": "private, max-age=3000" } });
  }
  let downloadAs: string | undefined;
  if (q.has("download")) {
    const asset = (Array.isArray(v.assets) ? v.assets[0] : v.assets) as { title: string } | null;
    const ext = /\.([a-z0-9]{1,5})$/i.exec(v.storage_key)?.[1] ?? "";
    downloadAs = `${asset?.title || "file"} v${v.version}${ext ? `.${ext}` : ""}`;
  }
  const url = await signDownload(v.storage_key, v.mime, downloadAs);
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, max-age=3000" } });
}
