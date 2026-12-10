export const MENTION_RE = /@\[([^\]]*)\]\(([0-9a-fA-F-]{36})\)/g;

export function mentionedIds(body: string): string[] {
  return [...new Set([...body.matchAll(MENTION_RE)].map((m) => m[2]))];
}

/** Plain-text version of a comment body ("@[Ana](id)" -> "@Ana"). */
export function plainBody(body: string) {
  return body.replace(MENTION_RE, "@$1");
}
