"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImageUp } from "lucide-react";
import { requestBrandingUpload, saveBranding } from "@/app/actions/branding";
import { diagnoseUpload } from "@/app/actions/assets";
import { BLOCKED, putWithProgress } from "./asset-uploader";
import { Logo } from "./logo";

export type BrandingValues = {
  name: string;
  tagline: string;
  showName: boolean;
  logoUrl: string | null;
  faviconUrl: string;
  faviconCustom: boolean;
  editable: boolean;
};

const DEFAULT_NAME = "Hattrick HQ";
// Large enough to stay sharp as the phone home-screen icon too.
const FAVICON_SIZE = 256;

/**
 * Turns a picked picture into a square, transparent PNG tab icon (ICO and SVG files go up as they are),
 * so a big logo file doesn't become a slow favicon.
 */
async function toFavicon(file: File): Promise<Blob> {
  if (file.type === "image/svg+xml" || file.type === "image/x-icon" || file.type === "image/vnd.microsoft.icon" || /\.ico$/i.test(file.name)) {
    return file.type ? file : new Blob([file], { type: "image/x-icon" });
  }
  if (!file.type.startsWith("image/")) throw new Error("Pick an image file (PNG, ICO, SVG, JPG or WebP)");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image couldn't be opened. Try a PNG.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = FAVICON_SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  // Fit the whole picture in the square without cropping; the rest stays transparent.
  const scale = Math.min(FAVICON_SIZE / bitmap.width, FAVICON_SIZE / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  ctx.drawImage(bitmap, (FAVICON_SIZE - w) / 2, (FAVICON_SIZE - h) / 2, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("This image couldn't be processed. Try another one.");
  return blob;
}

async function upload(kind: "logo" | "favicon", blob: Blob) {
  const res = await requestBrandingUpload(kind, { mime: blob.type, size: blob.size });
  if ("error" in res) throw new Error(res.error);
  const file = new File([blob], kind, { type: blob.type });
  try {
    await putWithProgress(res.url, file, () => {});
  } catch (e) {
    if ((e as Error).message !== BLOCKED) throw e;
    const why = await diagnoseUpload({ url: res.url, mime: blob.type }).catch(() => null);
    throw new Error(why?.message || BLOCKED);
  }
  return res.key;
}

/** Team & clients > Workspace: the name, sidebar logo and browser-tab icon everyone sees. */
export function BrandingSettings({ branding }: { branding: BrandingValues }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [name, setName] = useState(branding.name === DEFAULT_NAME ? "" : branding.name);
  const [tagline, setTagline] = useState(branding.tagline);
  const [showName, setShowName] = useState(branding.showName);
  // "keep" = unchanged, "" = removed, otherwise the key of a new upload.
  const [logoKey, setLogoKey] = useState("keep");
  const [faviconKey, setFaviconKey] = useState("keep");
  const [logoPreview, setLogoPreview] = useState<string | null>(branding.logoUrl);
  const [faviconPreview, setFaviconPreview] = useState<string | null>(branding.faviconCustom ? branding.faviconUrl : null);
  const [busy, setBusy] = useState<"logo" | "favicon" | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const faviconInput = useRef<HTMLInputElement>(null);

  async function pick(kind: "logo" | "favicon", file: File) {
    setError(null);
    setSaved(false);
    setBusy(kind);
    try {
      if (kind === "logo") {
        if (!file.type.startsWith("image/")) throw new Error("Pick an image file (PNG, JPG, WebP, GIF or SVG)");
        if (file.size > 2 * 1024 * 1024) throw new Error("Logo must be under 2 MB");
        const key = await upload("logo", file);
        setLogoKey(key);
        setLogoPreview(URL.createObjectURL(file));
      } else {
        const blob = await toFavicon(file);
        const key = await upload("favicon", blob);
        setFaviconKey(key);
        setFaviconPreview(URL.createObjectURL(blob));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      for (const i of [logoInput, faviconInput]) if (i.current) i.current.value = "";
    }
  }

  const shownName = name.trim() || DEFAULT_NAME;

  return (
    <form
      className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData();
        f.set("name", name);
        f.set("tagline", tagline);
        f.set("show_name", String(showName));
        f.set("logo_key", logoKey);
        f.set("favicon_key", faviconKey);
        start(async () => {
          const r = await saveBranding(f);
          if (r && "error" in r && r.error) setError(r.error);
          else {
            setError(null);
            setSaved(true);
            setLogoKey("keep");
            setFaviconKey("keep");
            router.refresh();
          }
        });
      }}
    >
      <div className="space-y-5">
        {!branding.editable && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Workspace branding needs a one-time database update: run supabase/migrations/0015_workspace_branding.sql in the Supabase SQL Editor.
          </p>
        )}

        <section className="card space-y-4 p-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Name</h2>
            <p className="mt-0.5 text-sm text-zinc-500">Shown in the sidebar and at the end of every browser tab title.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ws-name">Workspace name</label>
              <input id="ws-name" className="input" value={name} maxLength={60} placeholder={DEFAULT_NAME} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="ws-tagline">Subtitle</label>
              <input id="ws-tagline" className="input" value={tagline} maxLength={80} placeholder="None" onChange={(e) => setTagline(e.target.value)} />
            </div>
          </div>
        </section>

        <section className="card space-y-4 p-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Logo</h2>
            <p className="mt-0.5 text-sm text-zinc-500">Replaces the mark at the top of the sidebar, on the sign-in page and in the client portal.</p>
          </div>
          <div className="flex items-center gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50">
              {logoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoPreview} alt="" className="h-full w-full object-contain p-1.5" />
              ) : (
                <ImageUp className="h-6 w-6 text-zinc-300" />
              )}
            </span>
            <div className="flex flex-col items-start gap-1.5">
              <div className="flex items-center gap-2">
                <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => logoInput.current?.click()}>
                  {busy === "logo" ? "Uploading…" : logoPreview ? "Change logo" : "Upload logo"}
                </button>
                {logoPreview && !busy && (
                  <button
                    type="button"
                    className="text-xs text-zinc-500 hover:text-rose-600"
                    onClick={() => {
                      setLogoKey("");
                      setLogoPreview(null);
                      setSaved(false);
                    }}
                  >
                    Use the default
                  </button>
                )}
              </div>
              <p className="text-xs text-zinc-500">PNG, SVG, JPG or WebP, up to 2 MB. A transparent background looks best.</p>
            </div>
            <input
              ref={logoInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && pick("logo", e.target.files[0])}
            />
          </div>
          {logoPreview && (
            <label className="flex items-start gap-2.5 text-sm text-zinc-700">
              <input type="checkbox" className="mt-0.5" checked={!showName} onChange={(e) => { setShowName(!e.target.checked); setSaved(false); }} />
              <span>
                Show only the logo in the sidebar
                <span className="block text-xs text-zinc-500">For a wide logo that already includes the name.</span>
              </span>
            </label>
          )}
        </section>

        <section className="card space-y-4 p-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Browser tab icon</h2>
            <p className="mt-0.5 text-sm text-zinc-500">The favicon shown in browser tabs, bookmarks and history, and the app icon on phones. Without one, phones use the logo.</p>
          </div>
          <div className="flex items-center gap-4">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-zinc-200 bg-zinc-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={faviconPreview ?? "/favicon.ico"} alt="" className="h-8 w-8 object-contain" />
            </span>
            <div className="flex flex-col items-start gap-1.5">
              <div className="flex items-center gap-2">
                <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => faviconInput.current?.click()}>
                  {busy === "favicon" ? "Uploading…" : faviconPreview ? "Change icon" : "Upload icon"}
                </button>
                {faviconPreview && !busy && (
                  <button
                    type="button"
                    className="text-xs text-zinc-500 hover:text-rose-600"
                    onClick={() => {
                      setFaviconKey("");
                      setFaviconPreview(null);
                      setSaved(false);
                    }}
                  >
                    Use the default
                  </button>
                )}
              </div>
              <p className="text-xs text-zinc-500">A square PNG, ICO or SVG. Pictures are fitted into a square.</p>
            </div>
            <input
              ref={faviconInput}
              type="file"
              accept="image/png,image/x-icon,image/vnd.microsoft.icon,.ico,image/svg+xml,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && pick("favicon", e.target.files[0])}
            />
          </div>
        </section>

        <div className="flex items-center gap-3">
          <button className="btn" disabled={pending || !!busy || !branding.editable}>
            {pending ? "Saving…" : "Save"}
          </button>
          {saved && !error && <span className="text-sm text-emerald-600">Saved. Everyone sees it on their next page load.</span>}
          {error && <span className="text-sm text-rose-600">{error}</span>}
        </div>
      </div>

      <aside className="space-y-3">
        <div className="eyebrow">Preview</div>
        <div className="card p-4">
          <div className="text-[11px] text-zinc-400">Sidebar</div>
          <div className="mt-2 rounded-lg border border-zinc-200/80 bg-white/70 p-3">
            <Logo branding={{ name: shownName, tagline, showName: showName || !logoPreview, logoUrl: logoPreview }} sub={tagline || undefined} />
          </div>
          <div className="mt-4 text-[11px] text-zinc-400">Browser tab</div>
          <div className="mt-2 flex max-w-full items-center gap-2 rounded-t-lg border border-b-0 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={faviconPreview ?? "/favicon.ico"} alt="" className="h-4 w-4 shrink-0 object-contain" />
            <span className="truncate">Calendar · {shownName}</span>
          </div>
        </div>
      </aside>
    </form>
  );
}
