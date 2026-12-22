import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signDownload } from "@/lib/storage";

const TEXT_LIMIT = 2 * 1024 * 1024;

// Opens or downloads a client file / attachment / client vault file through a short-lived signed link.
// Row-level security decides: the team sees all of it; clients only what they added or the team shared,
// and get "Not found" for the rest.
//   ?download  save with the original name
//   ?text      the first 2 MB as plain text, for previewing subtitles, notes and the like
export async function GET(req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  let { data: f } = await supabase.from("task_files").select("name, storage_key, mime").eq("id", id).maybeSingle();
  // Not a task file: it may be a file in a client's vault.
  if (!f) ({ data: f } = await supabase.from("client_files").select("name, storage_key, mime").eq("id", id).maybeSingle());
  if (!f?.storage_key) return new NextResponse("Not found", { status: 404 });
  const params = new URL(req.url).searchParams;

  if (params.has("text")) {
    const res = await fetch(await signDownload(f.storage_key), { cache: "no-store" });
    if (!res.ok || !res.body) return new NextResponse("Could not read the file", { status: 502 });
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < TEXT_LIMIT) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    await reader.cancel().catch(() => {});
    const bytes = new Uint8Array(Math.min(size, TEXT_LIMIT));
    let at = 0;
    for (const c of chunks) {
      const part = c.subarray(0, Math.min(c.length, bytes.length - at));
      bytes.set(part, at);
      at += part.length;
    }
    return new NextResponse(bytes, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", "X-Truncated": size > TEXT_LIMIT ? "1" : "0" },
    });
  }

  const download = params.has("download");
  const url = await signDownload(f.storage_key, f.mime || "application/octet-stream", download ? f.name : undefined);
  return NextResponse.redirect(url, { headers: { "Cache-Control": "private, max-age=3000" } });
}
