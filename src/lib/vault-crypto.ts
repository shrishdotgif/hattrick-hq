import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Client login passwords are encrypted here, on the server, before they reach the database
// (AES-256-GCM). The key lives only in Vercel (VAULT_ENCRYPTION_KEY), so a database export or a
// leaked Supabase key shows nothing readable. Losing or changing the key makes saved passwords
// unreadable, so keep a copy of it somewhere safe.

function key() {
  const raw = process.env.VAULT_ENCRYPTION_KEY?.trim();
  if (!raw || raw.length < 16) return null;
  return createHash("sha256").update(raw).digest();
}

export const vaultKeyConfigured = () => key() !== null;

export function encryptSecret(plain: string) {
  const k = key();
  if (!k) throw new Error("NO_KEY");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

export function decryptSecret(stored: string) {
  const k = key();
  if (!k) throw new Error("NO_KEY");
  const [v, iv, tag, data] = stored.split(":");
  if (v !== "v1" || !iv || !tag || data === undefined) throw new Error("BAD_FORMAT");
  const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
}
