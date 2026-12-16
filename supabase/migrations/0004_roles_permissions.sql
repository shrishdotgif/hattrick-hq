-- Roles with their own access.
-- Each team member has one role (Admin, Manager, Member, or one you add such as
-- Designer). The role decides which clients they see and what they can do.
-- Nobody's access changes when you run this: existing people move to a role
-- that does exactly what they could do before.
-- Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.roles (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(btrim(name)) between 1 and 40),
  builtin          text unique check (builtin in ('admin', 'manager', 'member')),
  all_clients      boolean not null default false,
  create_tasks     boolean not null default true,
  edit_tasks       boolean not null default true,
  approve_status   boolean not null default true,
  send_to_client   boolean not null default true,
  delete_tasks     text not null default 'own' check (delete_tasks in ('any', 'own', 'none')),
  upload_files     boolean not null default true,
  approve_files    boolean not null default true,
  delete_comments  boolean not null default false,
  manage_team      boolean not null default false,
  manage_clients   boolean not null default false,
  manage_roles     boolean not null default false,
  created_at       timestamptz not null default now()
);
create unique index if not exists roles_name_lower_idx on public.roles (lower(name));

alter table public.profiles add column if not exists role_id uuid references public.roles (id) on delete restrict;
alter table public.invites  add column if not exists role_id uuid references public.roles (id) on delete restrict;
create index if not exists profiles_role_idx on public.profiles (role_id);

grant select, insert, update, delete on public.roles to authenticated, service_role;
revoke all on public.roles from anon;

-- Built-in roles, set up to do exactly what Admin / Manager / Member did before.
insert into public.roles (name, builtin, all_clients, delete_tasks, delete_comments, manage_team, manage_clients, manage_roles)
select 'Admin', 'admin', true, 'any', true, true, true, true
where not exists (select 1 from public.roles where builtin = 'admin');
insert into public.roles (name, builtin, delete_tasks)
select 'Manager', 'manager', 'any'
where not exists (select 1 from public.roles where builtin = 'manager');
insert into public.roles (name, builtin, delete_tasks)
select 'Member', 'member', 'own'
where not exists (select 1 from public.roles where builtin = 'member');

-- ---------------------------------------------------------------------------
-- Permission helpers
-- ---------------------------------------------------------------------------

-- A person's role (falls back to their old access level if they have none yet).
create or replace function public.role_of(uid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(p.role_id, (select r.id from roles r where r.builtin = p.app_role))
  from profiles p where p.id = uid and p.kind = 'team';
$$;

create or replace function public.user_has_perm(uid uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case perm
      when 'all_clients'     then r.all_clients
      when 'create_tasks'    then r.create_tasks
      when 'edit_tasks'      then r.edit_tasks
      when 'approve_status'  then r.approve_status
      when 'send_to_client'  then r.send_to_client
      when 'delete_any_task' then r.delete_tasks = 'any'
      when 'delete_own_task' then r.delete_tasks in ('any', 'own')
      when 'upload_files'    then r.upload_files
      when 'approve_files'   then r.approve_files
      when 'delete_comments' then r.delete_comments
      when 'manage_team'     then r.manage_team
      when 'manage_clients'  then r.manage_clients
      when 'manage_roles'    then r.manage_roles
      else false end
    from roles r where r.id = public.role_of(uid)
  ), false);
$$;

create or replace function public.has_perm(perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.user_has_perm(auth.uid(), perm);
$$;

-- "Admin" now means: has the Admin role.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from roles r where r.id = public.role_of(auth.uid()) and r.builtin = 'admin');
$$;

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_perm('delete_any_task');
$$;

