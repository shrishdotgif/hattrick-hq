/** Only a path on this site, so a link or cookie can't send anyone elsewhere. */
export function safeNext(path: string | null | undefined) {
  if (!path?.startsWith("/")) return "/";
  // Parsed the way a browser would, which catches "//site", "/\\site", "/.//site" and hidden tabs.
  const base = "http://hq.invalid";
  try {
    const url = new URL(path, base);
    return url.origin === base && !url.pathname.startsWith("//") ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

/** Supabase's own wording when a sign-in started somewhere this browser can't see. */
export function isLostSignIn(message: string) {
  return /code verifier|PKCE|flow state|auth code/i.test(message);
}
