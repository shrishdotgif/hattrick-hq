"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { requestClientLogoUpload, saveClientDetails } from "@/app/actions/admin";
import { CLIENT_COLORS } from "@/lib/constants";
import type { Client } from "@/lib/types";
import { diagnoseUpload } from "@/app/actions/assets";
import { BLOCKED, putWithProgress } from "./asset-uploader";
import { Pencil, X } from "lucide-react";
import { clientLogoUrl } from "./badges";

/** "Edit" button that opens a form for the client's name, logo, colour and contact details. Only for roles that can manage clients. */
export function EditClientButton({ client, className = "btn-secondary", label = "Edit client" }: { client: Client; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Pencil className="h-3.5 w-3.5" /> {label}
      </button>
      {open && <EditClientDialog client={client} onClose={() => setOpen(false)} />}
    </>
  );
}

function EditClientDialog({ client, onClose }: { client: Client; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(client.name);
  const [color, setColor] = useState(client.color);
  // "keep" = unchanged, "" = removed, otherwise the key of a new upload.
  const [logoKey, setLogoKey] = useState("keep");
  const [preview, setPreview] = useState<string | null>(clientLogoUrl(client));
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function pickLogo(file: File) {
    setError(null);
    setUploading(true);
    try {
      const res = await requestClientLogoUpload(client.id, { filename: file.name, mime: file.type, size: file.size });
      if ("error" in res) throw new Error(res.error);
      try {
        await putWithProgress(res.url, file, () => {});
      } catch (e) {
        if ((e as Error).message !== BLOCKED) throw e;
        const why = await diagnoseUpload({ url: res.url, mime: file.type }).catch(() => null);
        throw new Error(why?.message || BLOCKED);
      }
      setLogoKey(res.key);
      setPreview(URL.createObjectURL(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-zinc-950/40 p-3 backdrop-blur-[2px] sm:p-10"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        className="card w-full max-w-md space-y-4 p-6 shadow-pop"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          f.set("name", name);
          f.set("color", color);
          f.set("logo_key", logoKey);
          start(async () => {
            const r = await saveClientDetails(client.id, f);
            if (r && "error" in r && r.error) setError(r.error);
            else {
              onClose();
              router.refresh();
            }
          });
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="section-title">Edit client</h2>
          <button type="button" onClick={onClose} className="icon-btn" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="label">Logo</label>
          <div className="flex items-center gap-3">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="h-16 w-16 rounded-2xl bg-white object-cover" style={{ boxShadow: `0 0 0 2px ${color}` }} />
            ) : (
              <span
                className="grid h-16 w-16 place-items-center rounded-2xl text-xl font-semibold text-white shadow-xs"
                style={{ background: color }}
              >
                {name.trim()[0]?.toUpperCase() ?? "?"}
              </span>
            )}
            <div className="flex flex-col items-start gap-1">
              <button type="button" className="btn-secondary btn-sm" disabled={uploading} onClick={() => fileInput.current?.click()}>
                {uploading ? "Uploading…" : preview ? "Change logo" : "Upload logo"}
              </button>
              {preview && !uploading && (
                <button
                  type="button"
                  className="text-xs text-zinc-400 hover:text-rose-600"
                  onClick={() => {
                    setLogoKey("");
                    setPreview(null);
                  }}
                >
                  Remove logo
                </button>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && pickLogo(e.target.files[0])}
              />
            </div>
          </div>
          <p className="mt-1 text-xs text-zinc-500">A square image works best. Up to 5 MB.</p>
        </div>

        <div>
          <label className="label">Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required className="input" />
        </div>

        <div>
          <label className="label">Colour</label>
          <div className="flex flex-wrap items-center gap-1.5">
            {CLIENT_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setColor(c)}
                className={`h-6 w-6 rounded-full ${color.toLowerCase() === c ? "ring-2 ring-zinc-900 ring-offset-2 ring-offset-white" : ""}`}
                style={{ background: c }}
                aria-label={c}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              title="Custom colour"
              className="h-6 w-6 cursor-pointer rounded-full border-0 p-0"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Contact person</label>
            <input name="contact_name" defaultValue={client.contact_name ?? ""} className="input" placeholder="Optional" />
          </div>
          <div>
            <label className="label">Contact email</label>
            <input name="contact_email" type="email" defaultValue={client.contact_email ?? ""} className="input" placeholder="Optional" />
          </div>
        </div>
        <div>
          <label className="label">Website or Instagram</label>
          <input name="website" defaultValue={client.website ?? ""} className="input" placeholder="Optional" />
        </div>

        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button disabled={pending || uploading} className="btn">
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}
