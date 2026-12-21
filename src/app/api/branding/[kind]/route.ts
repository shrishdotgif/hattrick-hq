import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  svg: "image/svg+xml", ico: "image/x-icon",
};

// Serves the workspace logo or favicon. Open to everyone (the sign-in page and the browser's
// tab icon load it before anyone is signed in); the address changes with every new upload.
export async function GET(_req: Request, ctx: RouteContext<"/api/branding/[kind]">) {
  const { kind } = await ctx.params;
  if (kind !== "logo" && kind !== "favicon") return new NextResponse("Not found", { status: 404 });
  const supabase = await createClient();
  const { data } = await supabase.from("workspace_branding").select("logo_key,favicon_key").maybeSingle();
  const key = kind === "logo" ? data?.logo_key : data?.favicon_key;
  if (!key) {
    // Browsers ask for the favicon on their own, so fall back to the built-in one instead of a broken icon.
    if (kind === "favicon") return NextResponse.redirect(new URL("/favicon.ico", _req.url));
    return new NextResponse("Not found", { status: 404 });
  }
  const ext = key.split(".").pop()?.toLowerCase() ?? "";
  const url = await signDownload(key, TYPES[ext] ?? null);
  return NextResponse.redirect(url, { headers: { "Cache-Control": "public, max-age=3000" } });
}
