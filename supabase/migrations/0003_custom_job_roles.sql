-- Custom internal roles (e.g. "Motion designer", "Community manager") that
-- admins can add on top of the built-in list when inviting team members.
-- These are labels only: what someone can see and do is still set by their
-- Access level (admin / manager / member).
-- Safe to run more than once. Paste into Supabase > SQL Editor > Run.

create table if not exists public.job_roles (
  name        text primary key check (char_length(btrim(name)) between 1 and 40),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- One spelling per role, whatever the capitals.
create unique index if not exists job_roles_name_lower_idx on public.job_roles (lower(name));

grant select, insert, update, delete on public.job_roles to authenticated, service_role;
revoke all on public.job_roles from anon;

alter table public.job_roles enable row level security;

-- The whole team sees the list (for task forms and filters); only admins change it.
drop policy if exists job_roles_select on public.job_roles;
create policy job_roles_select on public.job_roles for select using (public.is_team());
drop policy if exists job_roles_admin_all on public.job_roles;
create policy job_roles_admin_all on public.job_roles for all using (public.is_admin()) with check (public.is_admin());
