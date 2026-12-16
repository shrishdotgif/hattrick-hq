import type { Role } from "./permissions";

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  kind: "team" | "client";
  app_role: "admin" | "manager" | "member";
  job_role: string | null;
  role_id?: string | null;
  /** The person's role and what it allows (loaded for the signed-in user). */
  role?: Role | null;
};

export type Client = { id: string; name: string; color: string; archived: boolean };

export type Task = {
  id: string;
  client_id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  assignee_id: string | null;
  job_role: string | null;
  deadline: string | null;
  delivery_date: string | null;
  publish_date: string | null;
  platform: string | null;
  content_type: string | null;
  caption: string | null;
  client_visible: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Asset = {
  id: string;
  task_id: string;
  title: string;
  kind: "image" | "video";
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
  pos_x: number | null;
  pos_y: number | null;
  drawing: Stroke[] | null;
  resolved: boolean;
  created_at: string;
};

export type Notification = {
  id: string;
  type: string;
  task_id: string | null;
  comment_id: string | null;
  asset_id: string | null;
  actor_id: string | null;
  message: string | null;
  read_at: string | null;
  created_at: string;
};
