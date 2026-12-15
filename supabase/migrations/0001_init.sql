-- Hattrick HQ: schema, access rules (RLS) and triggers.
-- Paste into the Supabase SQL editor and click Run (or `supabase db push`).
-- Safe to run again: it skips what already exists and refreshes policies,
-- functions, triggers and permissions.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.clients (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  color       text not null default '#6366f1',
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- One row per signed-in person. kind = 'team' (Hattrick staff) or 'client'.
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text,
  avatar_url  text,
  kind        text not null default 'team' check (kind in ('team', 'client')),
  app_role    text not null default 'member' check (app_role in ('admin', 'manager', 'member')),
  job_role    text,
  created_at  timestamptz not null default now()
);

-- Who can see which client. Applies to team members and client users alike.
create table if not exists public.client_members (
  client_id  uuid not null references public.clients (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  primary key (client_id, user_id)
);

-- Only invited emails can sign in (except the very first user, who becomes admin).
create table if not exists public.invites (
  email       text primary key,
  kind        text not null default 'team' check (kind in ('team', 'client')),
  app_role    text not null default 'member' check (app_role in ('admin', 'manager', 'member')),
  job_role    text,
  client_ids  uuid[] not null default '{}',
  invited_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.tasks (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients (id) on delete cascade,
  title          text not null,
  description    text,
  status         text not null default 'todo' check (status in
                   ('todo', 'in_progress', 'internal_review', 'client_review',
                    'changes_requested', 'approved', 'scheduled', 'published')),
  priority       text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  assignee_id    uuid references public.profiles (id) on delete set null,
  job_role       text,
  deadline       date,
  delivery_date  date,
  publish_date   date,
  platform       text,
  content_type   text,
  caption        text,
  client_visible boolean not null default false,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists tasks_client_idx on public.tasks (client_id);
create index if not exists tasks_assignee_idx on public.tasks (assignee_id);
create index if not exists tasks_publish_idx on public.tasks (publish_date);
create index if not exists tasks_deadline_idx on public.tasks (deadline);

create table if not exists public.caption_versions (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  body        text not null,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists caption_versions_task_idx on public.caption_versions (task_id);

create table if not exists public.assets (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  title       text not null,
  kind        text not null check (kind in ('image', 'video')),
  status      text not null default 'in_review' check (status in ('in_review', 'changes_requested', 'approved')),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists assets_task_idx on public.assets (task_id);

create table if not exists public.asset_versions (
  id           uuid primary key default gen_random_uuid(),
  asset_id     uuid not null references public.assets (id) on delete cascade,
  version      int not null,
  storage_key  text not null,
  mime         text not null,
  size_bytes   bigint,
  fps          numeric not null default 30,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (asset_id, version)
);

create table if not exists public.comments (
  id                uuid primary key default gen_random_uuid(),
  task_id           uuid not null references public.tasks (id) on delete cascade,
  asset_version_id  uuid references public.asset_versions (id) on delete cascade,
  parent_id         uuid references public.comments (id) on delete cascade,
  author_id         uuid not null references public.profiles (id) on delete cascade,
  visibility        text not null default 'internal' check (visibility in ('internal', 'client')),
  body              text not null,
  timecode          numeric,          -- seconds into the video
  frame             int,              -- frame number at the asset's fps
  pos_x             numeric,          -- 0..1, pinned point on image/frame
  pos_y             numeric,
  drawing           jsonb,            -- [{color, points: [[x,y],...]}], normalised 0..1
  resolved          boolean not null default false,
  created_at        timestamptz not null default now()
);
create index if not exists comments_task_idx on public.comments (task_id);
create index if not exists comments_asset_version_idx on public.comments (asset_version_id);

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  actor_id    uuid references public.profiles (id) on delete set null,
  type        text not null,            -- 'mention' | 'assigned' | 'client_comment' | 'client_decision'
  task_id     uuid references public.tasks (id) on delete cascade,
  comment_id  uuid references public.comments (id) on delete cascade,
  asset_id    uuid references public.assets (id) on delete cascade,
  message     text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, read_at);

-- ---------------------------------------------------------------------------
-- Data API access. Since 2026 Supabase no longer grants these automatically on
-- new tables, and without them every query from the app fails with
-- "permission denied". Row level security below still decides which rows
-- each person can see.
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies can call them without recursion)
-- ---------------------------------------------------------------------------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and app_role = 'admin' and kind = 'team');
$$;

create or replace function public.is_team() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and kind = 'team');
$$;

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and kind = 'team' and app_role in ('admin', 'manager'));
$$;