create or replace function public.has_client_access(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_perm('all_clients')
      or exists (select 1 from client_members where client_id = cid and user_id = auth.uid());
$$;

-- Set inside trusted database functions (role delete/rename) so the per-person
-- checks below don't block the knock-on updates they make.
create or replace function public.in_system_update() returns boolean
language sql stable as $$
  select coalesce(current_setting('hattrick.system', true), '') = '1';
$$;

-- ---------------------------------------------------------------------------
-- Move existing people onto roles (only touches people without a role yet)
-- ---------------------------------------------------------------------------

do $$
declare
  rec record;
  role_name text;
  base roles%rowtype;
  rid uuid;
begin
  -- Each job title + access level pair in use becomes a role with that access.
  -- A title used with two access levels gets one role per level, e.g. "Designer (Manager)".
  for rec in
    with used as (
      select btrim(job_role) as title, app_role from profiles
      where kind = 'team' and role_id is null and app_role <> 'admin' and coalesce(btrim(job_role), '') <> ''
      union
      select btrim(job_role), app_role from invites
      where kind = 'team' and role_id is null and app_role <> 'admin' and coalesce(btrim(job_role), '') <> ''
    )
    select title, app_role, (select count(distinct u2.app_role) from used u2 where lower(u2.title) = lower(u.title)) as levels
    from used u
  loop
    role_name := case when rec.levels > 1 then rec.title || ' (' || initcap(rec.app_role) || ')' else rec.title end;
    select * into base from roles where builtin = rec.app_role;
    select id into rid from roles where lower(name) = lower(role_name);
    if rid is null then
      insert into roles (name, all_clients, create_tasks, edit_tasks, approve_status, send_to_client, delete_tasks,
                         upload_files, approve_files, delete_comments, manage_team, manage_clients, manage_roles)
      values (role_name, base.all_clients, base.create_tasks, base.edit_tasks, base.approve_status, base.send_to_client,
              base.delete_tasks, base.upload_files, base.approve_files, base.delete_comments, base.manage_team,
              base.manage_clients, base.manage_roles)
      returning id into rid;
    end if;
    update profiles set role_id = rid
      where kind = 'team' and role_id is null and app_role = rec.app_role and lower(btrim(job_role)) = lower(rec.title);
    update invites set role_id = rid
      where kind = 'team' and role_id is null and app_role = rec.app_role and lower(btrim(job_role)) = lower(rec.title);
  end loop;

  -- Everyone else keeps their access level as a role.
  update profiles p set role_id = r.id from roles r
    where p.kind = 'team' and p.role_id is null and r.builtin = p.app_role;
  update invites i set role_id = r.id from roles r
    where i.kind = 'team' and i.role_id is null and r.builtin = i.app_role;

  -- Labels added from the earlier "custom roles" list become roles with Member access.
  if to_regclass('public.job_roles') is not null then
    select * into base from roles where builtin = 'member';
    insert into roles (name, all_clients, create_tasks, edit_tasks, approve_status, send_to_client, delete_tasks,
                       upload_files, approve_files, delete_comments, manage_team, manage_clients, manage_roles)
    select j.name, base.all_clients, base.create_tasks, base.edit_tasks, base.approve_status, base.send_to_client,
           base.delete_tasks, base.upload_files, base.approve_files, base.delete_comments, base.manage_team,
           base.manage_clients, base.manage_roles
    from job_roles j
    where not exists (select 1 from roles r where lower(r.name) = lower(j.name));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Keep names in step, and safeguards
-- ---------------------------------------------------------------------------

-- A person's/invite's job_role and app_role always mirror their role.
create or replace function public.sync_role_fields() returns trigger
language plpgsql security definer set search_path = public as $$
declare r roles%rowtype;
begin
  if new.kind = 'client' then
    new.role_id := null;
    return new;
  end if;
  if new.role_id is null then return new; end if;
  select * into r from roles where id = new.role_id;
  new.job_role := r.name;
  new.app_role := case when r.builtin = 'admin' then 'admin' when r.delete_tasks = 'any' then 'manager' else 'member' end;
  return new;
end $$;
drop trigger if exists profiles_aa_sync_role on public.profiles;
create trigger profiles_aa_sync_role before insert or update of role_id, kind on public.profiles
  for each row execute function public.sync_role_fields();
drop trigger if exists invites_aa_sync_role on public.invites;
create trigger invites_aa_sync_role before insert or update of role_id, kind on public.invites
  for each row execute function public.sync_role_fields();

-- Only people who can manage the team change roles; only Admins hand out or take away Admin.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.in_system_update() then return new; end if;
  if (new.kind is distinct from old.kind or new.role_id is distinct from old.role_id
      or new.app_role is distinct from old.app_role or new.email is distinct from old.email)
     and not public.has_perm('manage_team') then
    raise exception 'Your role can''t change people''s roles';
  end if;
  if new.role_id is distinct from old.role_id and not public.is_admin()
     and exists (select 1 from roles r where r.id in (old.role_id, new.role_id) and r.builtin = 'admin') then
    raise exception 'Only an Admin can give or take away the Admin role';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

create or replace function public.guard_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.in_system_update() then return new; end if;
  if new.role_id is not null and not public.is_admin()
     and exists (select 1 from roles r where r.id = new.role_id and r.builtin = 'admin') then
    raise exception 'Only an Admin can invite someone as Admin';
  end if;
  return new;
end $$;
drop trigger if exists invites_guard on public.invites;
create trigger invites_guard before insert or update on public.invites
  for each row execute function public.guard_invite();

-- There must always be at least one Admin.
create or replace function public.keep_one_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from roles r where r.id = old.role_id and r.builtin = 'admin')
     and not exists (
       select 1 from profiles p join roles r on r.id = p.role_id
       where r.builtin = 'admin' and p.kind = 'team'
     ) then
    raise exception 'Hattrick HQ needs at least one Admin. Make someone else Admin first.';
  end if;
  return null;
