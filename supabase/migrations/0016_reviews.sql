-- Review tray and two-level approval.
--   * roles.review_tasks         : new permission "Review and sign off deliverables". It replaces
--                                  "Approve files internally" (approve_files now follows it).
--   * tasks status               : new 'internally_approved' between Internal review and With client.
--                                  'approved' stays in the database and is shown as "Client approved".
--   * ops_tasks status           : new 'review' (In review) for Internal & ops work.
--   * review_round / sent_at / sent_by on both task tables: each trip into review is a new round.
--   * task_reviews               : each reviewer's decision per round.
--   * review_decide()            : Approve / Request changes. When every reviewer has approved, the
--                                  task moves on to Internally approved (ops: Done) by itself.
--   * Reviewers must have the permission. Taking it away from a role (or moving someone to a role
--     without it) takes them off open tasks as a reviewer.
-- Run after 0012. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- The permission (first run: every role that could approve files can review)
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'roles' and column_name = 'review_tasks') then
    alter table public.roles add column review_tasks boolean not null default false;
    update public.roles set review_tasks = true where builtin in ('admin', 'manager', 'member') or approve_files;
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
      -- File approval is part of reviewing now.
      when 'approve_files'       then r.review_tasks
      when 'review_tasks'        then r.review_tasks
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

-- The Admin role always keeps every permission. approve_files is kept in step with review_tasks.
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
      new.view_logins := true; new.review_tasks := true;
    end if;
  elsif auth.uid() is not null then
    new.builtin := null;
  end if;
  new.approve_files := new.review_tasks;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Statuses
-- ---------------------------------------------------------------------------

-- Client tasks: statuses live in task_statuses (0013_editable_statuses). Add Internally approved
-- right after Internal review, and call Approved "Client approved" unless it was renamed already.
do $$
declare after_sort int;
begin
  if not exists (select 1 from public.task_statuses where value = 'internally_approved') then
    select sort into after_sort from public.task_statuses where value = 'internal_review';
    after_sort := coalesce(after_sort, 3);
    update public.task_statuses set sort = sort + 1 where sort > after_sort;
    -- The list guard marks new rows as custom; this one is built in.
    alter table public.task_statuses disable trigger task_statuses_guard;
    insert into public.task_statuses (value, label, color, sort, builtin, hidden)
      values ('internally_approved', 'Internally approved', 'indigo', after_sort + 1, true, false);
    alter table public.task_statuses enable trigger task_statuses_guard;
  end if;
  update public.task_statuses set label = 'Client approved' where value = 'approved' and label = 'Approved';
end $$;

alter table public.ops_tasks drop constraint if exists ops_tasks_status_check;
alter table public.ops_tasks add constraint ops_tasks_status_check check (status in
  ('todo', 'in_progress', 'review', 'waiting', 'done'));

-- Same rules as before, plus: Internally approved set by hand is an approval too
-- (reviewers get there through review_decide, which runs as the system).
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
    if new.status in ('internally_approved', 'approved', 'scheduled', 'published') and not public.has_perm('approve_status') then
      raise exception 'Your role can''t mark tasks as approved, scheduled or published';
    end if;
    if new.client_visible and not public.has_perm('send_to_client') then
      raise exception 'Your role can''t send tasks to the client';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status and new.status in ('internally_approved', 'approved', 'scheduled', 'published')
     and not public.has_perm('approve_status') then
    raise exception 'Your role can''t mark tasks as approved, scheduled or published';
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
-- Review rounds
-- ---------------------------------------------------------------------------

alter table public.tasks add column if not exists review_round int not null default 0;
alter table public.tasks add column if not exists review_sent_at timestamptz;
alter table public.tasks add column if not exists review_sent_by uuid references public.profiles (id) on delete set null;
alter table public.ops_tasks add column if not exists review_round int not null default 0;
alter table public.ops_tasks add column if not exists review_sent_at timestamptz;
alter table public.ops_tasks add column if not exists review_sent_by uuid references public.profiles (id) on delete set null;

create index if not exists tasks_in_review_idx on public.tasks (review_sent_at) where status = 'internal_review';
create index if not exists ops_tasks_in_review_idx on public.ops_tasks (review_sent_at) where status = 'review';

-- Tasks already waiting for review when this runs are in round 1.
do $$ begin perform set_config('hattrick.system', '1', true); end $$;
update public.tasks set review_round = 1, review_sent_at = coalesce(review_sent_at, updated_at)
where status = 'internal_review' and review_round = 0;
do $$ begin perform set_config('hattrick.system', '', true); end $$;

