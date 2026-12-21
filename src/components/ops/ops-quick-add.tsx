"use client";

import { CategoryChip, type CategoryColors } from "./ops-bits";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Plus } from "lucide-react";
import { createOpsTask } from "@/app/actions/ops";
import { Avatar } from "@/components/badges";
import type { Profile } from "@/lib/types";

const PRI: Record<string, string> = { "!urgent": "urgent", "!high": "high", "!medium": "medium", "!low": "low", "!!": "high", "!!!": "urgent" };

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url">;

/** Lowercase letters and digits only, so "@priya-s", "@PriyaS" and "@priya_s" all compare the same. */
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function nameOf(p: Person) {
  return p.full_name || p.email.split("@")[0];
}

/** The words someone can be called by after an @: first name, full name, or email name. */
function handles(p: Person) {
  const full = p.full_name ?? "";
  return [squash(full.split(/\s+/)[0] ?? ""), squash(full), squash(p.email.split("@")[0])].filter(Boolean);
}

/** Exact match on any handle first, then the first person a handle starts with. */
function findPerson(people: Person[], want: string) {
  if (!want) return undefined;
  return people.find((p) => handles(p).includes(want)) ?? people.find((p) => handles(p).some((h) => h.startsWith(want)));
}

function findCategory(categories: string[], want: string) {
  if (!want) return undefined;
  return categories.find((c) => squash(c) === want) ?? categories.find((c) => squash(c).startsWith(want));
}

/**
 * Type a task and press Enter. Shortcuts: #Category picks a category, @name the person it's for
 * (@me for yourself), !high / !urgent / !low a priority. Typing # or @ suggests matches; Tab or Enter picks one.
 * Without an @, new tasks are yours.
 */