end $$;
drop trigger if exists profiles_keep_admin on public.profiles;
create trigger profiles_keep_admin after update of role_id, kind or delete on public.profiles
  for each row execute function public.keep_one_admin();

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
      new.manage_team := true; new.manage_clients := true; new.manage_roles := true;
    end if;
  elsif auth.uid() is not null then
    new.builtin := null;
  end if;
  return new;
end $$;
drop trigger if exists roles_guard on public.roles;
create trigger roles_guard before insert or update or delete on public.roles
  for each row execute function public.guard_role();

-- Renaming a role renames it everywhere: people, invites and the Role field on tasks.
create or replace function public.role_renamed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.name is distinct from old.name then
    perform set_config('hattrick.system', '1', true);
    update profiles set job_role = new.name where role_id = new.id;
    update invites set job_role = new.name where role_id = new.id;
    update tasks set job_role = new.name where lower(job_role) = lower(old.name);
    perform set_config('hattrick.system', '', true);
  end if;
  return null;
end $$;
drop trigger if exists roles_renamed on public.roles;
create trigger roles_renamed after update of name on public.roles
  for each row execute function public.role_renamed();

-- Deleting a role moves its people, invites and tasks to another role first.
create or replace function public.delete_role(rid uuid, move_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare old_r roles%rowtype; new_r roles%rowtype;
begin
  if not public.has_perm('manage_roles') then raise exception 'Your role can''t manage roles'; end if;
  select * into old_r from roles where id = rid;
  select * into new_r from roles where id = move_to;
  if old_r.id is null then raise exception 'That role no longer exists'; end if;
  if old_r.builtin = 'admin' then raise exception 'The Admin role can''t be deleted'; end if;
  if new_r.id is null or new_r.id = old_r.id then raise exception 'Pick another role to move people to'; end if;
  if new_r.builtin = 'admin' and not public.is_admin() then
    raise exception 'Only an Admin can move people to the Admin role';
  end if;
  perform set_config('hattrick.system', '1', true);
  update profiles set role_id = move_to where role_id = rid;
  update invites set role_id = move_to where role_id = rid;
  update tasks set job_role = new_r.name where lower(job_role) = lower(old_r.name);
  delete from roles where id = rid;
  perform set_config('hattrick.system', '', true);
end $$;
revoke all on function public.delete_role(uuid, uuid) from public, anon;
grant execute on function public.delete_role(uuid, uuid) to authenticated;

-- What a role can do on tasks. Clients act through their own functions and aren't checked here.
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
  if (new.client_id, new.title, new.description, new.priority, new.assignee_id, new.job_role, new.deadline,
      new.delivery_date, new.publish_date, new.platform, new.content_type, new.caption)
     is distinct from
     (old.client_id, old.title, old.description, old.priority, old.assignee_id, old.job_role, old.deadline,
      old.delivery_date, old.publish_date, old.platform, old.content_type, old.caption)
     and not public.has_perm('edit_tasks') then
    raise exception 'Your role can''t edit task details';
  end if;
  return new;
end $$;
drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before insert or update on public.tasks
  for each row execute function public.guard_task();

-- What a role can do with files.
create or replace function public.guard_asset() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.in_system_update() or not public.is_team() then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status and new.title is not distinct from old.title then
    if new.status = 'approved' and not public.has_perm('approve_files') then
      raise exception 'Your role can''t approve files';
    end if;
    if not (public.has_perm('approve_files') or public.has_perm('upload_files')) then
      raise exception 'Your role can''t change file review status';
    end if;
    return new;
  end if;
  if not public.has_perm('upload_files') then
    raise exception 'Your role can''t upload, rename or delete files';
  end if;
  if tg_op = 'UPDATE' and new.status = 'approved' and old.status is distinct from 'approved'
     and not public.has_perm('approve_files') then
    raise exception 'Your role can''t approve files';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists assets_guard on public.assets;
create trigger assets_guard before insert or update or delete on public.assets
  for each row execute function public.guard_asset();

create or replace function public.guard_asset_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.in_system_update() and public.is_team()
     and not public.has_perm('upload_files') then
    raise exception 'Your role can''t upload or delete files';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists asset_versions_guard on public.asset_versions;
create trigger asset_versions_guard before insert or delete on public.asset_versions
  for each row execute function public.guard_asset_version();

-- ---------------------------------------------------------------------------
-- Row level security, now driven by role permissions
-- ---------------------------------------------------------------------------

alter table public.roles enable row level security;
drop policy if exists roles_select on public.roles;
create policy roles_select on public.roles for select using (public.is_team());
drop policy if exists roles_manage on public.roles;
create policy roles_manage on public.roles for all using (public.has_perm('manage_roles'))
  with check (public.has_perm('manage_roles'));

drop policy if exists clients_select on public.clients;
create policy clients_select on public.clients for select using (
  public.has_client_access(id) or public.has_perm('manage_clients')
);
drop policy if exists clients_admin_all on public.clients;
create policy clients_admin_all on public.clients for all using (public.has_perm('manage_clients'))
  with check (public.has_perm('manage_clients'));

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (
  id = auth.uid()
  or public.has_perm('all_clients')
  or public.has_perm('manage_team')
  or (public.is_team() and kind = 'team')
  or public.shares_client_with(id)
);
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update using (public.has_perm('manage_team'))
  with check (public.has_perm('manage_team'));
drop policy if exists profiles_admin_delete on public.profiles;
create policy profiles_admin_delete on public.profiles for delete using (public.has_perm('manage_team'));

drop policy if exists client_members_select on public.client_members;
create policy client_members_select on public.client_members for select using (
  user_id = auth.uid() or public.has_perm('all_clients') or public.has_perm('manage_team')
  or (public.is_team() and public.has_client_access(client_id))
);
drop policy if exists client_members_admin_all on public.client_members;
create policy client_members_admin_all on public.client_members for all using (public.has_perm('manage_team'))
  with check (public.has_perm('manage_team'));

drop policy if exists invites_admin_all on public.invites;
create policy invites_admin_all on public.invites for all using (public.has_perm('manage_team'))
  with check (public.has_perm('manage_team'));

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete using (
  public.has_client_access(client_id)
  and (public.has_perm('delete_any_task') or (created_by = auth.uid() and public.has_perm('delete_own_task')))
);

drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments for delete using (
  author_id = auth.uid() or public.has_perm('delete_comments')
);

-- New sign-ins get the role from their invite.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  inv invites%rowtype;
  cid uuid;
begin
  select * into inv from invites where lower(email) = lower(new.email);

  if inv.email is null then
    raise exception 'This email has not been invited to Hattrick HQ';
  end if;

  insert into profiles (id, email, full_name, avatar_url, kind, app_role, job_role, role_id)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    inv.kind,
    case when inv.kind = 'client' then 'member' else inv.app_role end,
    inv.job_role,
    case when inv.kind = 'client' then null
         else coalesce(inv.role_id, (select id from roles where builtin = inv.app_role)) end
  );

  foreach cid in array inv.client_ids loop
    insert into client_members (client_id, user_id) values (cid, new.id) on conflict do nothing;
  end loop;
  delete from invites where email = inv.email;
  return new;
end $$;

-- Mentions reach anyone whose role sees all clients, not only Admins.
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
    -- recipient must have access to the client, and must be team for internal comments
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

  if author_kind = 'client' and t.assignee_id is not null and not (t.assignee_id = any(notified)) then
    insert into notifications (user_id, actor_id, type, task_id, comment_id, asset_id, message)
    values (t.assignee_id, new.author_id, 'client_comment', new.task_id, new.id, a_id, left(new.body, 280));
  end if;
  return new;
end $$;

-- Show each person's and invite's role name as their title.
update public.profiles p set job_role = r.name from public.roles r
  where p.role_id = r.id and p.job_role is distinct from r.name;
update public.invites i set job_role = r.name from public.roles r
  where i.role_id = r.id and i.job_role is distinct from r.name;
