"use client";

import { useTransition, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { setTaskField } from "@/app/actions/tasks";
import { optionColor } from "@/lib/constants";
import type { StageChoice } from "@/lib/field-setup";
import { PriorityBars } from "./workflow-badges";
import { useWorkflow } from "./workflow-provider";

const SIGN_OFF = new Set(["internally_approved", "approved", "scheduled", "published"]);

/** "card": the slightly taller chip without an arrow, used on phone task cards. */
type Look = "chip" | "card";

/**
 * A chip you can change in place. The browser's own pick-list lies invisibly over the chip, so the
 * chip is only as wide as the value it shows (a plain select is as wide as its longest option).
 */
function ChipPicker({
  taskId,
  field,
  value,
  name,
  color,
  look = "chip",
  iconOnly = false,
  options,
  children,
}: {
  taskId: string;
  field: "status" | "priority" | "stage";
  value: string;
  name: string;
  color: string;
  look?: Look;
  iconOnly?: boolean;
  options: { value: string; label: string; disabled?: boolean }[];
  children: ReactNode;
}) {
  const [pending, start] = useTransition();
  const size = look === "card" ? `!h-7 ${iconOnly ? "w-7 justify-center !px-0" : ""}` : "";
  return (
    <span
      className={`chip relative transition hover:brightness-95 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-500 ${size} ${color} ${pending ? "opacity-60" : ""}`}
    >
      {children}
      {look === "chip" && <ChevronDown className="-mr-0.5 h-3 w-3 opacity-55" aria-hidden />}
      <select
        value={value}
        disabled={pending}
        aria-label={`Change ${name}`}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const v = e.target.value;
          start(async () => {
            const r = await setTaskField(taskId, field, v);
            if (r && "error" in r && r.error) alert(r.error);
          });
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled} className="bg-white text-zinc-900">
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

export function StatusSelect({
  taskId,
  status,
  canSignOff = true,
  internal = false,
  look,
}: {
  taskId: string;
  status: string;
  canSignOff?: boolean;
  /** Internal tasks use To do, In progress, Internal review and Done. */
  internal?: boolean;
  look?: Look;
}) {
  const wf = useWorkflow();
  const m = wf.statusMeta(status);
  return (
    <ChipPicker
      taskId={taskId}
      field="status"
      value={status}
      name="status"
      color={m.color}
      look={look}
      options={wf.statusesFor(internal, status).map((s) => ({
        value: s.value,
        label: s.label,
        disabled: !canSignOff && SIGN_OFF.has(s.value) && s.value !== status,
      }))}
    >
      <span className={`chip-dot ${m.dot}`} />
      {m.label}
    </ChipPicker>
  );
}

/** Priority you can change right from a list. Changing it needs "Edit task details", like the task page. */
export function PrioritySelect({ taskId, priority, look }: { taskId: string; priority: string; look?: Look }) {
  const wf = useWorkflow();
  const m = wf.priorityMeta(priority);
  return (
    <ChipPicker
      taskId={taskId}
      field="priority"
      value={priority}
      name={look === "card" ? `priority, now ${m.label}` : "priority"}
      color={m.color}
      look={look}
      iconOnly={look === "card"}
      options={wf.prioritiesFor(priority).map((p) => ({ value: p.value, label: p.label }))}
    >
      <PriorityBars bars={m.bars} />
      {look !== "card" && m.label}
    </ChipPicker>
  );
}

/** The creative stage. Like status, anyone who can work on the task can change it. */
export function StageSelect({ taskId, stage, stages, look }: { taskId: string; stage: string | null; stages: StageChoice[]; look?: Look }) {
  const name = useWorkflow().label("stage", "Stage").toLowerCase();
  const current = stages.find((s) => s.label === stage);
  return (
    <ChipPicker
      taskId={taskId}
      field="stage"
      value={stage ?? ""}
      name={name}
      color={stage ? optionColor(stage, current?.color) : "bg-white text-zinc-500 ring-zinc-300"}
      look={look}
      options={[{ value: "", label: `No ${name}` }, ...stages.map((s) => ({ value: s.label, label: s.label }))]}
    >
      {stage || `Set ${name}`}
    </ChipPicker>
  );
}
