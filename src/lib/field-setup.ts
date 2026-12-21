import type { ClientFieldSetup, OptionKind, TaskField, TaskOption } from "./types";

/** Built-in task fields a client can turn off. The rest are always on. */
export const OPTIONAL_BUILTINS = [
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
    options: (kind: OptionKind) => opts.filter((o) => o.kind === kind),
    fields: fields.filter((f) => forClient(f.client_id) && !hiddenF.has(f.id)),
  };
}

/** Option labels of one kind across several clients (for "all clients" filters). */
export function optionLabels(kind: OptionKind, options: TaskOption[], clientIds?: Set<string>) {
  const out = options.filter((o) => o.kind === kind && (!o.client_id || !clientIds || clientIds.has(o.client_id))).map((o) => o.label);
  return [...new Set(out)];
}
