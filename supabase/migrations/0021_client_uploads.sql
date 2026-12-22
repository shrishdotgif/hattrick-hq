-- Clients add files and links, and the team shares parts of the vault with them.
--   * task_files.from_client                  : added by the client on their post
--   * client_files / client_folders
--       .from_client                          : added by the client on their Files page
--       .shared                               : the team pressed "Share with client"
--   * client_folders.client_uploads           : the one "Client uploads" folder in each vault
--   * notifications.client_id, item_count, emailed_at : "client added files" alerts, one per batch
-- Everything already in the vault and on tasks stays team only: both switches start off.
-- Client logins are not touched and stay hidden from clients.
-- Additive and safe to run more than once. Run after 0019. Paste into Supabase > SQL Editor > Run.

alter table public.task_files     add column if not exists from_client    boolean not null default false;
alter table public.client_files   add column if not exists from_client    boolean not null default false;
alter table public.client_files   add column if not exists shared         boolean not null default false;
alter table public.client_folders add column if not exists from_client    boolean not null default false;
alter table public.client_folders add column if not exists shared         boolean not null default false;
alter table public.client_folders add column if not exists client_uploads boolean not null default false;
create unique index if not exists client_folders_uploads_idx on public.client_folders (client_id) where client_uploads;

alter table public.notifications add column if not exists client_id  uuid references public.clients (id) on delete cascade;
alter table public.notifications add column if not exists item_count int not null default 1;
alter table public.notifications add column if not exists emailed_at timestamptz;

-- ---------------------------------------------------------------------------
-- What a client may see and do
-- ---------------------------------------------------------------------------

