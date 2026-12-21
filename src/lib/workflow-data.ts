import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_WORKFLOW, workflowHelpers, type Workflow, type WorkflowItem } from "@/lib/workflow";

/** Statuses, priorities and built-in field names, as admins set them. Built-in lists before the 0013 migration. */
export const getWorkflow = cache(async (): Promise<Workflow> => {
  const supabase = await createClient();
  const [s, p, w] = await Promise.all([
    supabase.from("task_statuses").select("value,label,color,sort,hidden,builtin").order("sort"),
    supabase.from("task_priorities").select("value,label,color,sort,hidden,builtin").order("sort"),
    supabase.from("workspace_field_setup").select("labels,hidden_builtins").maybeSingle(),
  ]);
  if (s.error || p.error || !s.data?.length || !p.data?.length) return DEFAULT_WORKFLOW;
  return {
    statuses: s.data as WorkflowItem[],
    priorities: p.data as WorkflowItem[],
    editable: true,
    labels: (w.data?.labels as Record<string, string> | null) ?? {},
    hiddenBuiltins: (w.data?.hidden_builtins as string[] | null) ?? [],
  };
});

export async function getWorkflowHelpers() {
  return workflowHelpers(await getWorkflow());
}
