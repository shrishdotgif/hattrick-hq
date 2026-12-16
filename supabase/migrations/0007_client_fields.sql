-- Task fields per client.
-- Every client starts on the workspace setup (nothing changes until someone customises a client).
-- A client's setup can turn built-in fields, workspace options and workspace custom fields off,
-- and add options and custom fields only that client uses. Campaigns become a pick-list per client.
-- Run after 0006_internal_tasks.sql. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- New permission: set up a client's fields
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'roles' and column_name = 'setup_client_fields') then
    alter table public.roles add column setup_client_fields boolean not null default false;
    update public.roles set setup_client_fields = true where builtin in ('admin', 'manager');
  end if;
end $$;

create or replace function public.user_has_perm(uid uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case perm
      when 'all_clients'         then r.all_clients
      when 'internal_tasks'      then r.internal_tasks
      when 'create_tasks'        then r.create_tasks
      when 'edit_tasks'          then r.edit_tasks
      when 'approve_status'      then r.approve_status
      when 'send_to_client'      then r.send_to_client
      when 'delete_any_task'     then r.delete_tasks = 'any'
      when 'delete_own_task'     then r.delete_tasks in ('any', 'own')
      when 'upload_files'        then r.upload_files
      when 'approve_files'       then r.approve_files
      when 'delete_comments'     then r.delete_comments
      when 'resolve_comments'    then r.resolve_comments
      when 'manage_team'         then r.manage_team
      when 'manage_clients'      then r.manage_clients
      when 'manage_roles'        then r.manage_roles
      when 'manage_fields'       then r.manage_fields
      when 'setup_client_fields' then r.setup_client_fields
      else false end
    from roles r where r.id = public.role_of(uid)
  ), false);
$$;

create or replace function public.guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.builtin = 'admin' then raise exception 'The Admin role can''t be deleted'; end if;
    return old;
  end if;
  new.name := regexp_replace(btrim(new.name), '\s+', ' ', 'g');
  if tg_op = 'UPDATE' then
    new.builtin := old.builtin;
    if old.builtin = 'admin' then
      new.name := old.name;
      new.all_clients := true; new.internal_tasks := true; new.create_tasks := true; new.edit_tasks := true;
      new.approve_status := true; new.send_to_client := true; new.delete_tasks := 'any';
      new.upload_files := true; new.approve_files := true; new.delete_comments := true;
      new.resolve_comments := true; new.manage_fields := true; new.setup_client_fields := true;
      new.manage_team := true; new.manage_clients := true; new.manage_roles := true;
    end if;
  elsif auth.uid() is not null then
    new.builtin := null;
  end if;
  return new;
end $$;

