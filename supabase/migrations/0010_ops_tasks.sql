-- Internal & ops tracker: a to-do style tracker for the agency's own work (admin, finance,
-- hiring, tools…), separate from client content tasks.
--
-- What this does:
--   * new tables ops_tasks and ops_comments, team-only, behind the existing
--     "See and create internal tasks" role permission (clients can never read them)
--   * copies every existing internal task (and its comments, links and files) into the
--     new tracker with the same id, so old links keep working
--   * hides the old internal rows from the regular task lists (nothing is deleted)
--   * stops new internal tasks being created as regular tasks
--
-- Run after 0009. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- Who can use the tracker
-- ---------------------------------------------------------------------------

create or replace function public.can_use_ops() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_team() and public.has_perm('internal_tasks');
$$;

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------

create table if not exists public.ops_tasks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(btrim(title)) between 1 and 300),
  notes        text,
  status       text not null default 'todo' check (status in ('todo', 'in_progress', 'waiting', 'done')),
  priority     text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  category     text,
  owner_id     uuid references public.profiles (id) on delete set null,
  helper_ids   uuid[] not null default '{}',
  -- Who checks the work before it's done.
  reviewer_ids uuid[] not null default '{}',
  due_date     date,
  -- [{ "id": "…", "text": "…", "done": false }]
  checklist    jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array'),
  -- [{ "id": "…", "name": "…", "url": "…" }]
  links        jsonb not null default '[]' check (jsonb_typeof(links) = 'array'),
  repeat       text not null default 'none'
               check (repeat in ('none', 'daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  -- The next copy of a repeating task, once this one is done.
  next_id      uuid references public.ops_tasks (id) on delete set null,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  completed_at timestamptz
);
-- (for anyone who ran an earlier copy of this file)
alter table public.ops_tasks add column if not exists reviewer_ids uuid[] not null default '{}';

create index if not exists ops_tasks_open_due_idx on public.ops_tasks (due_date) where status <> 'done';
create index if not exists ops_tasks_owner_idx on public.ops_tasks (owner_id);
create index if not exists ops_tasks_helpers_idx on public.ops_tasks using gin (helper_ids);
create index if not exists ops_tasks_reviewers_idx on public.ops_tasks using gin (reviewer_ids);

alter table public.ops_tasks enable row level security;
grant select, insert, update, delete on public.ops_tasks to authenticated, service_role;
revoke all on public.ops_tasks from anon;

drop policy if exists ops_tasks_select on public.ops_tasks;
create policy ops_tasks_select on public.ops_tasks for select using (public.can_use_ops());
drop policy if exists ops_tasks_insert on public.ops_tasks;
create policy ops_tasks_insert on public.ops_tasks for insert with check (public.can_use_ops());
drop policy if exists ops_tasks_update on public.ops_tasks;
create policy ops_tasks_update on public.ops_tasks for update using (public.can_use_ops()) with check (public.can_use_ops());
drop policy if exists ops_tasks_delete on public.ops_tasks;
create policy ops_tasks_delete on public.ops_tasks for delete using (
  public.can_use_ops() and (created_by = auth.uid() or public.has_perm('delete_any_task'))
);

-- Housekeeping on every save: tidy title, stamp times, owner never doubles as a helper.
create or replace function public.ops_task_before() returns trigger
language plpgsql set search_path = public as $$
begin
  new.title := regexp_replace(btrim(new.title), '\s+', ' ', 'g');
  new.helper_ids := array(select distinct u from unnest(coalesce(new.helper_ids, '{}')) u
                          where u is distinct from new.owner_id);
  new.reviewer_ids := array(select distinct u from unnest(coalesce(new.reviewer_ids, '{}')) u where u is not null);
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status <> 'done' then
      new.completed_at := coalesce(new.completed_at, now());
    end if;
  else
    new.completed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists ops_tasks_before on public.ops_tasks;
create trigger ops_tasks_before before insert or update on public.ops_tasks
  for each row execute function public.ops_task_before();

-- Repeating tasks: ticking one done creates the next one (once), due one period later.
create or replace function public.ops_task_repeat() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base date;
  next_due date;
  new_id uuid;
begin
  if new.repeat = 'none' or new.status <> 'done' or old.status = 'done' or new.next_id is not null then
    return null;
  end if;
  base := coalesce(new.due_date, current_date);
  -- The copy is made by the system: its people aren't told about it as a new assignment.
  perform set_config('hattrick.system', '1', true);
  next_due := base + case new.repeat
    when 'daily' then interval '1 day'
    when 'weekly' then interval '7 days'
    when 'biweekly' then interval '14 days'
    when 'monthly' then interval '1 month'
    when 'quarterly' then interval '3 months'
    else interval '1 year' end;
  insert into ops_tasks (title, notes, priority, category, owner_id, helper_ids, reviewer_ids, due_date, checklist, links, repeat, created_by)
  values (
    new.title, new.notes, new.priority, new.category, new.owner_id, new.helper_ids, new.reviewer_ids, next_due,
    coalesce((select jsonb_agg(i || '{"done": false}'::jsonb) from jsonb_array_elements(new.checklist) i), '[]'),
    new.links, new.repeat, new.created_by
  )
  returning id into new_id;
  update ops_tasks set next_id = new_id where id = new.id;
  perform set_config('hattrick.system', '', true);
  return null;
end $$;
drop trigger if exists ops_tasks_repeat on public.ops_tasks;
create trigger ops_tasks_repeat after update of status on public.ops_tasks
  for each row execute function public.ops_task_repeat();

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------

create table if not exists public.ops_comments (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.ops_tasks (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null default auth.uid(),
  body       text not null check (char_length(btrim(body)) between 1 and 10000),
  edited_at  timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ops_comments_task_idx on public.ops_comments (task_id, created_at);

alter table public.ops_comments enable row level security;
grant select, insert, update, delete on public.ops_comments to authenticated, service_role;
revoke all on public.ops_comments from anon;

drop policy if exists ops_comments_select on public.ops_comments;
create policy ops_comments_select on public.ops_comments for select using (public.can_use_ops());
drop policy if exists ops_comments_insert on public.ops_comments;
create policy ops_comments_insert on public.ops_comments for insert with check (
  public.can_use_ops() and author_id = auth.uid()
);
drop policy if exists ops_comments_update on public.ops_comments;
create policy ops_comments_update on public.ops_comments for update using (
  public.can_use_ops() and author_id = auth.uid()
) with check (author_id = auth.uid());
drop policy if exists ops_comments_delete on public.ops_comments;
create policy ops_comments_delete on public.ops_comments for delete using (
  public.can_use_ops() and (author_id = auth.uid() or public.has_perm('delete_comments'))
);

-- ---------------------------------------------------------------------------
-- Notifications: assignments and @mentions (only people who can open the tracker)
-- ---------------------------------------------------------------------------

alter table public.notifications add column if not exists ops_task_id uuid references public.ops_tasks (id) on delete cascade;
alter table public.notifications add column if not exists ops_comment_id uuid references public.ops_comments (id) on delete cascade;

create or replace function public.user_can_use_ops(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = uid and kind = 'team') and public.user_has_perm(uid, 'internal_tasks');
$$;

create or replace function public.ops_task_assignment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if auth.uid() is null or public.in_system_update() then return null; end if;
  for uid in
    select u from unnest(array_prepend(new.owner_id, new.helper_ids)) u
    where u is not null and u is distinct from auth.uid()
      and (tg_op = 'INSERT' or not coalesce(u = any(array_prepend(old.owner_id, old.helper_ids)), false))
  loop
    if public.user_can_use_ops(uid) then
      insert into notifications (user_id, actor_id, type, ops_task_id, message)
      values (uid, auth.uid(), 'assigned', new.id, new.title);
    end if;
  end loop;
  for uid in
    select u from unnest(new.reviewer_ids) u
    where u is distinct from auth.uid()
      and not coalesce(u = any(array_prepend(new.owner_id, new.helper_ids)), false)
      and (tg_op = 'INSERT' or not coalesce(u = any(old.reviewer_ids), false))
  loop
    if public.user_can_use_ops(uid) then
      insert into notifications (user_id, actor_id, type, ops_task_id, message)
      values (uid, auth.uid(), 'review_requested', new.id, new.title);
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists ops_tasks_assignment_notify on public.ops_tasks;
create trigger ops_tasks_assignment_notify after insert or update of owner_id, helper_ids, reviewer_ids on public.ops_tasks
  for each row execute function public.ops_task_assignment_notify();

create or replace function public.ops_comment_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m text[];
  uid uuid;
  notified uuid[] := '{}';
begin
  if auth.uid() is null or public.in_system_update() then return null; end if;
  for m in select regexp_matches(new.body, '@\[[^\]]*\]\(([0-9a-fA-F-]{36})\)', 'g') loop
    uid := m[1]::uuid;
    if uid = new.author_id or uid = any(notified) then continue; end if;
    if tg_op = 'UPDATE' and position(uid::text in old.body) > 0 then continue; end if;
    if public.user_can_use_ops(uid) then
      insert into notifications (user_id, actor_id, type, ops_task_id, ops_comment_id, message)
      values (uid, new.author_id, 'mention', new.task_id, new.id, left(new.body, 280));
      notified := notified || uid;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists ops_comments_notify on public.ops_comments;
create trigger ops_comments_notify after insert or update of body on public.ops_comments
  for each row execute function public.ops_comment_notify();

-- Who to email about a comment the signed-in person just wrote.
create or replace function public.ops_comment_email_recipients(cid uuid)
returns table (email text, full_name text)
language sql stable security definer set search_path = public as $$
  select p.email, p.full_name
  from notifications n
  join profiles p on p.id = n.user_id
  join ops_comments c on c.id = n.ops_comment_id
  where n.ops_comment_id = cid and c.author_id = auth.uid()
    and public.notify_wants(n.user_id, n.type, 'email');
$$;
revoke all on function public.ops_comment_email_recipients(uuid) from public, anon;
grant execute on function public.ops_comment_email_recipients(uuid) to authenticated;

-- Browser push names the tracker task too (only if 0009's push tables exist).
do $outer$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'notifications' and column_name = 'pushed_at') then
    execute $f$
      create or replace function public.claim_push_jobs()
      returns table (
        notification_id uuid, user_id uuid, type text, task_id uuid, asset_id uuid, message text,
        recipient_kind text, task_title text, actor_name text, endpoint text, p256dh text, auth text
      )
      language sql volatile security definer set search_path = public as $body$
        with claimed as (
          update notifications n set pushed_at = now()
          where n.actor_id = auth.uid() and n.pushed_at is null and n.created_at > now() - interval '5 minutes'
          returning n.*
        )
        select c.id, c.user_id, c.type, c.task_id, c.asset_id, c.message,
               r.kind, coalesce(t.title, o.title), coalesce(nullif(a.full_name, ''), split_part(a.email, '@', 1)),
               s.endpoint, s.p256dh, s.auth
        from claimed c
        join profiles r on r.id = c.user_id
        join push_subscriptions s on s.user_id = c.user_id
        left join tasks t on t.id = c.task_id
        left join ops_tasks o on o.id = c.ops_task_id
        left join profiles a on a.id = c.actor_id
        where public.notify_wants(c.user_id, c.type, 'push');
      $body$;
    $f$;
  end if;
end $outer$;

-- Renaming a category in Task fields renames it on tracker tasks too.
create or replace function public.ops_category_renamed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'category' and new.label is distinct from old.label then
    update ops_tasks set category = new.label where category = old.label;
  end if;
  return null;
end $$;
drop trigger if exists task_options_ops_category on public.task_options;
create trigger task_options_ops_category after update of label on public.task_options
  for each row execute function public.ops_category_renamed();

-- ---------------------------------------------------------------------------
-- Move existing internal tasks across (same id, so links keep working)
-- ---------------------------------------------------------------------------

do $$ begin perform set_config('hattrick.system', '1', true); end $$;

insert into public.ops_tasks (id, title, notes, status, priority, category, owner_id, helper_ids, reviewer_ids, due_date,
                              links, created_by, created_at, updated_at, completed_at)
select
  t.id, t.title, t.description,
  case t.status when 'in_progress' then 'in_progress' when 'internal_review' then 'waiting' when 'done' then 'done' else 'todo' end,
  t.priority, t.category,
  t.assignee_ids[1],
  coalesce(t.assignee_ids[2:], '{}'),
  coalesce(t.reviewer_ids, '{}'),
  t.deadline,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id,
      'name', f.name,
      'url', case when f.kind = 'link' then f.url else '/api/files/' || f.id end
    ) order by f.created_at)
    from public.task_files f where f.task_id = t.id
  ), '[]') || case when t.live_url is not null
    then jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'name', 'Link', 'url', t.live_url))
    else '[]'::jsonb end,
  t.created_by, t.created_at, t.updated_at,
  case when t.status = 'done' then t.updated_at end
