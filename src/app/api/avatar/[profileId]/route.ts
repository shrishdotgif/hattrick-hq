import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

const TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" };

// Serves a profile picture via a short-lived signed URL, only to people who can see that person (RLS).
export async function GET(_req: Request, ctx: RouteContext<"/api/avatar/[profileId]">) {
  const { profileId } = await ctx.params;
  const supabase = await createClient();
  const { data: p } = await supabase.from("profiles").select("avatar_key").eq("id", profileId).maybeSingle();
  if (!p?.avatar_key) return new NextResponse("Not found", { status: 404 });
  const ext = p.avatar_key.split(".").pop()?.toLowerCase() ?? "";
  const url = await signDownload(p.avatar_key, TYPES[ext] ?? null);
  // The page links to ?v=<file>, so a new picture is a new address and never shows stale.
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, max-age=3000" } });
}