export function OpsQuickAdd({
  categories,
  people = [],
  meId,
  defaults,
  categoryColors,
}: {
  categories: string[];
  people?: Person[];
  meId: string;
  defaults?: { category?: string | null };
  categoryColors?: CategoryColors;
}) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);

  /** What to type after the @ for each person: their first name, or full name when two share one. */
  const tokenFor = useMemo(() => {
    const firsts = new Map<string, number>();
    for (const p of people) {
      const f = handles(p)[0];
      firsts.set(f, (firsts.get(f) ?? 0) + 1);
    }
    return (p: Person) => {
      if (p.id === meId) return "me";
      const first = (p.full_name ?? "").split(/\s+/)[0];
      return first && firsts.get(squash(first)) === 1 ? first : (p.full_name ?? "").replace(/\s+/g, "") || p.email.split("@")[0];
    };
  }, [people, meId]);

  function parse(raw: string) {
    let category = defaults?.category ?? null;
    let priority: string | undefined;
    let owner: Person | undefined;
    const words = raw.split(/\s+/).filter((w) => {
      const lw = w.toLowerCase();
      if (PRI[lw]) {
        priority = PRI[lw];
        return false;
      }
      if (w.startsWith("#") && w.length > 1) {
        const hit = findCategory(categories, squash(w.slice(1)));
        if (hit) {
          category = hit;
          return false;
        }
      }
      if (w.startsWith("@") && w.length > 1) {
        const want = squash(w.slice(1));
        const hit = want === "me" ? people.find((p) => p.id === meId) ?? ({ id: meId } as Person) : findPerson(people, want);
        if (hit) {
          owner = hit;
          return false;
        }
      }
      return true;
    });
    return { title: words.join(" ").trim(), category, priority, owner };
  }

  // The word being typed, when it's a # or @ shortcut, and what it could be.
  const last = /(^|\s)([#@])(\S*)$/.exec(text);
  const token = last ? last[2] + last[3] : null;
  const suggestions: { key: string; insert: string; label: string; person?: Person }[] =
    !last || token === dismissed
      ? []
      : last[2] === "#"
        ? categories
            .filter((c) => squash(c).startsWith(squash(last[3])) || squash(c).includes(squash(last[3])))
            .slice(0, 6)
            .map((c) => ({ key: c, insert: `#${c.replace(/\s+/g, "")}`, label: c }))
        : [...people]
            .sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : 0))
            .filter((p) => {
              const want = squash(last[3]);
              return !want || handles(p).some((h) => h.startsWith(want)) || (p.id === meId && "me".startsWith(want));
            })
            .slice(0, 6)
            .map((p) => ({ key: p.id, insert: `@${tokenFor(p)}`, label: p.id === meId ? `${nameOf(p)} (you)` : nameOf(p), person: p }));
  const open = suggestions.length > 0;
  const sel = Math.min(active, suggestions.length - 1);

  function pick(i: number) {
    const s = suggestions[i];
    if (!s || !last) return;
    setText(text.slice(0, text.length - last[2].length - last[3].length) + s.insert + " ");
    setActive(0);
    input.current?.focus();
  }

  function submit() {
    const { owner, ...p } = parse(text);
    if (!p.title) return;
    setError(null);
    start(async () => {
      const res = await createOpsTask({ ...p, owner_id: owner?.id ?? meId, due_date: due || null });
      if ("error" in res) setError(res.error);
      else {
        setText("");
        router.refresh();
        input.current?.focus();
      }
    });
  }

  const preview = text ? parse(text) : null;
  const ownerShown = preview?.owner && preview.owner.id !== meId ? preview.owner : null;

  return (
    <div className="card p-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="relative flex flex-wrap items-center gap-2"
      >
        <Plus className="ml-1.5 h-4 w-4 shrink-0 text-violet-500" />
        <input
          ref={input}
          id="ops-quick-add"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            setDismissed(null);
          }}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((sel + (e.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
            } else if (e.key === "Tab" || e.key === "Enter") {
              e.preventDefault();
              pick(sel);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setDismissed(token);
            }
          }}
          onBlur={() => setDismissed(token)}
          placeholder="Add a task… e.g. Renew Figma seats #Tools @Priya !high"
          className="min-w-48 flex-1 bg-transparent px-1 py-1.5 text-sm outline-none placeholder:text-zinc-400"
          aria-label="New task title"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="ops-quick-add-suggest"
          role="combobox"
          autoComplete="off"
          maxLength={300}
        />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="input !w-auto !py-1 text-sm" aria-label="Due date" />
        <button className="btn btn-sm" disabled={pending || !text.trim()}>
          <CornerDownLeft className="h-3.5 w-3.5" /> Add
        </button>
        {open && (
          <ul
            id="ops-quick-add-suggest"
            role="listbox"
            className="absolute left-7 top-full z-30 mt-1 w-64 overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 text-sm shadow-lg"
          >
            {suggestions.map((s, i) => (
              <li
                key={s.key}
                role="option"
                aria-selected={i === sel}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(i);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 ${i === sel ? "bg-violet-50 text-violet-900" : "text-zinc-700"}`}
              >
                {s.person ? <Avatar profile={s.person} size={20} /> : <CategoryChip label={s.label} colors={categoryColors} className="text-xs" />}
                {s.person && <span className="truncate">{s.label}</span>}
              </li>
            ))}
          </ul>
        )}
      </form>
      {(preview?.category || preview?.priority || ownerShown || error) && (
        <div className="flex flex-wrap items-center gap-2 px-8 pb-1 pt-1.5 text-xs">
          {preview?.category && <CategoryChip label={preview.category} colors={categoryColors} />}
          {ownerShown && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 py-0.5 pl-0.5 pr-2 font-medium text-zinc-700">
              <Avatar profile={ownerShown} size={18} /> {nameOf(ownerShown)}
            </span>
          )}
          {preview?.priority && <span className="rounded-full bg-orange-50 px-2 py-0.5 font-medium capitalize text-orange-700">{preview.priority}</span>}
          {error && <span className="text-rose-600">{error}</span>}
        </div>
      )}
    </div>
  );
}
