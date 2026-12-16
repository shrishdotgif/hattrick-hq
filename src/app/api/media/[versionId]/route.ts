import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

// Streams media via a short-lived signed URL, only if the user can see the asset (RLS).
export async function GET(_req: Request, ctx: RouteContext<"/api/media/[versionId]">) {
  const { versionId } = await ctx.params;
  const supabase = await createClient();
  const { data: v } = await supabase.from("asset_versions").select("storage_key, mime").eq("id", versionId).single();
  if (!v) return new NextResponse("Not found", { status: 404 });
  const url = await signDownload(v.storage_key, v.mime);
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, max-age=3000" } });
}
