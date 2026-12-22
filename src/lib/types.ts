import type { Role } from "./permissions";

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  /** Where an uploaded profile picture is stored. Missing before the 0012 database update. */
  avatar_key?: string | null;
  kind: "team" | "client";
  app_role: "admin" | "manager" | "member";
  job_role: string | null;
  role_id?: string | null;
  /** Notification settings (see lib/notify-prefs). Missing before the 0009 database update. */
  notify_prefs?: import("./notify-prefs").NotifyPrefs | null;
  /** Pop-ups and push stay quiet until this time. */
  muted_until?: string | null;
  /** The person's role and what it allows (loaded for the signed-in user). */
  role?: Role | null;
};

export type Client = {
  id: string;
  name: string;
  color: string;
  archived: boolean;
  logo_key: string | null;
  contact_name: string | null;
  contact_email: string | null;
  website: string | null;
};

export type Task = {
  id: string;
  /** Empty for internal tasks. */
  client_id: string | null;
  /** Internal & ops work that belongs to no client. Never shown to clients. */
  internal: boolean;
  /** Internal tasks only: Admin, Finance, Hiring… */
  category: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  /** The creative step it is at (Concept, Copy…), apart from status. Missing until the 0020 migration has run. */
  stage?: string | null;
  /** First of assignee_ids; kept for older code. */
  assignee_id: string | null;
  assignee_ids: string[];
  reviewer_ids: string[];
  /** Goes up by one each time the task is sent for internal review (0013). */
  review_round?: number;
  review_sent_at?: string | null;
  review_sent_by?: string | null;
  /** No longer shown; role comes from each person's profile. */
  job_role: string | null;
  deadline: string | null;
  delivery_date: string | null;
  publish_date: string | null;
  shoot_date: string | null;
  /** First of platforms; kept for older code. */
  platform: string | null;
  platforms: string[];
  /** Shown as "Format". */
  content_type: string | null;
  sizes: string[];
  tags: string[];
  campaign: string | null;
  live_url: string | null;
  /** Custom field values, by field id. */
  custom: Record<string, CustomValue>;
  caption: string | null;
  client_visible: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CustomValue = string | number | boolean | string[] | null;

export type TaskFieldType =
  | "text" | "long_text" | "number" | "date" | "select" | "multi_select" | "person" | "people" | "link" | "checkbox";

/** A field an admin added to every task. */
export type TaskField = {
  id: string;
  name: string;
  type: TaskFieldType;
  options: string[];
  sort: number;
  archived: boolean;
  /** Set when the field belongs to one client only. */
  client_id?: string | null;
};

export type OptionKind = "platform" | "format" | "size" | "tag" | "category" | "campaign" | "stage";

/** One entry of a pick-list admins manage (platforms, formats, stages, sizes, tags). */
export type TaskOption = {
  id: string;
  kind: OptionKind;
  label: string;
  color: string | null;
  sort: number;
  /** Set when the option belongs to one client only (campaigns always do). */
  client_id?: string | null;
};

/** What a client has turned off. No setup = the workspace setup. */
export type ClientFieldSetup = {
  client_id: string;
  hidden_builtins: string[];
  hidden_options: string[];
  hidden_fields: string[];
  /** This client's stages in order, by option id. Missing until the 0020 migration has run. */
  stage_order?: string[];
};

/** Client files, attachments and links on a task. Clients see only the ones they added (from_client). */
export type TaskFile = {
  id: string;
  task_id: string;
  kind: "client" | "attachment" | "link";
  name: string;
  url: string | null;
  storage_key: string | null;
  mime: string | null;
  size_bytes: number | null;
  created_by: string | null;
  /** Added by the client. Missing before the 0021 database update. */
  from_client?: boolean;
  created_at: string;
};

export type Reaction = { user_id: string; emoji: string };

export type Asset = {
  id: string;
  task_id: string;
  title: string;
  kind: "image" | "video" | "document";
  status: "in_review" | "changes_requested" | "approved";
  created_at: string;
};

export type AssetVersion = {
  id: string;
  asset_id: string;
  version: number;
  storage_key: string;
  mime: string;
  size_bytes: number | null;
  fps: number;
  /** PDFs only. */
  page_count?: number | null;
  thumb_key?: string | null;
  created_at: string;
};

export type Stroke = { color: string; points: [number, number][] };

export type Comment = {
  id: string;
  task_id: string;
  asset_version_id: string | null;
  parent_id: string | null;
  author_id: string;
  visibility: "internal" | "client";
  body: string;
  timecode: number | null;
  frame: number | null;
  /** Page of a PDF deliverable, from 1. */
  page?: number | null;
  pos_x: number | null;
  pos_y: number | null;
  drawing: Stroke[] | null;
  resolved: boolean;
  edited_at?: string | null;
  reactions?: Reaction[];
  created_at: string;
};

export type Notification = {
  id: string;
  type: string;
  task_id: string | null;
  /** Internal & ops tracker task (from the 0010 database update). */
  ops_task_id?: string | null;
  /** The vault it is about, for files a client added there (from the 0021 database update). */
  client_id?: string | null;
  comment_id: string | null;
  asset_id: string | null;
  actor_id: string | null;
  message: string | null;
  read_at: string | null;
  created_at: string;
};

/** A folder in a client's vault (Files tab). */
export type VaultFolder = {
  id: string;
  client_id: string;
  parent_id: string | null;
  name: string;
  created_by: string | null;
  /** Added by the client. Missing before the 0021 database update. */
  from_client?: boolean;
  /** The team shared it with the client, with everything inside it. */
  shared?: boolean;
  /** The one "Client uploads" folder in each vault. */
  client_uploads?: boolean;
  /** A month folder that Scheduled and Published posts are filed in (first day of the month). Missing before the 0022 database update. */
  auto_month?: string | null;
  /** The post this folder holds the filed deliverables of. */
  auto_task_id?: string | null;
  created_at: string;
};

/** The post a vault folder was filed from. */
export type FiledPost = { id: string; title: string; status: string; publish_date: string | null };

/** A file or link saved in a client's vault. Clients see what they added and what the team shared (0021). */
export type VaultFile = {
  id: string;
  client_id: string;
  folder_id: string | null;
  kind: "file" | "link";
  name: string;
  url: string | null;
  storage_key: string | null;
  mime: string | null;
  size_bytes: number | null;
  created_by: string | null;
  /** Added by the client. Missing before the 0021 database update. */
  from_client?: boolean;
  /** The team shared it with the client. */
  shared?: boolean;
  /** The deliverable this is the latest version of, when it was filed from a post (0022). */
  auto_asset_id?: string | null;
  created_at: string;
};

/** A vault file linked onto a task, and which files section it shows in. */
export type LinkedVaultFile = VaultFile & { section: "client" | "attachment" | "link" };

/** A whole vault folder linked onto a task. Live: it holds what is in the folder (and its sub-folders) right now. */
export type LinkedVaultFolder = VaultFolder & {
  section: "client" | "attachment" | "link";
  /** Every folder below it, at any depth. */
  subfolders: VaultFolder[];
  /** Every file and link inside it, at any depth. */
  files: VaultFile[];
};

/** A saved login. The password never leaves the server unless someone clicks Reveal or Copy. */
export type ClientLogin = {
  id: string;
  client_id: string;
  platform: string;
  username: string | null;
  url: string | null;
  notes: string | null;
  has_secret: boolean;
  updated_at: string;
};
