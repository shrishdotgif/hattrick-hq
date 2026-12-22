-- Hattrick HQ: creative stages (Concept, Copy, Design, Video edit…) on client tasks.
--
-- Run once in the Supabase SQL Editor, after 0017. Safe to run more than once.
--
--   * tasks.stage: the creative step a task is at, separate from its status. One per task.
--     Existing tasks start with no stage. Whoever can change a task's status can change its stage.
--   * Stages are a pick-list like Formats: a workspace list, which each client can switch off or add to.
--   * client_field_setup.stage_order: the order one client's stages are shown in.

alter table public.tasks add column if not exists stage text;
create index if not exists tasks_stage_idx on public.tasks (stage) where stage is not null;

-- The starting list, added the first time only, so stages you remove later stay removed.
do $$
declare first_run boolean;
begin
  select not exists (
    select 1 from pg_constraint
    where conname = 'task_options_kind_check' and conrelid = 'public.task_options'::regclass
      and pg_get_constraintdef(oid) like '%stage%'
  ) into first_run;

  alter table public.task_options drop constraint if exists task_options_kind_check;
  alter table public.task_options add constraint task_options_kind_check
    check (kind in ('platform', 'format', 'size', 'tag', 'category', 'campaign', 'stage'));

  if first_run then
    insert into public.task_options (kind, label, color, sort) values
      ('stage', 'Concept', 'amber', 1),
      ('stage', 'Copy', 'teal', 2),
      ('stage', 'Design', 'pink', 3),
      ('stage', 'Video edit', 'blue', 4)
    on conflict do nothing;
  end if;
end $$;

alter table public.client_field_setup add column if not exists stage_order uuid[] not null default '{}';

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
    elsif new.kind = 'stage' then
      update tasks set stage = new.label
        where stage = old.label and (new.client_id is null or client_id = new.client_id);
    elsif new.kind = 'category' then
      update tasks set category = new.label where category = old.label;
    elsif new.kind = 'campaign' then
      update tasks set campaign = new.label where campaign = old.label and client_id = new.client_id;
    end if;
    perform set_config('hattrick.system', '', true);
  end if;
  return null;
end $$;

-- Copying a client's setup brings its stage order too (its own stages get new ids on the other client).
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

  update client_field_setup t set stage_order = array(
    select coalesce(mine.id, o.id)
    from client_field_setup s
    cross join lateral unnest(s.stage_order) with ordinality u(id, n)
    join task_options o on o.id = u.id and o.kind = 'stage'
    left join task_options mine
      on o.client_id is not null and mine.client_id = to_client and mine.kind = 'stage' and lower(mine.label) = lower(o.label)
    where s.client_id = from_client
    order by u.n
  ) where t.client_id = to_client;

  insert into task_fields (name, type, options, sort, archived, client_id)
  select f.name, f.type, f.options, f.sort, f.archived, to_client from task_fields f
  where f.client_id = from_client
    and not exists (select 1 from task_fields g where g.client_id = to_client and lower(g.name) = lower(f.name));
end $$;
revoke all on function public.copy_client_field_setup(uuid, uuid) from public, anon;
grant execute on function public.copy_client_field_setup(uuid, uuid) to authenticated;

-- Done. Shows the stages you can now edit in Team & clients > Task fields.
select label, color, sort from public.task_options where kind = 'stage' and client_id is null order by sort;
