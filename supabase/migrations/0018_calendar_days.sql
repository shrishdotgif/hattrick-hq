-- WFH days and public holidays on the main calendar.
--   * calendar_days                : one row per marked day (public holiday or work from home, with an
--                                    optional name or note). They apply to the whole team.
--   * roles.see_calendar_days      : new permission "See WFH and holidays". On for every role to start with.
--   * roles.mark_calendar_days     : new permission "Mark WFH and holidays". On for Admin only to start with.
-- Clients can never read or change these days: the rules below only let team members in.
-- Run after 0016. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

alter table public.roles add column if not exists see_calendar_days boolean not null default true;
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'roles' and column_name = 'mark_calendar_days') then
    alter table public.roles add column mark_calendar_days boolean not null default false;
    update public.roles set mark_calendar_days = true where builtin = 'admin';
  end if;
end $$;

-- The Admin role always keeps both. A trigger of its own, so it doesn't have to repeat (or get
-- overwritten by) the main guard_role function.
create or replace function public.guard_role_calendar() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.builtin = 'admin' then
    new.see_calendar_days := true;
    new.mark_calendar_days := true;
  end if;
  return new;
end $$;
drop trigger if exists roles_guard_calendar on public.roles;
create trigger roles_guard_calendar before insert or update on public.roles
  for each row execute function public.guard_role_calendar();

-- role_of() is empty for clients, so both of these are always false for them.
create or replace function public.can_mark_calendar_days() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from roles r where r.id = public.role_of(auth.uid()) and r.mark_calendar_days);
$$;
create or replace function public.can_see_calendar_days() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from roles r where r.id = public.role_of(auth.uid())
                 and (r.see_calendar_days or r.mark_calendar_days));
$$;

create table if not exists public.calendar_days (
  day         date primary key,
  kind        text not null check (kind in ('holiday', 'wfh')),
  note        text check (note is null or char_length(note) between 1 and 60),
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.calendar_days enable row level security;
revoke all on public.calendar_days from anon;
grant select, insert, update, delete on public.calendar_days to authenticated, service_role;

drop policy if exists calendar_days_select on public.calendar_days;
create policy calendar_days_select on public.calendar_days for select
  using ((select public.can_see_calendar_days()));
drop policy if exists calendar_days_insert on public.calendar_days;
create policy calendar_days_insert on public.calendar_days for insert
  with check ((select public.can_mark_calendar_days()));
drop policy if exists calendar_days_update on public.calendar_days;
create policy calendar_days_update on public.calendar_days for update
  using ((select public.can_mark_calendar_days())) with check ((select public.can_mark_calendar_days()));
drop policy if exists calendar_days_delete on public.calendar_days;
create policy calendar_days_delete on public.calendar_days for delete
  using ((select public.can_mark_calendar_days()));
