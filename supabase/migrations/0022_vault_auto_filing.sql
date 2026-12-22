-- Vault auto-filing: when a client post is Scheduled or Published, the latest version of each
-- deliverable is filed in that client's vault under  December 2026 > Name of task > File name.
--   * client_folders.auto_month   : this folder is a month folder (first day of the month)
--   * client_folders.auto_task_id : this folder belongs to that task
--   * client_files.auto_asset_id  : this file is that deliverable's latest version
--   * auto_name (both)            : the name the app gave it, so a name changed by hand is kept
--   * vault_filing_skips          : deliverables someone deleted from the vault; not filed again
-- The vault points at the file the task already has, so nothing is stored twice.
--   * Publish date moves to another month : the task's folder moves with it
--   * New version, or a new name           : updated in place
--   * Back to an earlier status            : leaves the vault, stays on the task
--   * Task deleted                         : its filed deliverables stay in the vault
-- Posts that are already Scheduled or Published are filed once, at the end of this file.
-- Additive and safe to run more than once. Run after 0021. Paste into Supabase > SQL Editor > Run.

alter table public.client_folders add column if not exists auto_month   date;
alter table public.client_folders add column if not exists auto_task_id uuid references public.tasks (id) on delete set null;
alter table public.client_folders add column if not exists auto_name    text;
create unique index if not exists client_folders_auto_month_idx on public.client_folders (client_id, auto_month) where auto_month is not null;
create unique index if not exists client_folders_auto_task_idx on public.client_folders (auto_task_id) where auto_task_id is not null;

alter table public.client_files add column if not exists auto_asset_id uuid references public.assets (id) on delete set null;
alter table public.client_files add column if not exists auto_name     text;
create unique index if not exists client_files_auto_asset_idx on public.client_files (auto_asset_id) where auto_asset_id is not null;
create index if not exists client_files_storage_key_idx on public.client_files (storage_key);

