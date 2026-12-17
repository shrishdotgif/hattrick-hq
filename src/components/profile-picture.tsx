"use client";

import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { requestAvatarUpload, saveAvatar } from "@/app/actions/profile";
import { diagnoseUpload } from "@/app/actions/assets";
import { BLOCKED, putWithProgress } from "./asset-uploader";
import { Avatar } from "./badges";
import type { Profile } from "@/lib/types";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif";
const MAX_INPUT_BYTES = 15 * 1024 * 1024; // before shrinking; a phone photo fits easily
const SIZE = 256; // stored square, sharp on retina at the largest place it's shown (96px)

/** Crops the middle square out of a photo and shrinks it to a small WebP (JPEG where WebP can't be made). */
export async function shrinkToSquare(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Pick an image file (PNG, JPG, WebP or GIF)");
  if (file.size > MAX_INPUT_BYTES) throw new Error("That image is over 15 MB. Pick a smaller one.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This image couldn't be opened. Try a PNG or JPG.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background instead of black in JPEG
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.85));
  const webp = await toBlob("image/webp");
  // Safari ignores the WebP request and hands back a PNG; JPEG is much smaller then.
  const blob = webp?.type === "image/webp" ? webp : await toBlob("image/jpeg");
  if (!blob) throw new Error("This image couldn't be processed. Try another one.");
  return blob;
}

/** Upload / remove flow shared by Settings and the admin People list. */
function useAvatarEditor(person: Person) {
  const [url, setUrl] = useState(person.avatar_url);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setError(null);
    setBusy("upload");
    try {
      const blob = await shrinkToSquare(file);
      const res = await requestAvatarUpload(person.id, { mime: blob.type, size: blob.size });
      if ("error" in res) throw new Error(res.error);
      const asFile = new File([blob], "avatar", { type: blob.type });
      try {
        await putWithProgress(res.url, asFile, () => {});
      } catch (e) {
        if ((e as Error).message !== BLOCKED) throw e;
        const why = await diagnoseUpload({ url: res.url, mime: blob.type }).catch(() => null);
        throw new Error(why?.message || BLOCKED);
      }
      const saved = await saveAvatar(person.id, res.key);
      if ("error" in saved) throw new Error(saved.error);
      setUrl(URL.createObjectURL(blob));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setError(null);
    setBusy("remove");
    const r = await saveAvatar(person.id, null);
    if ("error" in r) setError(r.error ?? "Couldn't remove the picture");
    else setUrl(null);
    setBusy(null);
  }

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept={ACCEPT}
      className="hidden"
      onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
    />
  );
  return { url, busy, error, remove, pick: () => input.current?.click(), fileInput };
}

/** The Profile picture card at the top of Settings. */
export function ProfilePictureCard({ me }: { me: Person }) {
  const { url, busy, error, remove, pick, fileInput } = useAvatarEditor(me);
  return (
    <section className="card p-5">
      <h2 className="text-sm font-semibold text-zinc-900">Profile picture</h2>
      <p className="mt-0.5 text-sm text-zinc-500">Shown next to your name on tasks, comments and notifications.</p>
      <div className="mt-4 flex items-center gap-4">
        <button type="button" onClick={pick} disabled={!!busy} className="group relative shrink-0 rounded-full" aria-label="Change profile picture">
          <Avatar profile={{ ...me, avatar_url: url }} size={72} />
          <span className="absolute inset-0 grid place-items-center rounded-full bg-zinc-950/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
            <Camera size={20} />
          </span>
        </button>
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <div className="flex items-center gap-2">
            <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={pick}>
              {busy === "upload" ? "Uploading…" : url ? "Change picture" : "Upload picture"}
            </button>
            {url && (
              <button type="button" className="text-xs text-zinc-500 hover:text-rose-600" disabled={!!busy} onClick={remove}>
                {busy === "remove" ? "Removing…" : "Remove"}
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-500">PNG, JPG or WebP. It&apos;s cropped to a square from the middle.</p>
        </div>
        {fileInput}
      </div>
      {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
    </section>
  );
}

/** An avatar that people who manage the team can click to change or remove someone's picture. */
export function EditableAvatar({ person, size = 30 }: { person: Person; size?: number }) {
  const { url, busy, error, remove, pick, fileInput } = useAvatarEditor(person);
  return (
    <span className="group relative inline-flex shrink-0">
      <button
        type="button"
        onClick={pick}
        disabled={!!busy}
        className="relative rounded-full"
        title={error ?? `Change ${person.full_name || person.email}'s picture`}
        aria-label={`Change ${person.full_name || person.email}'s picture`}
      >
        <Avatar profile={{ ...person, avatar_url: url }} size={size} />
        <span
          className={`absolute inset-0 grid place-items-center rounded-full bg-zinc-950/45 text-white transition ${busy ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
        >
          <Camera size={Math.round(size * 0.45)} />
        </span>
      </button>
      {url && !busy && (
        <button
          type="button"
          onClick={remove}
          className="absolute -right-1 -top-1 hidden h-4 w-4 place-items-center rounded-full bg-white text-[10px] leading-none text-zinc-500 shadow ring-1 ring-zinc-200 hover:text-rose-600 group-hover:grid"
          aria-label="Remove picture"
          title="Remove picture"
        >
          ×
        </button>
      )}
      {error && <span className="absolute left-0 top-full z-10 mt-1 w-56 rounded bg-rose-50 p-1.5 text-xs text-rose-700 shadow">{error}</span>}
      {fileInput}
    </span>
  );
}
