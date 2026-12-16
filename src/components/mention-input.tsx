"use client";

import { useRef, useState } from "react";
import type { Profile } from "@/lib/types";
import { Avatar } from "./badges";

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role" | "kind">;

/**
 * Textarea with @mention autocomplete. The user sees "@Name"; picked people are
 * reported through onPick and expanded to @[Name](uuid) on submit (see encodeMentions).
 */
export function encodeMentions(text: string, picked: { id: string; name: string }[]) {
  let out = text;
  for (const p of [...picked].sort((a, b) => b.name.length - a.name.length)) {
    out = out.split(`@${p.name}`).join(`@[${p.name}](${p.id})`);
  }
  return out;
}

export function MentionInput({
  value,
  onChange,
  people,
  placeholder,
  onSubmit,
  autoFocus,
  onPick,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick?: (p: { id: string; name: string }) => void;
  people: Person[];
  placeholder?: string;
  onSubmit?: () => void;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const name = (p: Person) => p.full_name || p.email.split("@")[0];
  const matches =
    query === null
      ? []
      : people
          .filter((p) => (name(p) + " " + p.email).toLowerCase().includes(query.toLowerCase()))
          .slice(0, 6);

  function detect(text: string, caret: number) {
    const before = text.slice(0, caret);
    const m = before.match(/(^|\s)@([^\s@\[\]()]*)$/);
    setQuery(m ? m[2] : null);
    setActive(0);
  }

  function pick(p: Person) {
    const el = ref.current!;
    const caret = el.selectionStart;
    const before = value.slice(0, caret).replace(/@([^\s@\[\]()]*)$/, `@${name(p)} `);
    onPick?.({ id: p.id, name: name(p) });
    const next = before + value.slice(caret);
    onChange(next);
    setQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length);
    });
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder ?? "Write a comment… use @ to mention someone"}
        rows={3}
        className="input resize-y"
        onChange={(e) => {
          onChange(e.target.value);
          detect(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (matches.length) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % matches.length);
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + matches.length) % matches.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(matches[active]);
              return;
            }
            if (e.key === "Escape") {
              setQuery(null);
              return;
            }
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onSubmit?.();
          }
        }}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
      />
      {matches.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-pop">
          {matches.map((p, i) => (
            <button
              type="button"
              key={p.id}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm ${i === active ? "bg-brand-50 text-brand-900" : ""}`}
            >
              <Avatar profile={p} size={20} />
              <span className="font-medium">{name(p)}</span>
              <span className="text-xs text-zinc-500">{p.kind === "client" ? "Client" : p.job_role ?? ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
