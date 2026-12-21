-- Hattrick HQ: statuses, priorities and built-in fields you can edit in Team & clients › Task fields.
--
-- Run once in the Supabase SQL Editor, after 0012. Safe to run more than once.
--
--   * task_statuses: rename, recolour, reorder and hide statuses, and add your own.
--     The steps the client portal, approvals and the calendar rely on (To do, With client,
--     Changes requested, Approved) can be renamed but not hidden or removed.
--   * task_priorities: rename, recolour, reorder, hide and add priority levels.
--     Shared by client tasks and the Internal & ops tracker.
--   * workspace_field_setup: rename built-in fields (Deadline, Brief…) and turn optional
--     ones off on every board at once.
--   * tasks.status, tasks.priority and ops_tasks.priority now point at those lists
--     instead of a fixed set of values.

-- ---------------------------------------------------------------------------
-- Statuses
-- ---------------------------------------------------------------------------

create table if not exists public.task_statuses (
  value      text primary key,
  label      text not null check (length(label) between 1 and 40),
  color      text not null default 'gray',
  sort       int not null default 0,
  hidden     boolean not null default false,
  builtin    boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.task_statuses (value, label, color, sort, builtin, hidden) values
  ('todo', 'To do', 'gray', 1, true, false),
  ('in_progress', 'In progress', 'blue', 2, true, false),
  ('internal_review', 'Internal review', 'violet', 3, true, false),
  ('client_review', 'With client', 'amber', 4, true, false),
  ('changes_requested', 'Changes requested', 'red', 5, true, false),
  ('approved', 'Approved', 'green', 6, true, false),
  ('scheduled', 'Scheduled', 'teal', 7, true, false),
  ('published', 'Published', 'dark', 8, true, false),
  -- Only older internal tasks (from before the Internal & ops tracker) use Done.
  ('done', 'Done', 'green', 9, true, true)
on conflict (value) do nothing;

-- ---------------------------------------------------------------------------
-- Priorities
-- ---------------------------------------------------------------------------

create table if not exists public.task_priorities (
  value      text primary key,
  label      text not null check (length(label) between 1 and 40),
  color      text not null default 'gray',
  sort       int not null default 0,
  hidden     boolean not null default false,
  builtin    boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.task_priorities (value, label, color, sort, builtin) values
  ('urgent', 'Urgent', 'crimson', 1, true),
  ('high', 'High', 'orange', 2, true),
  ('medium', 'Medium', 'yellow', 3, true),
  ('low', 'Low', 'gray', 4, true)
on conflict (value) do nothing;

-- ---------------------------------------------------------------------------
-- Built-in fields: names and workspace-wide on/off
-- ---------------------------------------------------------------------------

create table if not exists public.workspace_field_setup (
  id              boolean primary key default true check (id),
  labels          jsonb not null default '{}'::jsonb,
  hidden_builtins text[] not null default '{}',
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id) on delete set null
);
insert into public.workspace_field_setup (id) values (true) on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Who can read and change them
-- ---------------------------------------------------------------------------

alter table public.task_statuses enable row level security;
alter table public.task_priorities enable row level security;
alter table public.workspace_field_setup enable row level security;
grant select, insert, update, delete on public.task_statuses, public.task_priorities to authenticated, service_role;
grant select, update on public.workspace_field_setup to authenticated, service_role;
revoke all on public.task_statuses, public.task_priorities, public.workspace_field_setup from anon;

-- Everyone signed in reads them (clients see status names on their posts).
drop policy if exists task_statuses_select on public.task_statuses;
create policy task_statuses_select on public.task_statuses for select using (auth.uid() is not null);
drop policy if exists task_statuses_write on public.task_statuses;
create policy task_statuses_write on public.task_statuses for all
  using (public.has_perm('manage_fields')) with check (public.has_perm('manage_fields'));

drop policy if exists task_priorities_select on public.task_priorities;
create policy task_priorities_select on public.task_priorities for select using (auth.uid() is not null);
drop policy if exists task_priorities_write on public.task_priorities;
create policy task_priorities_write on public.task_priorities for all
  using (public.has_perm('manage_fields')) with check (public.has_perm('manage_fields'));

drop policy if exists workspace_field_setup_select on public.workspace_field_setup;
create policy workspace_field_setup_select on public.workspace_field_setup for select using (public.is_team());
drop policy if exists workspace_field_setup_update on public.workspace_field_setup;
create policy workspace_field_setup_update on public.workspace_field_setup for update
  using (public.has_perm('manage_fields')) with check (public.has_perm('manage_fields'));

-- Built-in statuses and priorities can be renamed, recoloured and reordered, never removed.
-- The steps the workflow relies on can't be hidden either.
create or replace function public.guard_workflow_list() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.builtin then raise exception '"%" is built in. Hide it instead.', old.label; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    new.value := old.value;
    new.builtin := old.builtin;
  else
    new.builtin := false;
  end if;
  if tg_table_name = 'task_statuses' and new.hidden
     and new.value in ('todo', 'client_review', 'changes_requested', 'approved') then
    raise exception '"%" is part of the client approval flow, so it can''t be hidden', new.label;
  end if;
  if new.hidden and not exists (
    select 1 from (select value, hidden from task_statuses where tg_table_name = 'task_statuses'
                   union all select value, hidden from task_priorities where tg_table_name = 'task_priorities') l
    where l.value <> new.value and not l.hidden
  ) then
    raise exception 'Keep at least one shown';
  end if;
  return new;
end $$;

drop trigger if exists task_statuses_guard on public.task_statuses;
create trigger task_statuses_guard before insert or update or delete on public.task_statuses
  for each row execute function public.guard_workflow_list();
drop trigger if exists task_priorities_guard on public.task_priorities;
create trigger task_priorities_guard before insert or update or delete on public.task_priorities
  for each row execute function public.guard_workflow_list();

-- ---------------------------------------------------------------------------
-- Tasks use the lists instead of fixed values
-- ---------------------------------------------------------------------------

-- Anything unexpected already on a task stays valid by joining the list (hidden).
insert into public.task_statuses (value, label, sort, hidden)
  select distinct t.status, initcap(replace(t.status, '_', ' ')), 100, true
  from public.tasks t where not exists (select 1 from public.task_statuses s where s.value = t.status)
on conflict (value) do nothing;

alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks drop constraint if exists tasks_status_fkey;
alter table public.tasks add constraint tasks_status_fkey
  foreign key (status) references public.task_statuses (value) on update cascade on delete restrict;

alter table public.tasks drop constraint if exists tasks_priority_check;
alter table public.tasks drop constraint if exists tasks_priority_fkey;
alter table public.tasks add constraint tasks_priority_fkey
  foreign key (priority) references public.task_priorities (value) on update cascade on delete restrict;

do $$
begin
  if to_regclass('public.ops_tasks') is not null then
    alter table public.ops_tasks drop constraint if exists ops_tasks_priority_check;
    alter table public.ops_tasks drop constraint if exists ops_tasks_priority_fkey;
    alter table public.ops_tasks add constraint ops_tasks_priority_fkey
      foreign key (priority) references public.task_priorities (value) on update cascade on delete restrict;
  end if;
end $$;

-- Done. Shows the lists you can now edit.
select 'status' as list, count(*) from public.task_statuses
union all select 'priority', count(*) from public.task_priorities;
