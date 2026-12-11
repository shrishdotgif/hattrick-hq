import { Fragment } from "react";
import { MENTION_RE } from "@/lib/mentions";

/** Renders a comment body, highlighting @mentions. */
export function RichBody({ body }: { body: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of body.matchAll(new RegExp(MENTION_RE.source, "g"))) {
    if (m.index! > last) parts.push(body.slice(last, m.index));
    parts.push(
      <span key={m.index} className="rounded bg-brand-50 px-1 font-medium text-brand-700">
        @{m[1]}
      </span>,
    );
    last = m.index! + m[0].length;
  }
  if (last < body.length) parts.push(body.slice(last));
  return (
    <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-800">
      {parts.map((p, i) => (
        <Fragment key={i}>{p}</Fragment>
      ))}
    </div>
  );
}