from public.tasks t
where t.internal
on conflict (id) do nothing;

insert into public.ops_comments (id, task_id, author_id, body, edited_at, created_at)
select c.id, c.task_id, c.author_id, c.body, c.edited_at, c.created_at
from public.comments c
join public.tasks t on t.id = c.task_id
join public.ops_tasks o on o.id = t.id
where t.internal and c.asset_version_id is null and btrim(c.body) <> ''
on conflict (id) do nothing;

do $$ begin perform set_config('hattrick.system', '', true); end $$;

-- ---------------------------------------------------------------------------
-- Regular tasks are client work only from now on
-- ---------------------------------------------------------------------------

-- The old internal rows stay in the database (their files still open from the tracker)
-- but no longer show up in task lists, the calendar or search.
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select using (
  not internal
  and public.has_task_access(client_id, internal)
  and (public.is_team() or client_visible)
);

create or replace function public.tasks_no_new_internal() returns trigger
language plpgsql as $$
begin
  if new.internal and (tg_op = 'INSERT' or not old.internal) then
    raise exception 'Internal tasks now live in Internal & ops';
  end if;
  return new;
end $$;
drop trigger if exists tasks_no_new_internal on public.tasks;
create trigger tasks_no_new_internal before insert or update of internal on public.tasks
  for each row execute function public.tasks_no_new_internal();

-- Done. This shows how many tasks the tracker now holds (moved-over internal tasks included).
select count(*) as tracker_tasks from public.ops_tasks;