-- Who may change things that belong to one client (or the workspace, when cid is null).
create or replace function public.can_setup_fields(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when cid is null then public.has_perm('manage_fields')
    else public.has_perm('manage_fields')
         or (public.has_perm('setup_client_fields') and public.has_client_access(cid))
  end;
$$;

-- ---------------------------------------------------------------------------
-- Client-only options (and campaigns) and client-only custom fields
-- ---------------------------------------------------------------------------

alter table public.task_options add column if not exists client_id uuid references public.clients (id) on delete cascade;
alter table public.task_fields  add column if not exists client_id uuid references public.clients (id) on delete cascade;

alter table public.task_options drop constraint if exists task_options_kind_check;
alter table public.task_options add constraint task_options_kind_check
  check (kind in ('platform', 'format', 'size', 'tag', 'category', 'campaign'));
alter table public.task_options drop constraint if exists task_options_campaign_client;
alter table public.task_options add constraint task_options_campaign_client
  check (kind <> 'campaign' or client_id is not null);
alter table public.task_options drop constraint if exists task_options_category_workspace;
alter table public.task_options add constraint task_options_category_workspace
  check (kind <> 'category' or client_id is null);
alter table public.task_options drop constraint if exists task_options_label_check;
alter table public.task_options add constraint task_options_label_check
  check (char_length(btrim(label)) between 1 and 80);

drop index if exists public.task_options_label_idx;
create unique index if not exists task_options_label_client_idx on public.task_options
  (kind, coalesce(client_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(label));
create index if not exists task_options_client_idx on public.task_options (client_id);
create index if not exists task_fields_client_idx on public.task_fields (client_id);

-- Campaigns already typed on tasks become each client's list.
insert into public.task_options (kind, client_id, label, sort)
select distinct on (t.client_id, lower(btrim(t.campaign))) 'campaign', t.client_id, btrim(t.campaign), 100
from public.tasks t
where coalesce(btrim(t.campaign), '') <> '' and t.client_id is not null
on conflict do nothing;

-- A campaign typed on a task joins that client's list.
create or replace function public.task_campaign_to_list() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(new.campaign), '') <> '' and new.client_id is not null then
    insert into task_options (kind, client_id, label, sort)
    values ('campaign', new.client_id, btrim(new.campaign), 1000)
    on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists tasks_campaign_to_list on public.tasks;
create trigger tasks_campaign_to_list after insert or update of campaign, client_id on public.tasks
  for each row execute function public.task_campaign_to_list();

-- Renaming an option renames it on every task that uses it (only that client's tasks for a client-only option).
create or replace function public.task_option_renamed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.label is distinct from old.label then
    perform set_config('hattrick.system', '1', true);
    if new.kind = 'platform' then
      update tasks set platforms = array_replace(platforms, old.label, new.label)
        where old.label = any(platforms) and (new.client_id is null or client_id = new.client_id);
    elsif new.kind = 'size' then
      update tasks set sizes = array_replace(sizes, old.label, new.label)
        where old.label = any(sizes) and (new.client_id is null or client_id = new.client_id);
    elsif new.kind = 'tag' then
      update tasks set tags = array_replace(tags, old.label, new.label)
        where old.label = any(tags) and (new.client_id is null or client_id = new.client_id);
    elsif new.kind = 'format' then
      update tasks set content_type = new.label
        where content_type = old.label and (new.client_id is null or client_id = new.client_id);
    elsif new.kind = 'category' then
      update tasks set category = new.label where category = old.label;
    elsif new.kind = 'campaign' then
      update tasks set campaign = new.label where campaign = old.label and client_id = new.client_id;
    end if;
    perform set_config('hattrick.system', '', true);
  end if;
  return null;
end $$;

drop policy if exists task_options_select on public.task_options;
create policy task_options_select on public.task_options for select using (
  public.is_team() and (client_id is null or public.has_client_access(client_id))
);
drop policy if exists task_options_manage on public.task_options;
create policy task_options_manage on public.task_options for all using (public.can_setup_fields(client_id))
  with check (public.can_setup_fields(client_id));

drop policy if exists task_fields_select on public.task_fields;
create policy task_fields_select on public.task_fields for select using (
  public.is_team() and (client_id is null or public.has_client_access(client_id))
);
drop policy if exists task_fields_manage on public.task_fields;
create policy task_fields_manage on public.task_fields for all using (public.can_setup_fields(client_id))
  with check (public.can_setup_fields(client_id));

-- ---------------------------------------------------------------------------
-- Each client's setup: what is turned off. No row = the workspace setup.
-- ---------------------------------------------------------------------------

create table if not exists public.client_field_setup (
  client_id       uuid primary key references public.clients (id) on delete cascade,
  hidden_builtins text[] not null default '{}',
  hidden_options  uuid[] not null default '{}',
  hidden_fields   uuid[] not null default '{}',
  updated_at      timestamptz not null default now(),
  updated_by      uuid references public.profiles (id) on delete set null
);

alter table public.client_field_setup enable row level security;
grant select, insert, update, delete on public.client_field_setup to authenticated, service_role;
revoke all on public.client_field_setup from anon;

drop policy if exists client_field_setup_select on public.client_field_setup;
create policy client_field_setup_select on public.client_field_setup for select using (
  public.is_team() and public.has_client_access(client_id)
);
drop policy if exists client_field_setup_manage on public.client_field_setup;
create policy client_field_setup_manage on public.client_field_setup for all using (public.can_setup_fields(client_id))
  with check (public.can_setup_fields(client_id));

-- Copy one client's setup (what's off, plus its own options and fields) to another.
create or replace function public.copy_client_field_setup(from_client uuid, to_client uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if from_client = to_client then raise exception 'Pick a different client to copy from'; end if;
  if not public.can_setup_fields(to_client) then raise exception 'Your role can''t set up this client''s fields'; end if;
  if not (public.is_team() and public.has_client_access(from_client)) then raise exception 'Not allowed'; end if;

  insert into client_field_setup (client_id, hidden_builtins, hidden_options, hidden_fields, updated_at, updated_by)
  select to_client, s.hidden_builtins,
         array(select o from unnest(s.hidden_options) o where exists (select 1 from task_options x where x.id = o and x.client_id is null)),
         array(select f from unnest(s.hidden_fields) f where exists (select 1 from task_fields x where x.id = f and x.client_id is null)),
         now(), auth.uid()
  from client_field_setup s where s.client_id = from_client
  on conflict (client_id) do update set
    hidden_builtins = excluded.hidden_builtins, hidden_options = excluded.hidden_options,
    hidden_fields = excluded.hidden_fields, updated_at = now(), updated_by = auth.uid();
  if not found then
    delete from client_field_setup where client_id = to_client;
  end if;

  insert into task_options (kind, client_id, label, color, sort)
  select kind, to_client, label, color, sort from task_options
  where client_id = from_client and kind <> 'campaign'
  on conflict do nothing;

  insert into task_fields (name, type, options, sort, archived, client_id)
  select f.name, f.type, f.options, f.sort, f.archived, to_client from task_fields f
  where f.client_id = from_client
    and not exists (select 1 from task_fields g where g.client_id = to_client and lower(g.name) = lower(f.name));
end $$;
revoke all on function public.copy_client_field_setup(uuid, uuid) from public, anon;
grant execute on function public.copy_client_field_setup(uuid, uuid) to authenticated;