-- Is this folder, or any folder it sits in, open to the client?
create or replace function public.folder_open_to_client(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with recursive up as (
    select id, parent_id, (shared or from_client or client_uploads) as open from client_folders where id = fid
    union
    select f.id, f.parent_id, (f.shared or f.from_client or f.client_uploads) from client_folders f join up on f.id = up.parent_id
  )
  select coalesce(bool_or(open), false) from up;
$$;

-- Clients add only inside "Client uploads" (at any depth), never to folders the team shared.
create or replace function public.folder_takes_client_uploads(fid uuid, cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with recursive up as (
    select id, parent_id, client_uploads from client_folders where id = fid and client_id = cid
    union
    select f.id, f.parent_id, f.client_uploads from client_folders f join up on f.id = up.parent_id
  )
  select coalesce(bool_or(client_uploads), false) from up;
$$;

-- Is a vault file used on a task, by itself or through a linked folder?
create or replace function public.vault_file_on_task(file uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with recursive up as (
    select fo.id, fo.parent_id from client_folders fo join client_files f on f.folder_id = fo.id where f.id = file
    union
    select p.id, p.parent_id from client_folders p join up on p.id = up.parent_id
  )
  select exists (select 1 from task_vault_links where file_id = file)
      or exists (select 1 from task_vault_folder_links l join up on up.id = l.folder_id);
$$;

create or replace function public.client_folder_is_empty(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from client_files where folder_id = fid)
     and not exists (select 1 from client_folders where parent_id = fid);
$$;

-- A signed-in client who can see this post, while it is not scheduled or published yet.
create or replace function public.client_can_add_to_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not public.is_team() and public.can_see_task(tid)
     and exists (select 1 from tasks where id = tid and status not in ('scheduled', 'published'));
$$;

create or replace function public.is_client_of(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and kind = 'client') and public.has_client_access(cid);
$$;

-- These only answer questions for the rules below; signed-out visitors can't call them.
revoke all on function public.folder_open_to_client(uuid), public.folder_takes_client_uploads(uuid, uuid),
  public.vault_file_on_task(uuid), public.client_folder_is_empty(uuid),
  public.client_can_add_to_task(uuid), public.is_client_of(uuid) from public, anon;
grant execute on function public.folder_open_to_client(uuid), public.folder_takes_client_uploads(uuid, uuid),
  public.vault_file_on_task(uuid), public.client_folder_is_empty(uuid),
  public.client_can_add_to_task(uuid), public.is_client_of(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Who set what: the database fills in from_client and checks sharing
-- ---------------------------------------------------------------------------

-- A client's row may only point at a file they just uploaded for this task or vault: never at
-- another client's file, and never at one that is already in use (deleting the row deletes the file).
create or replace function public.check_client_upload(prefix text, skey text, link text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if link is not null and link !~* '^https?://' then raise exception 'Only web links can be added'; end if;
  if skey is null then return; end if;
  if left(skey, char_length(prefix)) <> prefix or skey ~ '\.\.' then raise exception 'Invalid upload'; end if;
  if exists (select 1 from client_files where storage_key = skey)
     or exists (select 1 from task_files where storage_key = skey)
     or exists (select 1 from asset_versions where storage_key = skey or thumb_key = skey) then
    raise exception 'This file was already added';
  end if;
end $$;
revoke all on function public.check_client_upload(text, text, text) from public, anon, authenticated;

create or replace function public.guard_task_file() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.from_client := old.from_client;
    return new;
  end if;
  new.from_client := auth.uid() is not null and not public.is_team();
  if new.from_client then
    new.created_at := now();
    perform public.check_client_upload('tasks/' || new.task_id || '/files/', new.storage_key, new.url);
  end if;
  return new;
end $$;
drop trigger if exists task_files_guard on public.task_files;
create trigger task_files_guard before insert or update on public.task_files
  for each row execute function public.guard_task_file();

create or replace function public.guard_client_file() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.from_client := old.from_client;
  else
    -- Files the database adds itself are never a client's, even when a client's action caused them.
    new.from_client := auth.uid() is not null and not public.in_system_update() and not public.is_team();
    if new.from_client then
      new.shared := false;
      new.created_at := now();
      perform public.check_client_upload('clients/' || new.client_id || '/vault/', new.storage_key, new.url);
    end if;
  end if;
  if auth.uid() is not null and new.shared
     and (tg_op = 'INSERT' or not old.shared) and not public.has_perm('send_to_client') then
    raise exception 'Your role can''t share with clients';
  end if;
  return new;
end $$;
drop trigger if exists client_files_guard on public.client_files;
create trigger client_files_guard before insert or update on public.client_files
  for each row execute function public.guard_client_file();

create or replace function public.guard_client_folder() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.from_client := old.from_client;
    new.client_uploads := old.client_uploads;
  elsif not public.in_system_update() then
    new.client_uploads := false;
    new.from_client := auth.uid() is not null and not public.is_team();
    if new.from_client then
      new.shared := false;
      new.created_at := now();
    end if;
  end if;
  if auth.uid() is not null and new.shared
     and (tg_op = 'INSERT' or not old.shared) and not public.has_perm('send_to_client') then
    raise exception 'Your role can''t share with clients';
  end if;
  return new;
end $$;
drop trigger if exists client_folders_guard on public.client_folders;
create trigger client_folders_guard before insert or update on public.client_folders
  for each row execute function public.guard_client_folder();

-- The client's "Client uploads" folder, made the first time it is needed.
create or replace function public.client_uploads_folder(cid uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null or not public.has_client_access(cid) then raise exception 'Not allowed'; end if;
  select id into fid from client_folders where client_id = cid and client_uploads;
  if fid is not null then return fid; end if;
  perform set_config('hattrick.system', '1', true);
  insert into client_folders (client_id, name, client_uploads) values (cid, 'Client uploads', true)
    on conflict (client_id) where client_uploads do nothing;
  perform set_config('hattrick.system', '', true);
  select id into fid from client_folders where client_id = cid and client_uploads;
  return fid;
end $$;
revoke all on function public.client_uploads_folder(uuid) from public, anon;
grant execute on function public.client_uploads_folder(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Access for clients. The team's own rules are unchanged; these add to them.
-- ---------------------------------------------------------------------------

drop policy if exists task_files_client_select on public.task_files;
create policy task_files_client_select on public.task_files for select using (
  from_client and not public.is_team() and public.can_see_task(task_id)
);
drop policy if exists task_files_client_insert on public.task_files;
create policy task_files_client_insert on public.task_files for insert with check (
  created_by = auth.uid() and kind in ('client', 'link') and public.client_can_add_to_task(task_id)
);
drop policy if exists task_files_client_delete on public.task_files;
create policy task_files_client_delete on public.task_files for delete using (
  from_client and created_by = auth.uid() and public.client_can_add_to_task(task_id)
);

drop policy if exists client_folders_client_select on public.client_folders;
create policy client_folders_client_select on public.client_folders for select using (
  public.is_client_of(client_id) and (shared or from_client or client_uploads or public.folder_open_to_client(parent_id))
);
drop policy if exists client_folders_client_insert on public.client_folders;
create policy client_folders_client_insert on public.client_folders for insert with check (
  created_by = auth.uid() and public.is_client_of(client_id) and public.folder_takes_client_uploads(parent_id, client_id)
);
-- Only their own folder, and only once it is empty, so nobody deletes a colleague's files with it.
drop policy if exists client_folders_client_delete on public.client_folders;
create policy client_folders_client_delete on public.client_folders for delete using (
  from_client and created_by = auth.uid() and public.is_client_of(client_id) and public.client_folder_is_empty(id)
);

drop policy if exists client_files_client_select on public.client_files;
create policy client_files_client_select on public.client_files for select using (
  public.is_client_of(client_id) and (shared or from_client or public.folder_open_to_client(folder_id))
);
drop policy if exists client_files_client_insert on public.client_files;
create policy client_files_client_insert on public.client_files for insert with check (
  created_by = auth.uid() and public.is_client_of(client_id) and public.folder_takes_client_uploads(folder_id, client_id)
);
drop policy if exists client_files_client_delete on public.client_files;
create policy client_files_client_delete on public.client_files for delete using (
  from_client and created_by = auth.uid() and public.is_client_of(client_id) and not public.vault_file_on_task(id)
);

-- ---------------------------------------------------------------------------
-- Tell the team. Files added within ten minutes of each other share one notification.
-- On a task: its assignees. In the vault (or with nobody assigned): the team on that client.
-- With nobody on the client either: admins.
-- ---------------------------------------------------------------------------

create or replace function public.notify_client_files() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  tid uuid;
  cid uuid;
  people uuid[];
  uid uuid;
begin
  if not new.from_client then return new; end if;
  if tg_table_name = 'task_files' then
    tid := new.task_id;
    select t.client_id, t.assignee_ids into cid, people from tasks t where t.id = tid;
  else
    cid := new.client_id;
  end if;
  select array_agg(p.id) into people from profiles p where p.id = any (people) and p.kind = 'team';
  if people is null then
    select array_agg(p.id) into people from client_members m join profiles p on p.id = m.user_id
    where m.client_id = cid and p.kind = 'team';
  end if;
  if people is null then
    select array_agg(p.id) into people from profiles p join roles r on r.id = public.role_of(p.id) where r.builtin = 'admin';
  end if;

  foreach uid in array coalesce(people, '{}') loop
    update notifications n
      set item_count = n.item_count + 1,
          message = regexp_replace(n.message, ' and \d+ more$', '') || ' and ' || n.item_count || ' more'
      where n.user_id = uid and n.actor_id = auth.uid() and n.type = 'client_files' and n.read_at is null
        and n.created_at > now() - interval '10 minutes'
        and n.task_id is not distinct from tid
        and n.client_id is not distinct from (case when tid is null then cid end);
    if not found then
      insert into notifications (user_id, actor_id, type, task_id, client_id, message)
      values (uid, auth.uid(), 'client_files', tid, case when tid is null then cid end, new.name);
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists task_files_notify on public.task_files;
create trigger task_files_notify after insert on public.task_files
  for each row execute function public.notify_client_files();
drop trigger if exists client_files_notify on public.client_files;
create trigger client_files_notify after insert on public.client_files
  for each row execute function public.notify_client_files();

-- Emails owed for the files the signed-in client just added. Each notification is emailed once.
create or replace function public.claim_client_file_emails()
returns table (email text, task_id uuid, client_id uuid, title text, message text)
language sql volatile security definer set search_path = public as $$
  with claimed as (
    update notifications n set emailed_at = now()
    where n.actor_id = auth.uid() and n.type = 'client_files' and n.emailed_at is null
      and n.created_at > now() - interval '10 minutes'
    returning n.*
  )
  select p.email, c.task_id, c.client_id, coalesce(t.title, cl.name), c.message
  from claimed c
  join profiles p on p.id = c.user_id
  left join tasks t on t.id = c.task_id
  left join clients cl on cl.id = c.client_id
  where public.notify_wants(c.user_id, 'client_files', 'email');
$$;
revoke all on function public.claim_client_file_emails() from public, anon;
grant execute on function public.claim_client_file_emails() to authenticated;

-- Same push function as before, plus the client's name when the notification is about their vault.
create or replace function public.claim_push_jobs()
returns table (
  notification_id uuid, user_id uuid, type text, task_id uuid, asset_id uuid, message text,
  recipient_kind text, task_title text, actor_name text, endpoint text, p256dh text, auth text
)
language sql volatile security definer set search_path = public as $$
  with claimed as (
    update notifications n set pushed_at = now()
    where n.actor_id = auth.uid() and n.pushed_at is null and n.created_at > now() - interval '5 minutes'
    returning n.*
  )
  select c.id, c.user_id, c.type, c.task_id, c.asset_id, c.message,
         r.kind, coalesce(t.title, o.title, cl.name), coalesce(nullif(a.full_name, ''), split_part(a.email, '@', 1)),
         s.endpoint, s.p256dh, s.auth
  from claimed c
  join profiles r on r.id = c.user_id
  join push_subscriptions s on s.user_id = c.user_id
  left join tasks t on t.id = c.task_id
  left join ops_tasks o on o.id = c.ops_task_id
  left join clients cl on cl.id = c.client_id
  left join profiles a on a.id = c.actor_id
  where public.notify_wants(c.user_id, c.type, 'push');
$$;

-- Lets the app find the new columns and functions straight away.
notify pgrst, 'reload schema';