create or replace function public.has_client_access(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or exists (select 1 from client_members where client_id = cid and user_id = auth.uid());
$$;

create or replace function public.shares_client_with(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from client_members mine
    join client_members theirs on theirs.client_id = mine.client_id
    where mine.user_id = auth.uid() and theirs.user_id = uid
  );
$$;

-- Can the current user see this task? Clients only see tasks marked client_visible.
create or replace function public.can_see_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from tasks t
    where t.id = tid
      and public.has_client_access(t.client_id)
      and (public.is_team() or t.client_visible)
  );
$$;

create or replace function public.can_edit_task(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team() and exists (
    select 1 from tasks t where t.id = tid and public.has_client_access(t.client_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.clients          enable row level security;
alter table public.profiles         enable row level security;
alter table public.client_members   enable row level security;
alter table public.invites          enable row level security;
alter table public.tasks            enable row level security;
alter table public.caption_versions enable row level security;
alter table public.assets           enable row level security;
alter table public.asset_versions   enable row level security;
alter table public.comments         enable row level security;
alter table public.notifications    enable row level security;

-- clients
drop policy if exists clients_select on public.clients;
create policy clients_select on public.clients for select using (public.has_client_access(id));
drop policy if exists clients_admin_all on public.clients;
create policy clients_admin_all on public.clients for all using (public.is_admin()) with check (public.is_admin());

-- profiles: team sees everyone on the team plus client users of their clients;
-- client users see themselves and the people on their own clients.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (
  id = auth.uid()
  or public.is_admin()
  or (public.is_team() and kind = 'team')
  or public.shares_client_with(id)
);
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid());
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists profiles_admin_delete on public.profiles;
create policy profiles_admin_delete on public.profiles for delete using (public.is_admin());

-- Members cannot promote themselves: only admins may change kind/app_role.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and (new.kind is distinct from old.kind or new.app_role is distinct from old.app_role
          or new.email is distinct from old.email) then
    raise exception 'Only admins can change roles';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- client_members
drop policy if exists client_members_select on public.client_members;
create policy client_members_select on public.client_members for select using (
  user_id = auth.uid() or public.is_admin() or (public.is_team() and public.has_client_access(client_id))
);
drop policy if exists client_members_admin_all on public.client_members;
create policy client_members_admin_all on public.client_members for all using (public.is_admin()) with check (public.is_admin());

-- invites
drop policy if exists invites_admin_all on public.invites;
create policy invites_admin_all on public.invites for all using (public.is_admin()) with check (public.is_admin());

-- tasks
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select using (
  public.has_client_access(client_id) and (public.is_team() or client_visible)
);
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert with check (
  public.is_team() and public.has_client_access(client_id)
);
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update using (
  public.is_team() and public.has_client_access(client_id)
) with check (public.is_team() and public.has_client_access(client_id));
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete using (
  public.has_client_access(client_id) and (public.is_manager() or created_by = auth.uid())
);

-- caption versions (written by trigger)
drop policy if exists caption_versions_select on public.caption_versions;
create policy caption_versions_select on public.caption_versions for select using (public.can_see_task(task_id));

-- assets
drop policy if exists assets_select on public.assets;
create policy assets_select on public.assets for select using (public.can_see_task(task_id));
drop policy if exists assets_insert on public.assets;
create policy assets_insert on public.assets for insert with check (public.can_edit_task(task_id));
drop policy if exists assets_update on public.assets;
create policy assets_update on public.assets for update using (public.can_edit_task(task_id))
  with check (public.can_edit_task(task_id));
drop policy if exists assets_delete on public.assets;
create policy assets_delete on public.assets for delete using (public.can_edit_task(task_id));

-- asset versions
drop policy if exists asset_versions_select on public.asset_versions;
create policy asset_versions_select on public.asset_versions for select using (
  exists (select 1 from assets a where a.id = asset_id and public.can_see_task(a.task_id))
);
drop policy if exists asset_versions_insert on public.asset_versions;
create policy asset_versions_insert on public.asset_versions for insert with check (
  exists (select 1 from assets a where a.id = asset_id and public.can_edit_task(a.task_id))
);
drop policy if exists asset_versions_delete on public.asset_versions;
create policy asset_versions_delete on public.asset_versions for delete using (
  exists (select 1 from assets a where a.id = asset_id and public.can_edit_task(a.task_id))
);

-- comments: team sees internal + client comments; clients only see the client board.
drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments for select using (
  public.can_see_task(task_id) and (public.is_team() or visibility = 'client')
);
drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert with check (
  author_id = auth.uid()
  and public.can_see_task(task_id)
  and (public.is_team() or visibility = 'client')
);
drop policy if exists comments_update on public.comments;
create policy comments_update on public.comments for update using (
  public.can_see_task(task_id) and (author_id = auth.uid() or public.is_team())
) with check (public.can_see_task(task_id) and (public.is_team() or visibility = 'client'));
drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments for delete using (author_id = auth.uid() or public.is_admin());

-- notifications
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select using (user_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update using (user_id = auth.uid())
  with check (user_id = auth.uid());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- New sign-in: create a profile from the matching invite. Anyone without an invite
-- is rejected. Bootstrap the first admin with:
--   insert into public.invites (email, app_role) values ('you@yourdomain.com', 'admin');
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

  insert into profiles (id, email, full_name, avatar_url, kind, app_role, job_role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    inv.kind,
    case when inv.kind = 'client' then 'member' else inv.app_role end,
    inv.job_role
  );

  if inv.email is not null then
    foreach cid in array inv.client_ids loop
      insert into client_members (client_id, user_id) values (cid, new.id) on conflict do nothing;
    end loop;
    delete from invites where email = inv.email;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at fresh and keep caption history.
create or replace function public.task_before_update() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_touch before update on public.tasks
  for each row execute function public.task_before_update();

create or replace function public.task_caption_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.caption is not null and new.caption <> ''
     and (tg_op = 'INSERT' or new.caption is distinct from old.caption) then
    insert into caption_versions (task_id, body, created_by) values (new.id, new.caption, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists tasks_caption_history on public.tasks;
create trigger tasks_caption_history after insert or update of caption on public.tasks
  for each row execute function public.task_caption_history();

-- Notify on assignment.
create or replace function public.task_assignment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and new.assignee_id is distinct from auth.uid()
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    insert into notifications (user_id, actor_id, type, task_id, message)
    values (new.assignee_id, auth.uid(), 'assigned', new.id, new.title);
  end if;
  return new;
end $$;
drop trigger if exists tasks_assignment_notify on public.tasks;
create trigger tasks_assignment_notify after insert or update of assignee_id on public.tasks
  for each row execute function public.task_assignment_notify();

-- Mentions are stored in comment bodies as @[Name](uuid). Notify each mentioned
-- person who can actually see the comment. Client comments also notify the assignee.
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
        and (p.app_role = 'admin' and p.kind = 'team'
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
drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row execute function public.comment_notify();

-- ---------------------------------------------------------------------------
-- Client actions (clients cannot edit tasks directly)
-- ---------------------------------------------------------------------------

create or replace function public.client_decide_task(tid uuid, decision text) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks%rowtype;
begin
  if decision not in ('approved', 'changes_requested') then
    raise exception 'Invalid decision';
  end if;
  if not public.can_see_task(tid) then
    raise exception 'Not allowed';
  end if;
  update tasks set status = decision where id = tid returning * into t;
  if t.assignee_id is not null and t.assignee_id <> auth.uid() then
    insert into notifications (user_id, actor_id, type, task_id, message)
    values (t.assignee_id, auth.uid(), 'client_decision', tid,
            case decision when 'approved' then 'Approved: ' else 'Changes requested: ' end || t.title);
  end if;
end $$;

create or replace function public.client_decide_asset(aid uuid, decision text) returns void
language plpgsql security definer set search_path = public as $$
declare a assets%rowtype; t tasks%rowtype;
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
  if t.assignee_id is not null and t.assignee_id <> auth.uid() then
    insert into notifications (user_id, actor_id, type, task_id, asset_id, message)
    values (t.assignee_id, auth.uid(), 'client_decision', t.id, aid,
            case decision when 'approved' then 'Approved: ' else 'Changes requested: ' end || a.title);
  end if;
end $$;

revoke all on function public.client_decide_task(uuid, text) from public, anon;
revoke all on function public.client_decide_asset(uuid, text) from public, anon;
grant execute on function public.client_decide_task(uuid, text) to authenticated;
grant execute on function public.client_decide_asset(uuid, text) to authenticated;

-- Emails of the people notified about a comment; only the comment's author may ask
-- (used by the app to send mention emails right after posting).
create or replace function public.comment_email_recipients(cid uuid)
returns table (email text, full_name text, kind text, type text)
language sql stable security definer set search_path = public as $$
  select p.email, p.full_name, p.kind, n.type
  from notifications n
  join profiles p on p.id = n.user_id
  join comments c on c.id = n.comment_id
  where n.comment_id = cid and c.author_id = auth.uid();
$$;
revoke all on function public.comment_email_recipients(uuid) from public, anon;
grant execute on function public.comment_email_recipients(uuid) to authenticated;
