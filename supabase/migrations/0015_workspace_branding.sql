-- Workspace branding: the name, subtitle, logo and browser-tab icon (favicon) shown across the app.
-- One row (id = true). Admins whose role can manage the team change it on Team & clients > Workspace.
--   * name       : shown in the sidebar and at the end of every browser tab title ("Calendar · <name>")
--   * tagline    : the small line under the name in the sidebar ("Agency workspace")
--   * show_name  : false shows only the logo image in the sidebar (for logos that already contain the name)
--   * logo_key   : uploaded logo (branding/logo-<random>.<ext>), served at /api/branding/logo
--   * favicon_key: uploaded tab icon (branding/favicon-<random>.<ext>), served at /api/branding/favicon
-- Empty values fall back to the built-in Hattrick HQ name, mark and favicon.
-- Everyone can read it, signed out too: the sign-in page and the browser's tab icon need it.
-- Additive and safe to run more than once. Paste into Supabase > SQL Editor > Run.

create table if not exists public.workspace_branding (
  id          boolean primary key default true check (id),
  name        text check (name is null or char_length(name) between 1 and 60),
  tagline     text check (tagline is null or char_length(tagline) <= 80),
  show_name   boolean not null default true,
  logo_key    text check (logo_key is null or logo_key like 'branding/logo-%'),
  favicon_key text check (favicon_key is null or favicon_key like 'branding/favicon-%'),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id) on delete set null
);
insert into public.workspace_branding (id) values (true) on conflict (id) do nothing;

alter table public.workspace_branding enable row level security;
grant select on public.workspace_branding to anon;
grant select, update on public.workspace_branding to authenticated, service_role;

drop policy if exists workspace_branding_select on public.workspace_branding;
create policy workspace_branding_select on public.workspace_branding for select using (true);
drop policy if exists workspace_branding_update on public.workspace_branding;
create policy workspace_branding_update on public.workspace_branding for update
  using (public.has_perm('manage_team')) with check (public.has_perm('manage_team'));

select * from public.workspace_branding;
