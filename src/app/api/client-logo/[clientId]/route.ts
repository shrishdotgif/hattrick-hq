import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

const LOGO_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml",
};

// Serves a client's logo via a short-lived signed URL, only to people who can see the client (RLS).
export async function GET(_req: Request, ctx: RouteContext<"/api/client-logo/[clientId]">) {
  const { clientId } = await ctx.params;
  const supabase = await createClient();
  const { data: c } = await supabase.from("clients").select("logo_key").eq("id", clientId).maybeSingle();
  if (!c?.logo_key) return new NextResponse("Not found", { status: 404 });
  // Uploads carry no file type, so give it back from the extension so browsers show it as an image.
  const ext = c.logo_key.split(".").pop()?.toLowerCase() ?? "";
  const type = LOGO_TYPES[ext] ?? null;
  const url = await signDownload(c.logo_key, type);
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, max-age=3000" } });
}
