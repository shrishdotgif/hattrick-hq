/** Roles and what they allow. Shared by server and browser code; the database enforces the same rules. */

export type DeleteScope = "any" | "own" | "none";

export type Role = {
  id: string;
  name: string;
  builtin: "admin" | "manager" | "member" | null;
  all_clients: boolean;
  /** See and create internal (no client) tasks. */
  internal_tasks: boolean;
  create_tasks: boolean;
  edit_tasks: boolean;
  approve_status: boolean;
  send_to_client: boolean;
  delete_tasks: DeleteScope;
  upload_files: boolean;
  /** Kept in step with review_tasks by the database (0013); no longer shown. */
  approve_files: boolean;
  /** Can be picked as a reviewer, gets the Review tray, approves or requests changes (and approves files). */
  review_tasks?: boolean;
  delete_comments: boolean;
  resolve_comments: boolean;
  manage_team: boolean;
  manage_clients: boolean;
  manage_roles: boolean;
  manage_fields: boolean;
  setup_client_fields: boolean;
  /** See and edit client logins (passwords) in each client's vault. */
  view_logins?: boolean;
  /** See the WFH days and public holidays marked on the main calendar. */
  see_calendar_days?: boolean;
  /** Mark, change and remove them (and so see them too). */
  mark_calendar_days?: boolean;
};

export type BoolPerm = Exclude<keyof Role, "id" | "name" | "builtin" | "delete_tasks">;

type Row =
  | { kind: "bool"; key: Exclude<BoolPerm, "approve_files">; label: string; hint?: string }
  | { kind: "clients"; key: "all_clients"; label: string; hint?: string }
  | { kind: "delete"; key: "delete_tasks"; label: string; hint?: string };

export const PERMISSION_GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: "Clients",
    rows: [
      { kind: "clients", key: "all_clients", label: "Which clients they see", hint: "Otherwise only the clients they're added to" },
      { kind: "bool", key: "internal_tasks", label: "See and create internal tasks", hint: "Internal & ops work that belongs to no client" },
    ],
  },
  {
    title: "Calendar",
    rows: [
      { kind: "bool", key: "see_calendar_days", label: "See WFH and holidays", hint: "Shown on the main calendar. Clients never see them" },
      { kind: "bool", key: "mark_calendar_days", label: "Mark WFH and holidays", hint: "Add, change and remove marked days" },
    ],
  },
  {
    title: "Tasks",
    rows: [
      { kind: "bool", key: "create_tasks", label: "Create tasks" },
      { kind: "bool", key: "edit_tasks", label: "Edit task details", hint: "Title, brief, dates, caption, assignee" },
      {
        kind: "bool",
        key: "review_tasks",
        label: "Review and sign off deliverables",
        hint: "Can be picked as a reviewer, gets the Review tray, and can approve tasks and files or request changes",
      },
      {
        kind: "bool",
        key: "approve_status",
        label: "Mark as Client approved, Scheduled or Published",
        hint: "Also Internally approved without waiting for reviewers. Other status changes are open to everyone",
      },
      { kind: "bool", key: "send_to_client", label: "Send to client", hint: "Makes a post visible in the client portal" },
      { kind: "delete", key: "delete_tasks", label: "Delete tasks" },
    ],
  },
  {
    title: "Files and comments",
    rows: [
      { kind: "bool", key: "upload_files", label: "Upload, rename and delete files" },
      { kind: "bool", key: "resolve_comments", label: "Resolve other people’s comments", hint: "Everyone can resolve their own" },
      { kind: "bool", key: "delete_comments", label: "Delete other people’s comments" },
      { kind: "bool", key: "view_logins", label: "See and edit client logins", hint: "Passwords in each client's Logins tab" },
    ],
  },
  {
    title: "Admin",
    rows: [
      { kind: "bool", key: "manage_team", label: "Invite people and change their roles", hint: "People and Invite tabs" },
      { kind: "bool", key: "manage_clients", label: "Add, edit and archive clients", hint: "Clients tab" },
      { kind: "bool", key: "manage_roles", label: "Manage roles", hint: "This tab" },
      { kind: "bool", key: "manage_fields", label: "Manage workspace task fields", hint: "Pick-lists and custom fields every client starts with" },
      { kind: "bool", key: "setup_client_fields", label: "Set up client fields", hint: "Each client's Fields tab, for the clients they see" },
    ],
  },
];

