"use client";

import { useEffect, useState, useTransition } from "react";
import { format } from "date-fns";
import { Check, Copy, ExternalLink, Eye, EyeOff, KeyRound, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { deleteLogin, revealLogin, saveLogin } from "@/app/actions/vault";
import type { ClientLogin } from "@/lib/types";
import { Dialog } from "./client-vault";
import { EmptyState } from "./empty-state";

const HIDE_AFTER_MS = 30_000;

/** Copy text that is still being fetched. ClipboardItem keeps Safari's "user clicked" permission across the wait. */
async function copyLater(get: () => Promise<string>) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const text = get();
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) })]);
    return;
  }
  await navigator.clipboard.writeText(await get());
}

export function ClientLogins({ clientId, logins, keyConfigured }: { clientId: string; logins: ClientLogin[]; keyConfigured: boolean }) {
  const [editing, setEditing] = useState<ClientLogin | "new" | null>(null);
  const [shown, setShown] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Revealed passwords hide again on their own.
  useEffect(() => {
    if (!Object.keys(shown).length) return;
    const t = setTimeout(() => setShown({}), HIDE_AFTER_MS);
    return () => clearTimeout(t);
  }, [shown]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  async function fetchPassword(id: string) {
    const r = await revealLogin(id);
    if ("error" in r) throw new Error(r.error);
    return r.password;
  }

  function copy(tag: string, get: () => Promise<string>) {
    setError(null);
    copyLater(get)
      .then(() => setCopied(tag))
      .catch((e) => setError((e as Error).message || "Couldn't copy. Use Reveal and copy it by hand."));
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <KeyRound /> Logins
          {logins.length > 0 && <span className="count bg-zinc-100 text-zinc-600">{logins.length}</span>}
        </h2>
        <button type="button" className="btn btn-sm" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" /> Add login
        </button>
      </div>
      <p className="flex items-center gap-1.5 border-b border-zinc-100 bg-zinc-50/60 px-5 py-2 text-xs text-zinc-500">
        <Lock className="h-3.5 w-3.5 shrink-0" /> Team only. Passwords are encrypted and only shown when you click Reveal or Copy. Clients never see this tab.
      </p>
      {!keyConfigured && (
        <p className="border-b border-amber-100 bg-amber-50 px-5 py-2.5 text-sm text-amber-800">
          Passwords can&apos;t be saved yet: add <code className="font-mono text-xs">VAULT_ENCRYPTION_KEY</code> in Vercel → Settings → Environment Variables, then redeploy.
        </p>
      )}
      {error && <p className="border-b border-rose-100 bg-rose-50 px-5 py-2 text-sm text-rose-700">{error}</p>}

      {logins.length === 0 ? (
        <EmptyState icon={KeyRound} title="No logins saved" compact>
          Keep this client&apos;s social, ads and website logins here instead of in chats and spreadsheets.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {logins.map((l) => {
            const pw = shown[l.id];
            return (
              <li key={l.id} className="group grid gap-x-4 gap-y-2 px-5 py-3.5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-zinc-900">{l.platform}</span>
                    {l.url && (
                      <a href={l.url} target="_blank" rel="noreferrer" className="shrink-0 text-zinc-400 hover:text-zinc-900" title={l.url} aria-label={`Open ${l.platform}`}>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                  {l.notes && <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-xs text-zinc-500">{l.notes}</p>}
                </div>
                <Field label="Username">
                  <span className="truncate font-mono text-[13px] text-zinc-800">{l.username || "—"}</span>
                  {l.username && (
                    <IconButton label={`Copy username for ${l.platform}`} onClick={() => copy(`u${l.id}`, async () => l.username!)}>
                      {copied === `u${l.id}` ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    </IconButton>
                  )}
                </Field>
                <Field label="Password">
                  {l.has_secret ? (
                    <>
                      <span className="truncate font-mono text-[13px] text-zinc-800">{pw ?? "••••••••••"}</span>
                      <IconButton
                        label={pw ? "Hide password" : `Reveal password for ${l.platform}`}
                        disabled={pending}
                        onClick={() => {
                          if (pw !== undefined) {
                            setShown(({ [l.id]: _, ...rest }) => (void _, rest));
                            return;
                          }
                          setError(null);
                          start(async () => {
                            try {
                              const p = await fetchPassword(l.id);
                              setShown((s) => ({ ...s, [l.id]: p }));
                            } catch (e) {
                              setError((e as Error).message);
                            }
                          });
                        }}
                      >
                        {pw !== undefined ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </IconButton>
                      <IconButton label={`Copy password for ${l.platform}`} onClick={() => copy(`p${l.id}`, () => (pw !== undefined ? Promise.resolve(pw) : fetchPassword(l.id)))}>
                        {copied === `p${l.id}` ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </IconButton>
                    </>
                  ) : (
                    <span className="text-[13px] text-zinc-400">Not saved</span>
                  )}
                </Field>
                <div className="flex items-center justify-end gap-0.5 sm:opacity-0 sm:transition sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                  <span className="mr-2 hidden text-[11px] text-zinc-400 lg:inline">Updated {format(new Date(l.updated_at), "d MMM")}</span>
                  <button type="button" className="icon-btn" onClick={() => setEditing(l)} aria-label={`Edit ${l.platform}`} title="Edit">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn hover:!bg-rose-50 hover:!text-rose-600"
                    aria-label={`Delete ${l.platform}`}
                    title="Delete"
                    disabled={pending}
                    onClick={() => {
                      if (!confirm(`Delete the ${l.platform} login? This can't be undone.`)) return;
                      start(async () => {
                        const r = await deleteLogin(l.id);
                        if ("error" in r && r.error) setError(r.error);
                      });
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <LoginForm clientId={clientId} login={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="w-20 shrink-0 text-xs text-zinc-500 sm:hidden">{label}</span>
      {children}
    </div>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-900">
      {children}
    </button>
  );
}

function LoginForm({ clientId, login, onClose }: { clientId: string; login: ClientLogin | null; onClose: () => void }) {
  const [platform, setPlatform] = useState(login?.platform ?? "");
  const [url, setUrl] = useState(login?.url ?? "");
  const [username, setUsername] = useState(login?.username ?? "");
  const [password, setPassword] = useState("");
  const [changePw, setChangePw] = useState(!login?.has_secret);
  const [show, setShow] = useState(false);
  const [notes, setNotes] = useState(login?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <Dialog title={login ? `Edit ${login.platform}` : "Add login"} onClose={onClose}>
      <form
        autoComplete="off"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const r = await saveLogin({
              id: login?.id,
              clientId,
              platform,
              url,
              username,
              password: changePw ? password : undefined,
              notes,
            });
            if ("error" in r && r.error) setError(r.error);
            else onClose();
          });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Platform</span>
            <input autoFocus value={platform} onChange={(e) => setPlatform(e.target.value)} placeholder="Instagram" className="input" list="vault-platforms" />
            <datalist id="vault-platforms">
              {["Instagram", "Facebook", "Meta Business Suite", "LinkedIn", "YouTube", "X (Twitter)", "TikTok", "Google Ads", "Google Analytics", "Website (WordPress)", "Shopify", "Canva"].map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className="label">Login page (optional)</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="instagram.com" className="input" />
          </label>
        </div>
        <label className="block">
          <span className="label">Username or email</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} className="input" autoComplete="off" spellCheck={false} />
        </label>
        <div>
          <span className="label">Password</span>
          {changePw ? (
            <div className="relative">
              <input
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input !pr-10 font-mono"
                autoComplete="new-password"
                spellCheck={false}
                placeholder={login?.has_secret ? "New password (leave empty to remove it)" : ""}
              />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-zinc-400 hover:text-zinc-900" aria-label={show ? "Hide password" : "Show password"}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-500">
              <span>Saved password kept</span>
              <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setChangePw(true)}>
                Change
              </button>
            </div>
          )}
        </div>
        <label className="block">
          <span className="label">Notes (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="input" placeholder="2FA goes to the client's phone; ask before logging in" />
        </label>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={pending || !platform.trim()}>{login ? "Save" : "Add login"}</button>
        </div>
      </form>
    </Dialog>
  );
}
