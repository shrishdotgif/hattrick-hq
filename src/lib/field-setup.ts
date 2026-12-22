import type { ClientFieldSetup, OptionKind, TaskField, TaskOption } from "./types";

/** Built-in task fields a client can turn off. The rest are always on. */
export const OPTIONAL_BUILTINS = [
  { key: "stage", label: "Stage" },
  { key: "campaign", label: "Campaign / series" },
  { key: "platforms", label: "Platforms" },
  { key: "format", label: "Format" },
  { key: "sizes", label: "Sizes" },
  { key: "tags", label: "Tags" },
  { key: "reviewers", label: "Reviewers" },
  { key: "live_url", label: "Live post link" },
] as const;

export type BuiltinKey = (typeof OPTIONAL_BUILTINS)[number]["key"];

export const ALWAYS_ON = ["Title", "Assigned to", "Status", "Priority", "Deadline", "Publish date", "Brief", "Copy + caption"];

/** Stages in a client's own order; ones it hasn't placed yet come last, in list order. */
export function orderStages(stages: TaskOption[], order: string[] = []) {
  const at = new Map(order.map((id, i) => [id, i]));
  return [...stages].sort((a, b) => (at.get(a.id) ?? order.length) - (at.get(b.id) ?? order.length));
}

/** What tasks for one client show: its turned-on fields and options, its own options and fields included. */
export function resolveSetup(
  clientId: string | null | undefined,
  options: TaskOption[],
  fields: TaskField[],
  setups: ClientFieldSetup[],
  /** Built-in fields turned off on every board (Task fields). */
  workspaceHidden: string[] = [],
) {
  const setup = clientId ? setups.find((s) => s.client_id === clientId) : undefined;
  const hiddenB = new Set([...(setup?.hidden_builtins ?? []), ...workspaceHidden]);
  const hiddenO = new Set(setup?.hidden_options ?? []);
  const hiddenF = new Set(setup?.hidden_fields ?? []);
  const forClient = (cid: string | null | undefined) => !cid || cid === clientId;
  const opts = options.filter((o) => forClient(o.client_id) && !hiddenO.has(o.id));
  return {
    customised: !!setup,
    shows: (key: BuiltinKey) => !hiddenB.has(key),
    options: (kind: OptionKind) => {
      const list = opts.filter((o) => o.kind === kind);
      return kind === "stage" ? orderStages(list, setup?.stage_order) : list;
    },
    fields: fields.filter((f) => forClient(f.client_id) && !hiddenF.has(f.id)),
  };
}

/**
 * The stages a client's tasks can be at, or null when its tasks don't show Stage: turned off,
 * no stages set up, or the 0020 migration hasn't run yet.
 */
export function stagesFor(setup: ReturnType<typeof resolveSetup>, current?: string | null): StageChoice[] | null {
  if (!setup.shows("stage")) return null;
  const list: StageChoice[] = setup.options("stage").map((o) => ({ label: o.label, color: o.color }));
  // A stage since removed from the list stays on the tasks that have it.
  if (current && !list.some((s) => s.label === current)) list.push({ label: current, color: null });
  return list.length ? list : null;
}

export type StageChoice = { label: string; color: string | null };

/** Option labels of one kind across several clients (for "all clients" filters). */
export function optionLabels(kind: OptionKind, options: TaskOption[], clientIds?: Set<string>) {
  const out = options.filter((o) => o.kind === kind && (!o.client_id || !clientIds || clientIds.has(o.client_id))).map((o) => o.label);
  return [...new Set(out)];
}
