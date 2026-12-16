-- Richer task fields, files and links, custom fields, and comment reactions/editing.
-- Nothing is deleted: today's single assignee and platform become the first entry
-- of the new lists, and the old columns are kept in step for older code.
-- Run after 0004. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- New task columns
-- ---------------------------------------------------------------------------

alter table public.tasks add column if not exists assignee_ids uuid[] not null default '{}';
alter table public.tasks add column if not exists reviewer_ids uuid[] not null default '{}';
alter table public.tasks add column if not exists platforms    text[] not null default '{}';
alter table public.tasks add column if not exists sizes        text[] not null default '{}';
alter table public.tasks add column if not exists tags         text[] not null default '{}';
alter table public.tasks add column if not exists campaign     text;
alter table public.tasks add column if not exists shoot_date   date;
alter table public.tasks add column if not exists live_url     text;
alter table public.tasks add column if not exists custom       jsonb not null default '{}'::jsonb;

-- Carry today's values over (only where the new lists are still empty).
update public.tasks set assignee_ids = array[assignee_id]
  where assignee_id is not null and assignee_ids = '{}';
update public.tasks set platforms = array[btrim(platform)]
  where coalesce(btrim(platform), '') <> '' and platforms = '{}';

create index if not exists tasks_assignee_ids_idx on public.tasks using gin (assignee_ids);
create index if not exists tasks_reviewer_ids_idx on public.tasks using gin (reviewer_ids);
create index if not exists tasks_platforms_idx    on public.tasks using gin (platforms);
create index if not exists tasks_tags_idx         on public.tasks using gin (tags);
create index if not exists tasks_campaign_idx     on public.tasks (client_id, campaign);

-- Keep the old single-value columns in step with the lists, both ways.
create or replace function public.sync_task_lists() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.assignee_ids is not distinct from old.assignee_ids
     and new.assignee_id is distinct from old.assignee_id then
    new.assignee_ids := case when new.assignee_id is null then '{}' else array[new.assignee_id] end;
  end if;
  if tg_op = 'UPDATE' and new.platforms is not distinct from old.platforms
     and new.platform is distinct from old.platform then
    new.platforms := case when coalesce(btrim(new.platform), '') = '' then '{}' else array[btrim(new.platform)] end;
  end if;
  if tg_op = 'INSERT' and new.assignee_ids = '{}' and new.assignee_id is not null then
    new.assignee_ids := array[new.assignee_id];
  end if;
  if tg_op = 'INSERT' and new.platforms = '{}' and coalesce(btrim(new.platform), '') <> '' then
    new.platforms := array[btrim(new.platform)];
  end if;
  -- No duplicates, no blanks.
  new.assignee_ids := array(select x from unnest(new.assignee_ids) with ordinality u(x, n)
                            where x is not null group by x order by min(n));
  new.reviewer_ids := array(select x from unnest(new.reviewer_ids) with ordinality u(x, n)
                            where x is not null group by x order by min(n));
  new.platforms := array(select btrim(x) from unnest(new.platforms) with ordinality u(x, n)
                         where coalesce(btrim(x), '') <> '' group by btrim(x) order by min(n));
  new.assignee_id := new.assignee_ids[1];
  new.platform := new.platforms[1];
  return new;
end $$;
drop trigger if exists tasks_a_sync_lists on public.tasks;
create trigger tasks_a_sync_lists before insert or update on public.tasks
  for each row execute function public.sync_task_lists();

-- Everyone newly added to a task is told, not only the first assignee.
drop trigger if exists tasks_assignment_notify on public.tasks;
create or replace function public.task_assignment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  foreach uid in array new.assignee_ids loop
    if uid is distinct from auth.uid()
       and (tg_op = 'INSERT' or not (uid = any(old.assignee_ids))) then
      insert into notifications (user_id, actor_id, type, task_id, message)
      values (uid, auth.uid(), 'assigned', new.id, new.title);
    end if;
  end loop;
  foreach uid in array new.reviewer_ids loop
    if uid is distinct from auth.uid() and not (uid = any(new.assignee_ids))
       and (tg_op = 'INSERT' or not (uid = any(old.reviewer_ids))) then
      insert into notifications (user_id, actor_id, type, task_id, message)
      values (uid, auth.uid(), 'review_requested', new.id, new.title);
    end if;
  end loop;
  return new;
