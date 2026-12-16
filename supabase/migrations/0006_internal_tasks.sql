-- Internal & ops tasks: agency work that belongs to no client (admin, finance,
-- hiring, tools, the agency's own marketing).
-- Nothing existing changes: every current task stays a client task, and every
-- current role gets the new "See and create internal tasks" permission.
-- Clients can never see internal tasks; the rules below enforce that.
-- Run after 0005. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- Task columns
-- ---------------------------------------------------------------------------

alter table public.tasks add column if not exists internal boolean not null default false;
alter table public.tasks add column if not exists category text;
alter table public.tasks alter column client_id drop not null;

-- A task belongs to a client or is internal: never both, never neither.
alter table public.tasks drop constraint if exists tasks_client_or_internal;
alter table public.tasks add constraint tasks_client_or_internal
  check ((internal and client_id is null) or (not internal and client_id is not null));

-- Internal tasks finish as "Done".
alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks add constraint tasks_status_check check (status in
  ('todo', 'in_progress', 'internal_review', 'client_review', 'changes_requested',
   'approved', 'scheduled', 'published', 'done'));

create index if not exists tasks_internal_idx on public.tasks (category) where internal;

-- ---------------------------------------------------------------------------
-- Categories: a pick-list you manage next to platforms and formats
-- ---------------------------------------------------------------------------

alter table public.task_options drop constraint if exists task_options_kind_check;
alter table public.task_options add constraint task_options_kind_check
  check (kind in ('platform', 'format', 'size', 'tag', 'category'));

insert into public.task_options (kind, label, sort)
select 'category', v.label, v.sort from (values
  ('Admin', 1), ('Finance', 2), ('Hiring', 3), ('Tools', 4), ('Marketing', 5)
) as v(label, sort)
where not exists (select 1 from public.task_options o where o.kind = 'category');

-- Renaming an option renames it on every task.
create or replace function public.task_option_renamed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.label is distinct from old.label then
    perform set_config('hattrick.system', '1', true);
    if new.kind = 'platform' then
      update tasks set platforms = array_replace(platforms, old.label, new.label) where old.label = any(platforms);
    elsif new.kind = 'size' then
      update tasks set sizes = array_replace(sizes, old.label, new.label) where old.label = any(sizes);
    elsif new.kind = 'tag' then
      update tasks set tags = array_replace(tags, old.label, new.label) where old.label = any(tags);
    elsif new.kind = 'format' then
      update tasks set content_type = new.label where content_type = old.label;
    elsif new.kind = 'category' then
      update tasks set category = new.label where category = old.label;
    end if;
    perform set_config('hattrick.system', '', true);
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- New permission: See and create internal tasks (on for every role to start)
-- ---------------------------------------------------------------------------

alter table public.roles add column if not exists internal_tasks boolean not null default true;

create or replace function public.user_has_perm(uid uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case perm
      when 'all_clients'      then r.all_clients
      when 'internal_tasks'   then r.internal_tasks
      when 'create_tasks'     then r.create_tasks
      when 'edit_tasks'       then r.edit_tasks
      when 'approve_status'   then r.approve_status
      when 'send_to_client'   then r.send_to_client
      when 'delete_any_task'  then r.delete_tasks = 'any'
      when 'delete_own_task'  then r.delete_tasks in ('any', 'own')
      when 'upload_files'     then r.upload_files
      when 'approve_files'    then r.approve_files
      when 'delete_comments'  then r.delete_comments
      when 'resolve_comments' then r.resolve_comments
      when 'manage_team'      then r.manage_team
      when 'manage_clients'   then r.manage_clients
      when 'manage_roles'     then r.manage_roles
      when 'manage_fields'    then r.manage_fields
      else false end
    from roles r where r.id = public.role_of(uid)
  ), false);
$$;

-- The Admin role always has everything and can't be renamed or deleted.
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
      new.resolve_comments := true; new.manage_fields := true;
      new.manage_team := true; new.manage_clients := true; new.manage_roles := true;
    end if;
  elsif auth.uid() is not null then
    new.builtin := null;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Who can reach a task
-- ---------------------------------------------------------------------------

