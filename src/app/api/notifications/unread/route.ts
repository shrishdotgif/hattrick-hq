import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// The unread count for the signed-in person, read by the live badge in the nav.
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return NextResponse.json({ unread: 0 }, { status: 401 });
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", id)
    .is("read_at", null);
  return NextResponse.json({ unread: count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