end $$;
create trigger tasks_assignment_notify after insert or update of assignee_ids, reviewer_ids on public.tasks
  for each row execute function public.task_assignment_notify();

-- ---------------------------------------------------------------------------
-- New permissions: resolve others' comments, manage task fields
-- ---------------------------------------------------------------------------

-- First run only: Admin and Manager can resolve anyone's comments; only Admin manages fields.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'roles' and column_name = 'resolve_comments') then
    alter table public.roles add column resolve_comments boolean not null default false;
    update public.roles set resolve_comments = true where builtin in ('admin', 'manager');
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'roles' and column_name = 'manage_fields') then
    alter table public.roles add column manage_fields boolean not null default false;
    update public.roles set manage_fields = true where builtin = 'admin';
  end if;
end $$;

create or replace function public.user_has_perm(uid uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case perm
      when 'all_clients'      then r.all_clients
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
      new.all_clients := true; new.create_tasks := true; new.edit_tasks := true;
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
-- Task edits: the new fields need "Edit task details" too
-- ---------------------------------------------------------------------------

create or replace function public.guard_task() returns trigger
language plpgsql security definer set search_path = public as $$
begin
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
  if (new.client_id, new.title, new.description, new.priority, new.assignee_ids, new.reviewer_ids, new.job_role,
      new.deadline, new.delivery_date, new.publish_date, new.shoot_date, new.platforms, new.content_type,
      new.sizes, new.tags, new.campaign, new.live_url, new.caption, new.custom)
     is distinct from
     (old.client_id, old.title, old.description, old.priority, old.assignee_ids, old.reviewer_ids, old.job_role,
      old.deadline, old.delivery_date, old.publish_date, old.shoot_date, old.platforms, old.content_type,
      old.sizes, old.tags, old.campaign, old.live_url, old.caption, old.custom)
     and not public.has_perm('edit_tasks') then
    raise exception 'Your role can''t edit task details';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Pick-lists (platforms, formats, sizes, tags) and custom fields
-- ---------------------------------------------------------------------------

create table if not exists public.task_options (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('platform', 'format', 'size', 'tag')),
  label      text not null check (char_length(btrim(label)) between 1 and 40),
  color      text,
  sort       int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists task_options_label_idx on public.task_options (kind, lower(label));

insert into public.task_options (kind, label, sort)
select v.kind, v.label, v.sort from (values
  ('platform', 'Instagram', 1), ('platform', 'Facebook', 2), ('platform', 'LinkedIn', 3), ('platform', 'X', 4),
  ('platform', 'YouTube', 5), ('platform', 'TikTok', 6), ('platform', 'Pinterest', 7), ('platform', 'Website', 8),
  ('format', 'Post', 1), ('format', 'Carousel', 2), ('format', 'Reel', 3), ('format', 'Story', 4),
  ('format', 'Video', 5), ('format', 'Blog', 6), ('format', 'Ad', 7),
  ('size', '9:16', 1), ('size', '4:5', 2), ('size', '1:1', 3), ('size', '16:9', 4)
) as v(kind, label, sort)
where not exists (select 1 from public.task_options o where o.kind = v.kind);

-- Anything already used on tasks stays pickable.
insert into public.task_options (kind, label, sort)
select distinct 'platform', btrim(p), 100 from public.tasks, unnest(platforms) p
where btrim(p) <> '' and lower(btrim(p)) <> 'other'
on conflict do nothing;
insert into public.task_options (kind, label, sort)
select distinct 'format', btrim(content_type), 100 from public.tasks
where coalesce(btrim(content_type), '') <> '' and lower(btrim(content_type)) <> 'other'
on conflict do nothing;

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
    end if;
    perform set_config('hattrick.system', '', true);
  end if;
  return null;
end $$;
drop trigger if exists task_options_renamed on public.task_options;
create trigger task_options_renamed after update of label on public.task_options
  for each row execute function public.task_option_renamed();

create table if not exists public.task_fields (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  type       text not null check (type in ('text', 'long_text', 'number', 'date', 'select', 'multi_select',
                                           'person', 'people', 'link', 'checkbox')),
  options    text[] not null default '{}',
  sort       int not null default 0,
  archived   boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.task_options enable row level security;
alter table public.task_fields  enable row level security;
grant select, insert, update, delete on public.task_options, public.task_fields to authenticated, service_role;
revoke all on public.task_options, public.task_fields from anon;

drop policy if exists task_options_select on public.task_options;
create policy task_options_select on public.task_options for select using (public.is_team());
drop policy if exists task_options_manage on public.task_options;
create policy task_options_manage on public.task_options for all using (public.has_perm('manage_fields'))
  with check (public.has_perm('manage_fields'));

drop policy if exists task_fields_select on public.task_fields;
create policy task_fields_select on public.task_fields for select using (public.is_team());
drop policy if exists task_fields_manage on public.task_fields;
create policy task_fields_manage on public.task_fields for all using (public.has_perm('manage_fields'))
  with check (public.has_perm('manage_fields'));

-- ---------------------------------------------------------------------------
-- Client files, attachments and links (team only; clients never see these)
-- ---------------------------------------------------------------------------

create table if not exists public.task_files (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  kind        text not null check (kind in ('client', 'attachment', 'link')),
  name        text not null,
  url         text,
  storage_key text,
  mime        text,
  size_bytes  bigint,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  check ((kind = 'link') = (url is not null)),
  check ((kind = 'link') = (storage_key is null))
);
create index if not exists task_files_task_idx on public.task_files (task_id);

alter table public.task_files enable row level security;
grant select, insert, update, delete on public.task_files to authenticated, service_role;
revoke all on public.task_files from anon;

drop policy if exists task_files_select on public.task_files;
create policy task_files_select on public.task_files for select using (
  public.is_team() and public.can_see_task(task_id)
);
drop policy if exists task_files_insert on public.task_files;
create policy task_files_insert on public.task_files for insert with check (
  created_by = auth.uid() and public.can_edit_task(task_id)
  and public.has_perm(case when kind = 'link' then 'edit_tasks' else 'upload_files' end)
);
drop policy if exists task_files_update on public.task_files;
create policy task_files_update on public.task_files for update using (
  public.can_edit_task(task_id) and public.has_perm(case when kind = 'link' then 'edit_tasks' else 'upload_files' end)
) with check (public.can_edit_task(task_id));
drop policy if exists task_files_delete on public.task_files;
create policy task_files_delete on public.task_files for delete using (
  public.can_edit_task(task_id)
  and (created_by = auth.uid() or public.has_perm(case when kind = 'link' then 'edit_tasks' else 'upload_files' end))
);

-- ---------------------------------------------------------------------------
-- Comments: emoji reactions, editing, and who may resolve
-- ---------------------------------------------------------------------------

alter table public.comments add column if not exists edited_at timestamptz;

create table if not exists public.comment_reactions (
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  emoji      text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id, emoji)
);
create index if not exists comment_reactions_comment_idx on public.comment_reactions (comment_id);

alter table public.comment_reactions enable row level security;
grant select, insert, delete on public.comment_reactions to authenticated, service_role;
revoke all on public.comment_reactions from anon;

create or replace function public.can_see_comment(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from comments c
    where c.id = cid and public.can_see_task(c.task_id) and (public.is_team() or c.visibility = 'client')
  );
$$;

drop policy if exists comment_reactions_select on public.comment_reactions;
create policy comment_reactions_select on public.comment_reactions for select using (public.can_see_comment(comment_id));
drop policy if exists comment_reactions_insert on public.comment_reactions;
create policy comment_reactions_insert on public.comment_reactions for insert with check (
  user_id = auth.uid() and public.can_see_comment(comment_id)
);
drop policy if exists comment_reactions_delete on public.comment_reactions;
create policy comment_reactions_delete on public.comment_reactions for delete using (user_id = auth.uid());

-- Only the author edits the text; the author or a role allowed to resolve others' comments resolves.
create or replace function public.guard_comment_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.in_system_update() then return new; end if;
  if (new.task_id, new.asset_version_id, new.parent_id, new.author_id, new.visibility, new.created_at)
     is distinct from (old.task_id, old.asset_version_id, old.parent_id, old.author_id, old.visibility, old.created_at) then
    raise exception 'That part of a comment can''t be changed';
  end if;
  if (new.body, new.timecode, new.frame, new.pos_x, new.pos_y, new.drawing)
     is distinct from (old.body, old.timecode, old.frame, old.pos_x, old.pos_y, old.drawing) then
    if old.author_id <> auth.uid() then raise exception 'Only the person who wrote a comment can edit it'; end if;
    if new.body is distinct from old.body then new.edited_at := now(); end if;
  end if;
  if new.resolved is distinct from old.resolved
     and old.author_id <> auth.uid() and not public.has_perm('resolve_comments') then
    raise exception 'Only the person who wrote it, an Admin or a Manager can resolve this comment';
  end if;
  return new;
end $$;
drop trigger if exists comments_guard_update on public.comments;
create trigger comments_guard_update before update on public.comments
  for each row execute function public.guard_comment_update();

-- People newly @mentioned in an edit are told too.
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
        and (public.user_has_perm(p.id, 'all_clients')
             or exists (select 1 from client_members cm where cm.client_id = t.client_id and cm.user_id = uid))
    ) then
      insert into notifications (user_id, actor_id, type, task_id, comment_id, asset_id, message)
      values (uid, new.author_id, 'mention', new.task_id, new.id, a_id, left(new.body, 280));
      notified := notified || uid;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists comments_edit_notify on public.comments;
