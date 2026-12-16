"use client";

import { useEffect, useRef, useState } from "react";
import { optionColor } from "@/lib/constants";
import type { Profile } from "@/lib/types";
import { Avatar } from "./badges";

export type ChipOption = { value: string; label: string; color?: string | null; hint?: string | null };

/**
 * Pick several options, shown as chips. Inside a <form> it submits one `name` value per
 * pick plus `name__present`, so clearing every chip is saved too.
 */
export function ChipSelect({
  name,
  options,
  value,
  onChange,
  disabled,
  placeholder = "Pick…",
  multiple = true,
  renderChip,
  renderOption,
  colored = true,
}: {
  name?: string;
  options: ChipOption[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
  multiple?: boolean;
  renderChip?: (o: ChipOption) => React.ReactNode;
  renderOption?: (o: ChipOption) => React.ReactNode;
  colored?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  // Values no longer in the list (e.g. an option an admin removed) still show and can be removed.
  const known = new Map(options.map((o) => [o.value, o]));
  const picked = value.map((v) => known.get(v) ?? { value: v, label: v });
  const matches = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));

  function toggle(v: string) {
    if (!multiple) {
      onChange(value[0] === v ? [] : [v]);
      setOpen(false);
      return;
    }
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  }

  const chipClass = (o: ChipOption) => (colored ? optionColor(o.label, o.color) : "bg-zinc-100 text-zinc-800");

  return (
    <div ref={box} className="relative">
      {name && (
        <>
          <input type="hidden" name={`${name}__present`} value="1" />
          {value.map((v) => (
            <input key={v} type="hidden" name={name} value={v} />
          ))}
        </>
      )}
      <div
        className={`flex min-h-[38px] w-full flex-wrap items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm ${disabled ? "bg-zinc-50" : ""}`}
      >
        {picked.map((o) => (
          <span key={o.value} className={`chip gap-1 !py-1 !text-[13px] ${chipClass(o)}`}>
            {renderChip ? renderChip(o) : o.label}
            {!disabled && (
              <button
                type="button"
                aria-label={`Remove ${o.label}`}
                onClick={() => toggle(o.value)}
                className="-mr-0.5 rounded-full px-0.5 opacity-60 hover:opacity-100"
              >
                ×
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className={`rounded-md px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 ${picked.length ? "" : "flex-1 text-left"}`}
            aria-expanded={open}
          >
            {picked.length ? "+" : placeholder}
          </button>
        )}
        {disabled && !picked.length && <span className="px-1 text-zinc-400">—</span>}
      </div>
      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-auto rounded-lg border border-zinc-200 bg-white p-1 shadow-pop">
          {options.length > 6 && (
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search…"
              className="mb-1 w-full rounded-md border border-zinc-200 px-2 py-1.5 text-sm outline-none focus:border-zinc-400"
            />
          )}
          {matches.length === 0 && <p className="px-2 py-1.5 text-sm text-zinc-400">Nothing to pick. Admins add options in Team &amp; clients → Task fields.</p>}
          {matches.map((o) => {
            const on = value.includes(o.value);
            return (
              <button
                type="button"
                key={o.value}
                onClick={() => toggle(o.value)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-50 ${on ? "bg-zinc-50" : ""}`}
              >
                <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border text-[10px] ${on ? "border-brand-600 bg-brand-600 text-white" : "border-zinc-300"}`}>
                  {on ? "✓" : ""}
                </span>
                {renderOption ? renderOption(o) : <span className={`chip ${chipClass(o)}`}>{o.label}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

type Person = Pick<Profile, "id" | "full_name" | "email" | "avatar_url" | "job_role">;

/** Pick one or several team members; each chip shows the person's role from their profile. */
export function PeopleSelect({
  name,
  people,
  value,
  onChange,
  disabled,
  multiple = true,
  placeholder = "Add people",
}: {
  name?: string;
  people: Person[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  multiple?: boolean;
  placeholder?: string;
}) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const label = (p: Person) => p.full_name || p.email.split("@")[0];
  const opts: ChipOption[] = people.map((p) => ({ value: p.id, label: label(p), hint: p.job_role }));
  const show = (o: ChipOption) => {
    const p = byId.get(o.value);
    return (
      <span className="inline-flex items-center gap-1.5">
        <Avatar profile={p ?? null} size={18} />
        <span className="text-zinc-900">{p ? label(p) : "Former member"}</span>
        {o.hint && <span className="text-zinc-500">· {o.hint}</span>}
      </span>
    );
  };
  return (
    <ChipSelect
      name={name}
      options={opts}
      value={value}
      onChange={onChange}
      disabled={disabled}
      multiple={multiple}
      placeholder={placeholder}
      colored={false}
      renderChip={(o) => show({ ...o, hint: byId.get(o.value)?.job_role })}
      renderOption={show}
    />
  );
}