-- Internal tasks: team members whose role has the permission. Client tasks: as before.
create or replace function public.user_can_reach_task(uid uuid, cid uuid, is_internal boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case when is_internal then
      exists (select 1 from profiles where id = uid and kind = 'team')
      and public.user_has_perm(uid, 'internal_tasks')
    else
      public.user_has_perm(uid, 'all_clients')
      or exists (select 1 from client_members where client_id = cid and user_id = uid)
    end;
$$;

create or replace function public.has_task_access(cid uuid, is_internal boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case when is_internal then public.is_team() and public.has_perm('internal_tasks')
              else public.has_client_access(cid) end;
$$;

create or replace function public.can_see_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from tasks t
    where t.id = tid
      and public.has_task_access(t.client_id, t.internal)
      and (public.is_team() or (t.client_visible and not t.internal))
  );
$$;

create or replace function public.can_edit_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team() and exists (
    select 1 from tasks t where t.id = tid and public.has_task_access(t.client_id, t.internal)
  );
$$;

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select using (
  public.has_task_access(client_id, internal) and (public.is_team() or (client_visible and not internal))
);
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert with check (
  public.is_team() and public.has_task_access(client_id, internal)
);
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update using (
  public.is_team() and public.has_task_access(client_id, internal)
) with check (public.is_team() and public.has_task_access(client_id, internal));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete using (
  public.has_task_access(client_id, internal)
  and (public.has_perm('delete_any_task') or (created_by = auth.uid() and public.has_perm('delete_own_task')))
);

-- ---------------------------------------------------------------------------
-- Task rules: internal tasks never go to a client and use the internal statuses
-- ---------------------------------------------------------------------------

create or replace function public.guard_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.internal then
    new.client_visible := false;
    if new.status not in ('todo', 'in_progress', 'internal_review', 'done') then
      raise exception 'Internal tasks can only be To do, In progress, Internal review or Done';
    end if;
  else
    new.category := null;
  end if;
  if auth.uid() is null or public.in_system_update() or not public.is_team() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if not public.has_perm('create_tasks') then raise exception 'Your role can''t create tasks'; end if;
    if new.status in ('approved', 'scheduled', 'published') and not public.has_perm('approve_status') then
      raise exception 'Your role can''t mark tasks as Approved, Scheduled or Published';
    end if;
    if new.client_visible and not public.has_perm('send_to_client') then
      raise exception 'Your role can''t send tasks to the client';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status and new.status in ('approved', 'scheduled', 'published')
     and not public.has_perm('approve_status') then
    raise exception 'Your role can''t mark tasks as Approved, Scheduled or Published';
  end if;
  if new.client_visible is distinct from old.client_visible and not public.has_perm('send_to_client') then
    raise exception 'Your role can''t send tasks to the client';
  end if;
  if (new.client_id, new.internal, new.category, new.title, new.description, new.priority, new.assignee_ids,
      new.reviewer_ids, new.job_role, new.deadline, new.delivery_date, new.publish_date, new.shoot_date,
      new.platforms, new.content_type, new.sizes, new.tags, new.campaign, new.live_url, new.caption, new.custom)
     is distinct from
     (old.client_id, old.internal, old.category, old.title, old.description, old.priority, old.assignee_ids,
      old.reviewer_ids, old.job_role, old.deadline, old.delivery_date, old.publish_date, old.shoot_date,
      old.platforms, old.content_type, old.sizes, old.tags, old.campaign, old.live_url, old.caption, old.custom)
     and not public.has_perm('edit_tasks') then
    raise exception 'Your role can''t edit task details';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- @mentions reach only people who can open the task
-- ---------------------------------------------------------------------------

create or replace function public.comment_edit_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m text[];
  uid uuid;
  t tasks%rowtype;
  notified uuid[] := '{}';
  a_id uuid;
begin
  if new.body is not distinct from old.body then return null; end if;
  select * into t from tasks where id = new.task_id;
  if new.asset_version_id is not null then
    select asset_id into a_id from asset_versions where id = new.asset_version_id;
  end if;
  for m in select regexp_matches(new.body, '@\[[^\]]*\]\(([0-9a-fA-F-]{36})\)', 'g') loop
    uid := m[1]::uuid;
    if uid = new.author_id or uid = any(notified) then continue; end if;
    if position(uid::text in old.body) > 0 then continue; end if;
    if exists (
      select 1 from profiles p
      where p.id = uid
        and (p.kind = 'team' or new.visibility = 'client')
        and public.user_can_reach_task(uid, t.client_id, t.internal)
    ) then
      insert into notifications (user_id, actor_id, type, task_id, comment_id, asset_id, message)
      values (uid, new.author_id, 'mention', new.task_id, new.id, a_id, left(new.body, 280));
      notified := notified || uid;
    end if;
  end loop;
  return null;
end $$;

create or replace function public.comment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m text[];
  uid uuid;
  t tasks%rowtype;
  notified uuid[] := '{}';
  a_id uuid;
  author_kind text;
begin
  select * into t from tasks where id = new.task_id;
  select kind into author_kind from profiles where id = new.author_id;
  if new.asset_version_id is not null then
    select asset_id into a_id from asset_versions where id = new.asset_version_id;
  end if;

  for m in select regexp_matches(new.body, '@\[[^\]]*\]\(([0-9a-fA-F-]{36})\)', 'g') loop
    uid := m[1]::uuid;
    if uid = new.author_id or uid = any(notified) then continue; end if;
    if exists (
      select 1 from profiles p
      where p.id = uid
        and (p.kind = 'team' or new.visibility = 'client')
        and public.user_can_reach_task(uid, t.client_id, t.internal)
    ) then
      insert into notifications (user_id, actor_id, type, task_id, comment_id, asset_id, message)
      values (uid, new.author_id, 'mention', new.task_id, new.id, a_id, left(new.body, 280));
      notified := notified || uid;
    end if;
  end loop;

  if author_kind = 'client' then
    foreach uid in array t.assignee_ids loop
      if not (uid = any(notified)) then
        insert into notifications (user_id, actor_id, type, task_id, comment_id, asset_id, message)
        values (uid, new.author_id, 'client_comment', new.task_id, new.id, a_id, left(new.body, 280));
        notified := notified || uid;
      end if;
    end loop;
  end if;
  return new;
end $$;
