-- Client vault: a files drive and a logins table for each client, plus linking
-- vault files onto tasks (so the same file is never uploaded twice).
--   * client_folders / client_files : the Files tab on a client page
--   * task_vault_links              : vault files linked onto a task
--   * client_logins                 : the Logins tab (passwords are encrypted by the
--                                     app with VAULT_ENCRYPTION_KEY before they get here)
--   * roles.view_logins             : new role permission, "See and edit client logins"
-- Team only: clients never see any of it (not even in the portal).
-- Additive and safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- New role permission: see and edit client logins (Admin and Manager to start)
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'roles' and column_name = 'view_logins') then
    alter table public.roles add column view_logins boolean not null default false;
    update public.roles set view_logins = true where builtin in ('admin', 'manager');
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
      when 'view_logins'         then r.view_logins
      else false end
    from roles r where r.id = public.role_of(uid)
  ), false);
$$;

-- The Admin role always keeps every permission (same guard as before, plus view_logins).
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
      new.view_logins := true;
    end if;
  elsif auth.uid() is not null then
    new.builtin := null;
  end if;
  return new;
end $$;

-- Team member who can see this client.
create or replace function public.team_can_see_client(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team() and public.has_client_access(cid);
$$;

-- ---------------------------------------------------------------------------
-- Folders
-- ---------------------------------------------------------------------------

create table if not exists public.client_folders (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients (id) on delete cascade,
  parent_id  uuid,
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, client_id),
  -- A sub-folder always belongs to the same client as its parent.
  foreign key (parent_id, client_id) references public.client_folders (id, client_id) on delete cascade,
  check (parent_id is null or parent_id <> id)
);
create index if not exists client_folders_client_idx on public.client_folders (client_id);

-- ---------------------------------------------------------------------------
-- Files and links
-- ---------------------------------------------------------------------------

create table if not exists public.client_files (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients (id) on delete cascade,
  folder_id   uuid,
  kind        text not null check (kind in ('file', 'link')),
  name        text not null check (char_length(btrim(name)) between 1 and 200),
  url         text,
  storage_key text,
  mime        text,
  size_bytes  bigint,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  check ((kind = 'link') = (url is not null)),
  check ((kind = 'link') = (storage_key is null)),
  -- A file's folder always belongs to the same client; deleting a folder deletes what's in it.
  foreign key (folder_id, client_id) references public.client_folders (id, client_id) on delete cascade
);
create index if not exists client_files_client_idx on public.client_files (client_id);
create index if not exists client_files_folder_idx on public.client_files (folder_id);

-- ---------------------------------------------------------------------------
-- Vault files linked onto tasks
-- ---------------------------------------------------------------------------

create table if not exists public.task_vault_links (
  task_id    uuid not null references public.tasks (id) on delete cascade,
  file_id    uuid not null references public.client_files (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (task_id, file_id)
);
create index if not exists task_vault_links_file_idx on public.task_vault_links (file_id);
-- Which part of the task's files it shows in: Client files, Attachments or Links.
alter table public.task_vault_links add column if not exists section text not null default 'client';
alter table public.task_vault_links drop constraint if exists task_vault_links_section_check;
alter table public.task_vault_links add constraint task_vault_links_section_check check (section in ('client', 'attachment', 'link'));

-- ---------------------------------------------------------------------------
-- Logins (secret is ciphertext written by the app; the database never sees the password)
-- ---------------------------------------------------------------------------

create table if not exists public.client_logins (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients (id) on delete cascade,
  platform   text not null check (char_length(btrim(platform)) between 1 and 80),
  username   text,
  secret     text,
  url        text,
  notes      text,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_logins_client_idx on public.client_logins (client_id);

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

alter table public.client_folders   enable row level security;
alter table public.client_files     enable row level security;
alter table public.task_vault_links enable row level security;
alter table public.client_logins    enable row level security;
grant select, insert, update, delete on public.client_folders, public.client_files,
  public.task_vault_links, public.client_logins to authenticated, service_role;
revoke all on public.client_folders, public.client_files, public.task_vault_links, public.client_logins from anon;

-- Folders and files: every team member on the client can see them; adding, renaming,
-- moving and deleting follows "Upload, rename and delete files" (anyone may remove their own).
drop policy if exists client_folders_select on public.client_folders;
create policy client_folders_select on public.client_folders for select using (public.team_can_see_client(client_id));
drop policy if exists client_folders_insert on public.client_folders;
create policy client_folders_insert on public.client_folders for insert with check (
  created_by = auth.uid() and public.team_can_see_client(client_id) and public.has_perm('upload_files')
);
drop policy if exists client_folders_update on public.client_folders;
create policy client_folders_update on public.client_folders for update
  using (public.team_can_see_client(client_id) and public.has_perm('upload_files'))
  with check (public.team_can_see_client(client_id));
drop policy if exists client_folders_delete on public.client_folders;
create policy client_folders_delete on public.client_folders for delete using (
  public.team_can_see_client(client_id) and (created_by = auth.uid() or public.has_perm('upload_files'))
);

drop policy if exists client_files_select on public.client_files;
create policy client_files_select on public.client_files for select using (public.team_can_see_client(client_id));
drop policy if exists client_files_insert on public.client_files;
create policy client_files_insert on public.client_files for insert with check (
  created_by = auth.uid() and public.team_can_see_client(client_id) and public.has_perm('upload_files')
);
drop policy if exists client_files_update on public.client_files;
create policy client_files_update on public.client_files for update
  using (public.team_can_see_client(client_id) and public.has_perm('upload_files'))
  with check (public.team_can_see_client(client_id));
drop policy if exists client_files_delete on public.client_files;
create policy client_files_delete on public.client_files for delete using (
  public.team_can_see_client(client_id) and (created_by = auth.uid() or public.has_perm('upload_files'))
);

-- Links: anyone who can edit the task, and only files of that task's own client.
drop policy if exists task_vault_links_select on public.task_vault_links;
create policy task_vault_links_select on public.task_vault_links for select using (
  public.is_team() and public.can_see_task(task_id)
);
drop policy if exists task_vault_links_insert on public.task_vault_links;
create policy task_vault_links_insert on public.task_vault_links for insert with check (
  created_by = auth.uid() and public.can_edit_task(task_id)
  and exists (
    select 1 from public.client_files f join public.tasks t on t.client_id = f.client_id
    where f.id = file_id and t.id = task_id
  )
);
drop policy if exists task_vault_links_delete on public.task_vault_links;
create policy task_vault_links_delete on public.task_vault_links for delete using (public.can_edit_task(task_id));

-- Logins: only roles with "See and edit client logins", on clients they can see.
drop policy if exists client_logins_all on public.client_logins;
create policy client_logins_all on public.client_logins for all
  using (public.team_can_see_client(client_id) and public.has_perm('view_logins'))
  with check (public.team_can_see_client(client_id) and public.has_perm('view_logins'));
