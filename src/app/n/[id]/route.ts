import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Opens a notification: marks it read and redirects to the right page for the viewer.
export async function GET(req: Request, ctx: RouteContext<"/n/[id]">) {
  const { id } = await ctx.params;
  const origin = new URL(req.url).origin;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);
  const { data: n } = await supabase.from("notifications").select("*").eq("id", id).maybeSingle();
  if (!n) return NextResponse.redirect(`${origin}/`);
  // A background prefetch is not a click: only mark it read when the person opens it.
  const h = req.headers;
  const prefetch = h.get("next-router-prefetch") || h.get("purpose") === "prefetch" || h.get("sec-purpose")?.includes("prefetch");
  if (!prefetch && !n.read_at) {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
    revalidatePath("/", "layout");
  }
  const { data: me } = await supabase.from("profiles").select("kind").eq("id", user.id).single();
  const base = me?.kind === "client" ? "/portal/posts" : "/tasks";
  const path = n.asset_id ? `${base}/${n.task_id}/assets/${n.asset_id}` : n.task_id ? `${base}/${n.task_id}` : "/";
  return NextResponse.redirect(`${origin}${path}`);
}