export const DELETE_SCOPES: { value: DeleteScope; label: string }[] = [
  { value: "any", label: "Any task" },
  { value: "own", label: "Their own" },
  { value: "none", label: "None" },
];

/** Every permission a new role copies from another. */
export const ROLE_FIELDS = [
  "all_clients", "internal_tasks", "create_tasks", "edit_tasks", "approve_status", "send_to_client", "delete_tasks",
  "upload_files", "review_tasks", "delete_comments", "resolve_comments", "manage_team", "manage_clients",
  "manage_roles", "manage_fields", "setup_client_fields", "view_logins",
  "see_calendar_days", "mark_calendar_days",
] as const;

export const isAdminRole = (r: Pick<Role, "builtin"> | null | undefined) => r?.builtin === "admin";

export function canManageAnything(r: Role | null | undefined) {
  return !!r && (r.manage_team || r.manage_clients || r.manage_roles || r.manage_fields);
}

export function canDeleteTask(r: Role | null | undefined, createdBy: string | null, meId: string) {
  if (!r) return false;
  return r.delete_tasks === "any" || (r.delete_tasks === "own" && createdBy === meId);
}

/** One line for the invite form: what someone with this role can do. */
export function roleSummary(r: Role) {
  if (isAdminRole(r)) return "Everything, on all clients.";
  const where = r.all_clients ? "All clients." : "Only the clients they're added to.";
  const cant = [
    !r.create_tasks && "create tasks",
    !r.edit_tasks && "edit tasks",
    !r.upload_files && "upload files",
    !r.review_tasks && "review",
    !r.approve_status && "mark client approval",
    !r.send_to_client && "send to client",
  ].filter(Boolean) as string[];
  const manages = [r.manage_team && "the team", r.manage_clients && "clients", r.manage_roles && "roles", r.manage_fields && "task fields"].filter(Boolean) as string[];
  const parts = [where];
  parts.push(cant.length ? `Can't ${joinOr(cant)}.` : "Can do all task work.");
  if (manages.length) parts.push(`Also manages ${joinAnd(manages)}.`);
  return parts.join(" ");
}

function joinOr(xs: string[]) {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`;
}
function joinAnd(xs: string[]) {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** Admin first, then Manager and Member, then your own roles A to Z. */
export function sortRoles<T extends Pick<Role, "name" | "builtin">>(roles: T[]) {
  const rank = (r: T) => (r.builtin === "admin" ? 0 : r.builtin === "manager" ? 1 : r.builtin === "member" ? 2 : 3);
  return [...roles].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/**
 * What Admin / Manager / Member allowed before roles existed. Used only until
 * the roles migration has been run, so nobody loses access in between.
 */
export function legacyRole(appRole: string): Role {
  const admin = appRole === "admin";
  return {
    id: `legacy-${appRole}`,
    name: admin ? "Admin" : appRole === "manager" ? "Manager" : "Member",
    builtin: admin ? "admin" : appRole === "manager" ? "manager" : "member",
    all_clients: admin,
    internal_tasks: false,
    create_tasks: true,
    edit_tasks: true,
    approve_status: true,
    send_to_client: true,
    delete_tasks: appRole === "member" ? "own" : "any",
    upload_files: true,
    approve_files: true,
    review_tasks: true,
    delete_comments: admin,
    resolve_comments: appRole !== "member",
    manage_team: admin,
    manage_clients: admin,
    manage_roles: admin,
    manage_fields: admin,
    setup_client_fields: appRole !== "member",
    view_logins: appRole !== "member",
  };
}

/** Internal & ops tasks. Hidden until the internal tasks migration (0006) has added the permission. */
export const canSeeInternal = (r: Pick<Role, "internal_tasks"> | null | undefined) => r?.internal_tasks === true;

/** Can review and sign off deliverables. Before the 0013 database update, file approval stood in for it. */
export const canReview = (r: Pick<Role, "review_tasks" | "approve_files"> | null | undefined) =>
  !!r && (r.review_tasks ?? r.approve_files);

/** WFH days and public holidays on the main calendar. Both off until the 0018 database update has added the permissions. */
export const canMarkDays = (r: Pick<Role, "mark_calendar_days"> | null | undefined) => r?.mark_calendar_days === true;
export const canSeeDays = (r: Pick<Role, "see_calendar_days" | "mark_calendar_days"> | null | undefined) =>
  r?.see_calendar_days === true || canMarkDays(r);
