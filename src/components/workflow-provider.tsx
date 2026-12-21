"use client";

import { createContext, useContext, useMemo } from "react";
import { DEFAULT_WORKFLOW, workflowHelpers, type Workflow } from "@/lib/workflow";

const Ctx = createContext<Workflow>(DEFAULT_WORKFLOW);

/** Hands the admin-edited statuses, priorities and field names to every browser component. */
export function WorkflowProvider({ workflow, children }: { workflow: Workflow; children: React.ReactNode }) {
  return <Ctx.Provider value={workflow}>{children}</Ctx.Provider>;
}

export function useWorkflow() {
  const w = useContext(Ctx);
  return useMemo(() => ({ ...workflowHelpers(w), raw: w }), [w]);
}