-- Entering review starts a new round. Nobody sets these by hand.
create or replace function public.review_round_stamp() returns trigger
language plpgsql set search_path = public as $$
declare review_status text := case tg_table_name when 'ops_tasks' then 'review' else 'internal_review' end;
begin
  if tg_op = 'UPDATE' then
    new.review_round := old.review_round;
    new.review_sent_at := old.review_sent_at;
    new.review_sent_by := old.review_sent_by;
  else
    new.review_round := 0; new.review_sent_at := null; new.review_sent_by := null;
  end if;
  if new.status = review_status and (tg_op = 'INSERT' or old.status is distinct from review_status) then
    new.review_round := new.review_round + 1;
    new.review_sent_at := now();
    new.review_sent_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists tasks_b_review_round on public.tasks;
create trigger tasks_b_review_round before insert or update on public.tasks
  for each row execute function public.review_round_stamp();
drop trigger if exists ops_tasks_b_review_round on public.ops_tasks;
create trigger ops_tasks_b_review_round before insert or update on public.ops_tasks
  for each row execute function public.review_round_stamp();

-- ---------------------------------------------------------------------------
-- Decisions
-- ---------------------------------------------------------------------------

create table if not exists public.task_reviews (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid references public.tasks (id) on delete cascade,
  ops_task_id uuid references public.ops_tasks (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  round       int not null,
  decision    text not null check (decision in ('approved', 'changes_requested')),
  note        text,
  decided_at  timestamptz not null default now(),
  check ((task_id is null) <> (ops_task_id is null))
);
create unique index if not exists task_reviews_task_uq on public.task_reviews (task_id, reviewer_id, round) where task_id is not null;
create unique index if not exists task_reviews_ops_uq on public.task_reviews (ops_task_id, reviewer_id, round) where ops_task_id is not null;
create index if not exists task_reviews_reviewer_idx on public.task_reviews (reviewer_id, decided_at desc);

alter table public.task_reviews enable row level security;
grant select on public.task_reviews to authenticated, service_role;
revoke all on public.task_reviews from anon;
-- Read along with the task; written only through review_decide().
drop policy if exists task_reviews_select on public.task_reviews;
create policy task_reviews_select on public.task_reviews for select using (
  public.is_team() and (
    (task_id is not null and public.can_see_task(task_id))
    or (ops_task_id is not null and public.can_use_ops())
  )
);

-- Has everyone on the task approved this round? Moves it on if so. Returns the new status (or null).
create or replace function public.review_settle(kind text, tid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  st text; revs uuid[]; rnd int; approvals int; next_status text;
  prev text := coalesce(current_setting('hattrick.system', true), '');
begin
  if kind = 'task' then
    select status, reviewer_ids, review_round into st, revs, rnd from tasks where id = tid;
    if st is distinct from 'internal_review' then return null; end if;
    next_status := 'internally_approved';
    select count(distinct reviewer_id) into approvals from task_reviews
    where task_id = tid and round = rnd and decision = 'approved' and reviewer_id = any(revs);
  else
    select status, reviewer_ids, review_round into st, revs, rnd from ops_tasks where id = tid;
    if st is distinct from 'review' then return null; end if;
    next_status := 'done';
    select count(distinct reviewer_id) into approvals from task_reviews
    where ops_task_id = tid and round = rnd and decision = 'approved' and reviewer_id = any(revs);
  end if;
  if coalesce(cardinality(revs), 0) = 0 or approvals < cardinality(revs) then return null; end if;
  perform set_config('hattrick.system', '1', true);
  if kind = 'task' then
    update tasks set status = next_status where id = tid;
  else
    update ops_tasks set status = next_status where id = tid;
  end if;
  perform set_config('hattrick.system', prev, true);
  return next_status;
end $$;
revoke all on function public.review_settle(text, uuid) from public, anon, authenticated;

-- A reviewer approves or requests changes. kind: 'task' (client work) or 'ops' (Internal & ops).
create or replace function public.review_decide(kind text, tid uuid, decision text, note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  st text; revs uuid[]; rnd int; title text; people uuid[]; next_status text; uid uuid;
begin
  if decision not in ('approved', 'changes_requested') then raise exception 'Invalid decision'; end if;
  if me is null or not public.is_team() or not public.has_perm('review_tasks') then
    raise exception 'Your role can''t review tasks';
  end if;
  if kind = 'task' then
    if not public.can_see_task(tid) then raise exception 'Task not found'; end if;
    select t.status, t.reviewer_ids, t.review_round, t.title, t.assignee_ids
      into st, revs, rnd, title, people from tasks t where t.id = tid;
    if st is distinct from 'internal_review' then raise exception 'This task isn''t waiting for review'; end if;
  elsif kind = 'ops' then
    if not public.can_use_ops() then raise exception 'Task not found'; end if;
    select o.status, o.reviewer_ids, o.review_round, o.title, array_remove(array_prepend(o.owner_id, o.helper_ids), null)
      into st, revs, rnd, title, people from ops_tasks o where o.id = tid;
    if st is null then raise exception 'Task not found'; end if;
    if st <> 'review' then raise exception 'This task isn''t waiting for review'; end if;
  else
    raise exception 'Invalid task kind';
  end if;
  if not (me = any(revs)) then raise exception 'You''re not a reviewer on this task'; end if;
  rnd := greatest(rnd, 1);

  if kind = 'task' then
    insert into task_reviews (task_id, reviewer_id, round, decision, note)
    values (tid, me, rnd, decision, nullif(btrim(coalesce(note, '')), ''))
    on conflict (task_id, reviewer_id, round) where task_id is not null
    do update set decision = excluded.decision, note = excluded.note, decided_at = now();
  else
    insert into task_reviews (ops_task_id, reviewer_id, round, decision, note)
    values (tid, me, rnd, decision, nullif(btrim(coalesce(note, '')), ''))
    on conflict (ops_task_id, reviewer_id, round) where ops_task_id is not null
    do update set decision = excluded.decision, note = excluded.note, decided_at = now();
  end if;

  if decision = 'changes_requested' then
    next_status := case kind when 'task' then 'changes_requested' else 'in_progress' end;
    perform set_config('hattrick.system', '1', true);
    if kind = 'task' then update tasks set status = next_status where id = tid;
    else update ops_tasks set status = next_status where id = tid; end if;
    perform set_config('hattrick.system', '', true);
  else
    next_status := public.review_settle(kind, tid);
  end if;

  -- The people doing the work hear about a send-back, and about the final approval.
  if next_status is not null then
    foreach uid in array coalesce(people, '{}') loop
      if uid is distinct from me then
        if kind = 'task' then
          insert into notifications (user_id, actor_id, type, task_id, message)
          values (uid, me, 'review_decision', tid,
                  case next_status when 'internally_approved' then 'Internally approved: ' else 'Changes requested: ' end || title);
        else
          insert into notifications (user_id, actor_id, type, ops_task_id, message)
          values (uid, me, 'review_decision', tid,
                  case next_status when 'done' then 'Approved: ' else 'Changes requested: ' end || title);
        end if;
      end if;
    end loop;
  end if;
  return coalesce(next_status, st);
end $$;
revoke all on function public.review_decide(text, uuid, text, text) from public, anon;
grant execute on function public.review_decide(text, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Telling reviewers a task is ready
-- ---------------------------------------------------------------------------

create or replace function public.review_ready_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid;
  is_ops boolean := tg_table_name = 'ops_tasks';
  review_status text := case when tg_table_name = 'ops_tasks' then 'review' else 'internal_review' end;
begin
  -- A task created straight into review already told its reviewers ("asked you to review").
  if tg_op = 'INSERT' or new.status <> review_status or old.status = review_status then return null; end if;
  foreach uid in array coalesce(new.reviewer_ids, '{}') loop
    if uid is distinct from auth.uid() then
      if is_ops then
        if public.user_can_use_ops(uid) then
          insert into notifications (user_id, actor_id, type, ops_task_id, message)
          values (uid, auth.uid(), 'review_ready', new.id, new.title);
        end if;
      else
        insert into notifications (user_id, actor_id, type, task_id, message)
        values (uid, auth.uid(), 'review_ready', new.id, new.title);
      end if;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists tasks_review_ready_notify on public.tasks;
create trigger tasks_review_ready_notify after update of status on public.tasks
  for each row execute function public.review_ready_notify();
drop trigger if exists ops_tasks_review_ready_notify on public.ops_tasks;
create trigger ops_tasks_review_ready_notify after update of status on public.ops_tasks
  for each row execute function public.review_ready_notify();

-- A reviewer taken off mid-round: if everyone left has approved, the task moves on.
create or replace function public.review_reviewers_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reviewer_ids is distinct from old.reviewer_ids then
    perform public.review_settle(case tg_table_name when 'ops_tasks' then 'ops' else 'task' end, new.id);
  end if;
  return null;
end $$;
drop trigger if exists tasks_review_reviewers_changed on public.tasks;
create trigger tasks_review_reviewers_changed after update of reviewer_ids on public.tasks
  for each row execute function public.review_reviewers_changed();
drop trigger if exists ops_tasks_review_reviewers_changed on public.ops_tasks;
create trigger ops_tasks_review_reviewers_changed after update of reviewer_ids on public.ops_tasks
  for each row execute function public.review_reviewers_changed();

-- ---------------------------------------------------------------------------
-- Only people whose role can review are reviewers
-- ---------------------------------------------------------------------------

create or replace function public.guard_reviewers() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid; who text;
begin
  if auth.uid() is null or public.in_system_update() then return new; end if;
  for uid in
    select u from unnest(coalesce(new.reviewer_ids, '{}')) u
    where tg_op = 'INSERT' or not coalesce(u = any(old.reviewer_ids), false)
  loop
    if not public.user_has_perm(uid, 'review_tasks') then
      select coalesce(nullif(full_name, ''), split_part(email, '@', 1)) into who from profiles where id = uid;
      raise exception '%''s role can''t review tasks', coalesce(who, 'That person');
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists tasks_guard_reviewers on public.tasks;
create trigger tasks_guard_reviewers before insert or update of reviewer_ids on public.tasks
  for each row execute function public.guard_reviewers();
drop trigger if exists ops_tasks_guard_reviewers on public.ops_tasks;
create trigger ops_tasks_guard_reviewers before insert or update of reviewer_ids on public.ops_tasks
  for each row execute function public.guard_reviewers();

-- Take these people off open tasks as reviewers (their past decisions stay).
create or replace function public.drop_reviewers(uids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(cardinality(uids), 0) = 0 then return; end if;
  perform set_config('hattrick.system', '1', true);
  update tasks set reviewer_ids = array(select u from unnest(reviewer_ids) u where not (u = any(uids)))
  where reviewer_ids && uids and status not in ('approved', 'scheduled', 'published', 'done');
  update ops_tasks set reviewer_ids = array(select u from unnest(reviewer_ids) u where not (u = any(uids)))
  where reviewer_ids && uids and status <> 'done';
  perform set_config('hattrick.system', '', true);
end $$;
revoke all on function public.drop_reviewers(uuid[]) from public, anon, authenticated;

create or replace function public.role_review_turned_off() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.review_tasks and not new.review_tasks then
    perform public.drop_reviewers(array(select p.id from profiles p where p.kind = 'team' and public.role_of(p.id) = new.id));
  end if;
  return null;
end $$;
drop trigger if exists roles_review_turned_off on public.roles;
create trigger roles_review_turned_off after update of review_tasks on public.roles
  for each row execute function public.role_review_turned_off();

create or replace function public.person_role_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role_id is distinct from old.role_id and not public.user_has_perm(new.id, 'review_tasks') then
    perform public.drop_reviewers(array[new.id]);
  end if;
  return null;
end $$;
drop trigger if exists profiles_role_changed_reviews on public.profiles;
create trigger profiles_role_changed_reviews after update of role_id on public.profiles
  for each row execute function public.person_role_changed();

-- For the Roles tab: open tasks this role's people review, before turning reviewing off.
create or replace function public.role_review_load(rid uuid)
returns table (title text, others int)
language sql stable security definer set search_path = public as $$
  with people as (
    select p.id from profiles p where p.kind = 'team' and public.role_of(p.id) = rid
  ), open_tasks as (
    select t.title, t.reviewer_ids from tasks t
    where not t.internal and t.status not in ('approved', 'scheduled', 'published', 'done')
      and t.reviewer_ids && array(select id from people)
    union all
    select o.title, o.reviewer_ids from ops_tasks o
    where o.status <> 'done' and o.reviewer_ids && array(select id from people)
  )
  select ot.title,
         (select count(*)::int from unnest(ot.reviewer_ids) u where not (u in (select id from people)))
  from open_tasks ot
  where public.has_perm('manage_roles')
  order by 1
  limit 200;
$$;
revoke all on function public.role_review_load(uuid) from public, anon;
grant execute on function public.role_review_load(uuid) to authenticated;

-- Done. How many roles can review now.
select name, review_tasks from public.roles order by name;
