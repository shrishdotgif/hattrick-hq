import "server-only";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Works with Cloudflare R2 (recommended) or any S3-compatible storage.

// Values pasted into the Vercel dashboard often pick up a stray space or line break.
const env = (name: string) => process.env[name]?.trim() || undefined;
const bucket = () => env("S3_BUCKET")!;

// Cloudflare shows the S3 address with the bucket name on the end
// (https://<account>.r2.cloudflarestorage.com/hattrick-assets). Pasting that into S3_ENDPOINT
// makes every link point at the wrong place, so take the bucket back off.
export function storageEndpoint() {
  const raw = env("S3_ENDPOINT");
  if (!raw) return undefined;
  try {
    const u = new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`);
    const b = env("S3_BUCKET");
    if (b && u.hostname.startsWith(`${b}.`) && u.hostname.endsWith(".r2.cloudflarestorage.com")) {
      u.hostname = u.hostname.slice(b.length + 1);
    }
    let path = u.pathname.replace(/\/+$/, "");
    if (b && path.endsWith(`/${b}`)) path = path.slice(0, -(b.length + 1));
    return `${u.protocol}//${u.host}${path}`;
  } catch {
    return raw;
  }
}

let client: S3Client | null = null;
function s3() {
  if (!client) {
    const endpoint = storageEndpoint();
    const isR2 = !!endpoint && new URL(endpoint).hostname.endsWith(".r2.cloudflarestorage.com");
    client = new S3Client({
      region: env("S3_REGION") || "auto",
      endpoint,
      // R2 documents the path-style address (account host + /bucket), so use it there.
      forcePathStyle: env("S3_FORCE_PATH_STYLE") === "true" || isR2,
      // Newer AWS SDKs put a checksum of an empty body into presigned upload links,
      // which R2 then rejects for every real file. Only add checksums when required.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: env("S3_ACCESS_KEY_ID")!,
        secretAccessKey: env("S3_SECRET_ACCESS_KEY")!,
      },
    });
  }
  return client;
}

export function storageConfigured() {
  return Boolean(env("S3_ENDPOINT") && env("S3_BUCKET") && env("S3_ACCESS_KEY_ID") && env("S3_SECRET_ACCESS_KEY"));
}

// The upload link signs nothing but the address, and the browser sends the file with no
// extra headers (not even Content-Type). That keeps the bucket's CORS check down to
// "is this website allowed to PUT", so AllowedHeaders can't be the thing that's wrong.
// The file type is stored in our database and given back when the file is downloaded.
export async function signUpload(key: string) {
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: 60 * 30 });
}

export async function signDownload(key: string, contentType?: string | null, downloadAs?: string) {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentType: contentType || undefined,
      // "Save as" with the original file name, instead of opening in the browser.
      ResponseContentDisposition: downloadAs
        ? `attachment; filename="${downloadAs.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(downloadAs)}`
        : undefined,
    }),
    { expiresIn: 60 * 60 * 6 },
  );
}

export async function deleteObject(key: string) {
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

export type StoredObject = { key: string; size: number; modified: string | null };

/** Everything stored under a prefix, however many files there are. */
export async function listObjects(prefix: string) {
  const out: StoredObject[] = [];
  let next: string | undefined;
  do {
    const page = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: next }));
    for (const o of page.Contents ?? [])
      if (o.Key) out.push({ key: o.Key, size: o.Size ?? 0, modified: o.LastModified?.toISOString() ?? null });
    next = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (next);
  return out;
}

/** Deletes many files, a few at a time. Returns the keys that couldn't be deleted. */
export async function deleteObjects(keys: string[]) {
  const failed: string[] = [];
  for (let i = 0; i < keys.length; i += 20) {
    const batch = keys.slice(i, i + 20);
    const results = await Promise.allSettled(batch.map(deleteObject));
    results.forEach((r, n) => r.status === "rejected" && failed.push(batch[n]));
  }
  return failed;
}

/**
 * Deletes everything stored for a task that has just been deleted: every deliverable version,
 * PDF covers, client files, attachments, and uploads that never finished saving. They all live
 * under tasks/<task id>/. Vault files live under clients/ and are never touched.
 * `keep` holds keys that something else still uses. Returns how many files couldn't be deleted.
 */
