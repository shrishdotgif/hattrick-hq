-- Storage cleanup: lets an admin find files left in storage by tasks that were deleted
-- (Team & clients > Storage).
--   * leftover_task_files(keys) : given storage keys, returns only the ones that are safe to delete
-- It runs with full access on purpose. Some rows are hidden from everyone in the app (old internal
-- tasks moved to Internal & ops still hold files), and a check that couldn't see them would
-- mistake their files for leftovers.
-- Changes no data. Run after 0017. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

create or replace function public.leftover_task_files(keys text[]) returns setof text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can clean up storage' using errcode = '42501';
  end if;
  return query
    select k from unnest(keys) as k
    where k ~ '^tasks/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.'
      -- The task is really gone...
      and split_part(k, '/', 2) not in (select id::text from tasks)
      and split_part(k, '/', 2) not in (select id::text from ops_tasks)
      -- ...and nothing else uses the file.
      and k not in (select storage_key from client_files where storage_key is not null)
      and k not in (select storage_key from task_files where storage_key is not null)
      and k not in (select storage_key from asset_versions)
      and k not in (select thumb_key from asset_versions where thumb_key is not null);
end $$;
revoke all on function public.leftover_task_files(text[]) from public, anon;
grant execute on function public.leftover_task_files(text[]) to authenticated;

-- Lets the app find the function straight away.
notify pgrst, 'reload schema';