create table if not exists public.vault_filing_skips (
  asset_id   uuid primary key references public.assets (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Only the functions below use it.
alter table public.vault_filing_skips enable row level security;
revoke all on public.vault_filing_skips from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Filing
-- ---------------------------------------------------------------------------

-- "Reel.mp4", or "Reel (2).mp4" when something else in the folder already has that name.
create or replace function public.vault_free_name(cid uuid, parent uuid, base text, ext text, self uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  n int := 1;
  candidate text;
begin
  loop
    candidate := base || case when n > 1 then ' (' || n || ')' else '' end || ext;
    exit when not exists (
        select 1 from client_folders where client_id = cid and parent_id is not distinct from parent
          and lower(name) = lower(candidate) and id is distinct from self)
      and not exists (
        select 1 from client_files where client_id = cid and folder_id is not distinct from parent
          and lower(name) = lower(candidate) and id is distinct from self);
    n := n + 1;
  end loop;
  return candidate;
end $$;

-- Removes folders the app made that have nothing left in them.
create or replace function public.tidy_auto_folders(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Task folders first, so a month they leave empty goes too.
  for step in 1..2 loop
    delete from client_folders f
    where f.client_id = cid and f.auto_name is not null and f.created_by is null
      and (case when step = 1 then f.auto_month is null else f.auto_month is not null end)
      and not exists (select 1 from client_files x where x.folder_id = f.id)
      and not exists (select 1 from client_folders x where x.parent_id = f.id)
      and not exists (select 1 from task_vault_folder_links x where x.folder_id = f.id);
  end loop;
end $$;

-- Makes the vault match one task. Safe to call any number of times.
create or replace function public.file_task_deliverables(tid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  t tasks%rowtype;
  folder client_folders%rowtype;
  filed client_files%rowtype;
  a record;
  month date;
  month_id uuid;
  month_name text;
  free text;
  was text := coalesce(current_setting('hattrick.system', true), '');
begin
  select * into t from tasks where id = tid;
  if not found then return; end if;

  -- One at a time per client, so two uploads finishing together can't make the same folder twice.
  if t.client_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('vault-filing:' || t.client_id, 0));
  end if;
  perform set_config('hattrick.system', '1', true);

  -- The task moved to another client: take its files out of the old client's vault.
  for folder in select * from client_folders where auto_task_id = tid and client_id is distinct from t.client_id loop
    delete from client_files f using assets s
      where f.auto_asset_id = s.id and s.task_id = tid and f.client_id = folder.client_id;
    update client_folders set auto_task_id = null where id = folder.id;
    perform public.tidy_auto_folders(folder.client_id);
  end loop;

  if t.client_id is null or t.internal or t.status not in ('scheduled', 'published') then
    -- Not going out (any more). Files linked onto a task from the vault stay, so that task keeps them.
    delete from client_files f using assets s
      where f.auto_asset_id = s.id and s.task_id = tid
        and not exists (select 1 from task_vault_links l where l.file_id = f.id);
    if found then perform public.tidy_auto_folders(t.client_id); end if;
    perform set_config('hattrick.system', was, true);
    return;
  end if;

  folder := null;
  select * into folder from client_folders where auto_task_id = tid;

  -- Nothing to file: don't make an empty folder.
  if folder.id is null and not exists (
    select 1 from assets s where s.task_id = tid and s.status <> 'changes_requested'
      and exists (select 1 from asset_versions v where v.asset_id = s.id)
      and not exists (select 1 from vault_filing_skips k where k.asset_id = s.id)
      and not exists (select 1 from client_files f where f.auto_asset_id = s.id)
  ) then
    perform set_config('hattrick.system', was, true);
    return;
  end if;

  -- The month: the publish date, or else the month it was scheduled (which then sticks).
  month := date_trunc('month', coalesce(
    t.publish_date,
    (select m.auto_month from client_folders m where m.id = folder.parent_id),
    (t.updated_at at time zone 'Asia/Kolkata')::date))::date;

  -- A task folder that someone moved out of its month stays where they put it.
  if folder.id is null or exists (select 1 from client_folders m where m.id = folder.parent_id and m.auto_month is not null) then
    select id into month_id from client_folders where client_id = t.client_id and auto_month = month;
    if month_id is null then
      month_name := to_char(month, 'FMMonth YYYY');
      -- Use a "December 2026" folder the team already made.
      update client_folders set auto_month = month
        where id = (select id from client_folders where client_id = t.client_id and parent_id is null
                      and auto_month is null and auto_task_id is null and lower(btrim(name)) = lower(month_name)
                    order by created_at limit 1)
        returning id into month_id;
      if month_id is null then
        insert into client_folders (client_id, name, auto_name, auto_month) values (t.client_id, month_name, month_name, month)
          returning id into month_id;
      end if;
    end if;

    if folder.id is null then
      free := public.vault_free_name(t.client_id, month_id, coalesce(nullif(btrim(left(btrim(t.title), 110)), ''), 'Untitled'), '', null);
      insert into client_folders (client_id, parent_id, name, auto_name, auto_task_id)
        values (t.client_id, month_id, free, free, tid) returning * into folder;
    elsif folder.parent_id <> month_id then
      update client_folders set parent_id = month_id where id = folder.id returning * into folder;
      perform public.tidy_auto_folders(t.client_id);
    end if;
  end if;

  -- Follow the task's title, unless the folder was renamed by hand.
  if folder.name = folder.auto_name then
    free := public.vault_free_name(t.client_id, folder.parent_id, coalesce(nullif(btrim(left(btrim(t.title), 110)), ''), 'Untitled'), '', folder.id);
    if free <> folder.name then
      update client_folders set name = free, auto_name = free where id = folder.id;
    end if;
  end if;

  for a in
    select s.id, s.title, s.status, v.storage_key, v.mime, v.size_bytes,
           coalesce(lower(substring(v.storage_key from '\.[A-Za-z0-9]{1,5}$')), '') as ext
    from assets s
    join lateral (select * from asset_versions x where x.asset_id = s.id order by x.version desc limit 1) v on true
    where s.task_id = tid and not exists (select 1 from vault_filing_skips k where k.asset_id = s.id)
    order by s.created_at, s.id
  loop
    filed := null;
    select * into filed from client_files where auto_asset_id = a.id;
    -- A file sent back for changes isn't filed until that is cleared; one already filed stays.
    if filed.id is null and a.status = 'changes_requested' then continue; end if;
    free := public.vault_free_name(t.client_id, coalesce(filed.folder_id, folder.id),
      coalesce(nullif(btrim(left(regexp_replace(a.title, regexp_replace(a.ext, '\.', '\\.') || '$', '', 'i'), 180)), ''), 'Untitled'), a.ext, filed.id);
    if filed.id is null then
      insert into client_files (client_id, folder_id, kind, name, auto_name, auto_asset_id, storage_key, mime, size_bytes)
        values (t.client_id, folder.id, 'file', free, free, a.id, a.storage_key, a.mime, a.size_bytes);
    elsif filed.storage_key <> a.storage_key or (filed.name = filed.auto_name and filed.name <> free) then
      update client_files set
        storage_key = a.storage_key, mime = a.mime, size_bytes = a.size_bytes,
        name = case when filed.name = filed.auto_name then free else name end,
        auto_name = case when filed.name = filed.auto_name then free else auto_name end
      where id = filed.id;
    end if;
  end loop;

  perform set_config('hattrick.system', was, true);
end $$;

-- Only the triggers below run these; nobody can call them directly.
revoke all on function public.vault_free_name(uuid, uuid, text, text, uuid), public.tidy_auto_folders(uuid),
  public.file_task_deliverables(uuid) from public, anon, authenticated;

-- Same check as in 0021, repeated because an earlier copy of 0021 took a file the database adds
-- itself for a client's upload, and refused it. Nothing changes if 0021 is already up to date.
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

-- ---------------------------------------------------------------------------
-- When to file
-- ---------------------------------------------------------------------------

create or replace function public.vault_file_on_task_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.file_task_deliverables(new.id);
  return null;
end $$;
drop trigger if exists tasks_vault_filing on public.tasks;
create trigger tasks_vault_filing after update on public.tasks
  for each row when (
    (new.status in ('scheduled', 'published') or old.status in ('scheduled', 'published'))
    and (new.status, new.publish_date, new.title, new.client_id, new.internal)
        is distinct from (old.status, old.publish_date, old.title, old.client_id, old.internal)
  ) execute function public.vault_file_on_task_change();

create or replace function public.vault_file_on_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  select t.id into tid from assets s join tasks t on t.id = s.task_id
    where s.id = new.asset_id and t.status in ('scheduled', 'published');
  if tid is not null then perform public.file_task_deliverables(tid); end if;
  return null;
end $$;
drop trigger if exists asset_versions_vault_filing on public.asset_versions;
create trigger asset_versions_vault_filing after insert on public.asset_versions
  for each row execute function public.vault_file_on_version();

create or replace function public.vault_file_on_asset() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
  was text := coalesce(current_setting('hattrick.system', true), '');
begin
  if tg_op = 'UPDATE' then
    if exists (select 1 from tasks where id = new.task_id and status in ('scheduled', 'published')) then
      perform public.file_task_deliverables(new.task_id);
    end if;
    return null;
  end if;
  -- One deliverable deleted from a task leaves the vault too. When the whole task is being
  -- deleted its row is already gone here, and its files stay in the vault.
  if exists (select 1 from tasks where id = old.task_id) then
    perform set_config('hattrick.system', '1', true);
    delete from client_files where auto_asset_id = old.id returning client_id into cid;
    if cid is not null then perform public.tidy_auto_folders(cid); end if;
    perform set_config('hattrick.system', was, true);
  end if;
  return old;
end $$;
drop trigger if exists assets_vault_filing on public.assets;
create trigger assets_vault_filing after update on public.assets
  for each row when ((new.title, new.status) is distinct from (old.title, old.status))
  execute function public.vault_file_on_asset();
drop trigger if exists assets_vault_filing_delete on public.assets;
create trigger assets_vault_filing_delete before delete on public.assets
  for each row execute function public.vault_file_on_asset();

-- Someone deleted a filed deliverable (or its folder) from the vault: remember, and don't file it again.
create or replace function public.vault_file_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.in_system_update() then
    insert into vault_filing_skips (asset_id) select id from assets where id = old.auto_asset_id
      on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists client_files_filing_deleted on public.client_files;
create trigger client_files_filing_deleted after delete on public.client_files
  for each row when (old.auto_asset_id is not null) execute function public.vault_file_deleted();

-- ---------------------------------------------------------------------------
-- The vault and a task can now share one stored file, so deleting either checks the other first.
-- Given storage keys, returns the ones something still uses. It looks at everything, including
-- rows the person can't see.
-- ---------------------------------------------------------------------------

create or replace function public.storage_keys_in_use(keys text[]) returns setof text
language sql stable security definer set search_path = public as $$
  select k from unnest(keys) as k
  where auth.uid() is not null and (
       exists (select 1 from client_files where storage_key = k)
    or exists (select 1 from task_files where storage_key = k)
    or exists (select 1 from asset_versions where storage_key = k or thumb_key = k));
$$;
revoke all on function public.storage_keys_in_use(text[]) from public, anon;
grant execute on function public.storage_keys_in_use(text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- File the posts that are already Scheduled or Published
-- ---------------------------------------------------------------------------

do $$
declare tid uuid;
begin
  for tid in select id from public.tasks where status in ('scheduled', 'published') and not internal and client_id is not null
             order by publish_date nulls last, created_at loop
    perform public.file_task_deliverables(tid);
  end loop;
end $$;

-- Lets the app find the new columns and function straight away.
notify pgrst, 'reload schema';

select count(*) as deliverables_filed_in_vault from public.client_files where auto_asset_id is not null;
