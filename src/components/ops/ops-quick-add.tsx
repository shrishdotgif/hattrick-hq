"use client";

import { CategoryChip, type CategoryColors } from "./ops-bits";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Plus } from "lucide-react";
import { createOpsTask } from "@/app/actions/ops";

const PRI: Record<string, string> = { "!urgent": "urgent", "!high": "high", "!medium": "medium", "!low": "low", "!!": "high", "!!!": "urgent" };

/**
 * Type a task and press Enter. Shortcuts: #Category picks a category, !high / !urgent / !low a priority.
 * New tasks are yours unless you hand them to someone on the task page.
 */
export function OpsQuickAdd({ categories, meId, defaults, categoryColors }: { categories: string[]; meId: string; defaults?: { category?: string | null }; categoryColors?: CategoryColors }) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);

  function parse(raw: string) {
    let category = defaults?.category ?? null;
    let priority: string | undefined;
    const words = raw.split(/\s+/).filter((w) => {
      const lw = w.toLowerCase();
      if (PRI[lw]) {
        priority = PRI[lw];
        return false;
      }
      if (w.startsWith("#") && w.length > 1) {
        const want = lw.slice(1).replace(/[-_]/g, "");
        const hit = categories.find((c) => c.toLowerCase().replace(/[\s-_]/g, "") === want) ?? categories.find((c) => c.toLowerCase().startsWith(want));
        if (hit) {
          category = hit;
          return false;
        }
      }
      return true;
    });
    return { title: words.join(" ").trim(), category, priority };
  }

  function submit() {
    const p = parse(text);
    if (!p.title) return;
    setError(null);
    start(async () => {
      const res = await createOpsTask({ ...p, owner_id: meId, due_date: due || null });
      if ("error" in res) setError(res.error);
      else {
        setText("");
        router.refresh();
        input.current?.focus();
      }
    });
  }

  const preview = text ? parse(text) : null;

  return (
    <div className="card p-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <Plus className="ml-1.5 h-4 w-4 shrink-0 text-violet-500" />
        <input
          ref={input}
          id="ops-quick-add"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task… e.g. Renew Figma seats #Tools !high"
          className="min-w-48 flex-1 bg-transparent px-1 py-1.5 text-sm outline-none placeholder:text-zinc-400"
          aria-label="New task title"
          maxLength={300}
        />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="input !w-auto !py-1 text-sm" aria-label="Due date" />
        <button className="btn btn-sm" disabled={pending || !text.trim()}>
          <CornerDownLeft className="h-3.5 w-3.5" /> Add
        </button>
      </form>
      {(preview?.category || preview?.priority || error) && (
        <div className="flex flex-wrap gap-2 px-8 pb-1 pt-1.5 text-xs">
          {preview?.category && <CategoryChip label={preview.category} colors={categoryColors} />}
          {preview?.priority && <span className="rounded-full bg-orange-50 px-2 py-0.5 font-medium capitalize text-orange-700">{preview.priority}</span>}
          {error && <span className="text-rose-600">{error}</span>}
        </div>
      )}
    </div>
  );
}