export async function deleteTaskObjects(taskId: string, keep: ReadonlySet<string>) {
  // An empty or partial id would match other tasks' files.
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(taskId)) throw new Error("Invalid task id");
  const keys = (await listObjects(`tasks/${taskId}/`)).map((o) => o.key).filter((k) => !keep.has(k));
  return (await deleteObjects(keys)).length;
}

const xmlCode = (body: string) => /<Code>([^<]+)<\/Code>/.exec(body)?.[1] ?? "";

/**
 * When the browser can't upload, it only says "network error". Work out the real reason from
 * the server, where nothing is hidden: first try the same credentials with a tiny test file
 * (separates a wrong key, wrong bucket or read-only token from a CORS problem), then ask the
 * bucket the same CORS question the browser asks.
 */
export async function explainUploadFailure(uploadUrl: string, origin: string, contentType: string) {
  const endpoint = storageEndpoint();
  let target: URL;
  try {
    target = new URL(uploadUrl);
  } catch {
    return "The upload link was not valid.";
  }
  // Only ever probe our own storage.
  if (!endpoint || new URL(endpoint).host !== target.host) return null;

  // 1. Can the server itself upload with these credentials? No browser, no CORS involved.
  const testKey = `_diagnostics/${crypto.randomUUID()}.txt`;
  try {
    const put = await fetch(await signUpload(testKey), {
      method: "PUT",
      body: "ok",
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (put.ok) {
      await deleteObject(testKey).catch(() => {});
    } else {
      const body = (await put.text().catch(() => "")).slice(0, 500);
      const code = xmlCode(body);
      if (code === "NoSuchBucket" || put.status === 404) {
        return `The bucket "${bucket()}" was not found at ${endpoint}. Check S3_BUCKET and S3_ENDPOINT in Vercel (EU buckets need the .eu. address).`;
      }
      if (code === "InvalidAccessKeyId") {
        return `Cloudflare doesn't recognise the access key. Check S3_ACCESS_KEY_ID in Vercel (copy it again from R2 → Manage API tokens, with no spaces).`;
      }
      if (code === "SignatureDoesNotMatch") {
        return `The secret key doesn't match the access key. Check S3_SECRET_ACCESS_KEY in Vercel (copy it again, with no spaces). If you no longer have it, create a new R2 API token and update both keys.`;
      }
      if (put.status === 401 || put.status === 403) {
        return `This is a permissions problem, not CORS: Cloudflare refused a test upload made with the saved keys (${code || put.status}). Open R2 → Manage API tokens and check the token has "Object Read & Write" (not Read only) and covers the bucket "${bucket()}". If unsure, create a new token with Object Read & Write for this bucket and put its keys into S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY in Vercel, then redeploy.`;
      }
      return `Cloudflare refused a test upload (${put.status} ${code}). ${body.slice(0, 200)}`;
    }
  } catch {
    return `The storage address (S3_ENDPOINT = ${endpoint}) could not be reached. Check it in Vercel; for R2 it looks like https://<account-id>.r2.cloudflarestorage.com (EU buckets use <account-id>.eu.r2.cloudflarestorage.com).`;
  }

  // 2. Credentials work, so it really is the browser-side CORS check.
  let res: Response;
  try {
    res = await fetch(target, {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "PUT" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
  } catch {
    return null;
  }
  const allowOrigin = res.headers.get("access-control-allow-origin");
  const allowMethods = (res.headers.get("access-control-allow-methods") ?? "").toUpperCase();
  if (!allowOrigin) {
    return `The keys and bucket are fine, but the bucket's CORS policy doesn't allow uploads from ${origin} (storage answered ${res.status}). In Cloudflare → R2 → ${bucket()} → Settings → CORS policy, make sure "${origin}" is listed exactly under AllowedOrigins (no slash at the end) and PUT is under AllowedMethods, click Save, then wait a minute and try again.`;
  }
  if (allowOrigin !== "*" && allowOrigin !== origin) {
    return `The bucket's CORS policy allows ${allowOrigin} but this page is ${origin}. Add "${origin}" to AllowedOrigins.`;
  }
  if (allowMethods && !allowMethods.includes("PUT")) {
    return `The bucket's CORS policy doesn't allow PUT. Add "PUT" to AllowedMethods.`;
  }
  return `The keys, bucket and CORS settings all look correct, so the upload was probably blocked on this computer (a VPN, firewall or browser extension) or the connection dropped. File type: ${contentType || "unknown"}. Try again on another network or browser.`;
}
