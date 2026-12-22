import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";
import { renderAppIcon } from "@/lib/app-icon";

const SIZES = [180, 192, 512];

/**
 * The home-screen icon, made from the uploaded tab icon, or else the logo. Open to everyone,
 * because phones fetch it without signing in. Falls back to the built-in icon.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const size = SIZES.find((s) => s === Number(params.get("size"))) ?? 192;
  const maskable = params.has("maskable");

  const supabase = await createClient();
  const { data } = await supabase.from("workspace_branding").select("logo_key,favicon_key").maybeSingle();
  for (const key of [data?.favicon_key, data?.logo_key]) {
    if (!key) continue;
    try {
      const file = await fetch(await signDownload(key), { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!file.ok) continue;
      const png = await renderAppIcon(Buffer.from(await file.arrayBuffer()), size, maskable);
      return new NextResponse(new Uint8Array(png), {
        headers: {
          "Content-Type": "image/png",
          // With a version in the address, a new upload gets a new address.
          "Cache-Control": params.has("v") ? "public, max-age=604800, s-maxage=604800" : "public, max-age=3600",
        },
      });
    } catch {
      // For example an .ico file, which can't be resized here: try the logo instead.
    }
  }
  const builtIn = size === 180 ? "/apple-touch-icon.png" : `/icon-${size}.png`;
  return NextResponse.redirect(new URL(builtIn, req.url), { headers: { "Cache-Control": "public, max-age=300" } });
}
