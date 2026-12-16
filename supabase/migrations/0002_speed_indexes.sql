-- Speed-ups for the access checks that run on every page.
-- Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- "Which clients is this person on?" is asked for almost every row the app reads.
create index if not exists client_members_user_idx on public.client_members (user_id, client_id);

-- Task lists filter by status and sort by deadline.
create index if not exists tasks_status_idx on public.tasks (status);
create index if not exists tasks_updated_idx on public.tasks (updated_at desc);

-- Asset versions are looked up by their asset.
create index if not exists asset_versions_asset_idx on public.asset_versions (asset_id);
