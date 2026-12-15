import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

// Serves a client's logo via a short-lived signed URL, only to people who can see the client (RLS).
export async function GET(_req: Request, ctx: RouteContext<"/api/client-logo/[clientId]">) {
  const { clientId } = await ctx.params;
  const supabase = await createClient();
  const { data: c } = await supabase.from("clients").select("logo_key").eq("id", clientId).maybeSingle();
  if (!c?.logo_key) return new NextResponse("Not found", { status: 404 });
  const url = await signDownload(c.logo_key);
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, max-age=3000" } });
}
