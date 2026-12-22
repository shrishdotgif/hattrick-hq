/** A pasted link, made safe to open: adds https:// when missing and refuses anything that isn't a web page. */
export function cleanUrl(raw: string): { url: string } | { error: string } {
  let url = raw.trim();
  if (!url) return { error: "Paste a link" };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  try {
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol)) return { error: "Only web links (https://…) can be added" };
  } catch {
    return { error: "That doesn't look like a link" };
  }
  return { url };
}

/** The name given to a link, or its address when it was left empty. */
export const linkName = (name: string | undefined, url: string) =>
  (name ?? "").trim().slice(0, 200) || url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 120);