create trigger comments_edit_notify after update of body on public.comments
  for each row execute function public.comment_edit_notify();

-- Client comments and decisions now reach every assignee.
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
        and (public.user_has_perm(p.id, 'all_clients')
             or exists (select 1 from client_members cm where cm.client_id = t.client_id and cm.user_id = uid))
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

create or replace function public.client_decide_task(tid uuid, decision text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks%rowtype; uid uuid;
begin
  if decision not in ('approved', 'changes_requested') then
    raise exception 'Invalid decision';
  end if;
  if not public.can_see_task(tid) then
    raise exception 'Not allowed';
  end if;
  update tasks set status = decision where id = tid returning * into t;
  foreach uid in array t.assignee_ids loop
    if uid <> auth.uid() then
      insert into notifications (user_id, actor_id, type, task_id, message)
      values (uid, auth.uid(), 'client_decision', tid,
              case decision when 'approved' then 'Approved: ' else 'Changes requested: ' end || t.title);
    end if;
  end loop;
end $$;

create or replace function public.client_decide_asset(aid uuid, decision text) returns void
language plpgsql security definer set search_path = public as $$
declare a assets%rowtype; t tasks%rowtype; uid uuid;
begin
  if decision not in ('approved', 'changes_requested') then
    raise exception 'Invalid decision';
  end if;
  select * into a from assets where id = aid;
  if a.id is null or not public.can_see_task(a.task_id) then
    raise exception 'Not allowed';
  end if;
  update assets set status = decision where id = aid;
  select * into t from tasks where id = a.task_id;
  foreach uid in array t.assignee_ids loop
    if uid <> auth.uid() then
      insert into notifications (user_id, actor_id, type, task_id, asset_id, message)
      values (uid, auth.uid(), 'client_decision', t.id, aid,
              case decision when 'approved' then 'Approved: ' else 'Changes requested: ' end || a.title);
    end if;
  end loop;
end $$;
