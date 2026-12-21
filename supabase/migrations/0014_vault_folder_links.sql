-- Link whole vault folders onto a task (task page > Files & links > From vault).
--   * task_vault_folder_links : a client vault folder linked onto a task, and which
--                               section it shows in (Client files, Attachments or Links)
-- The link is live: the task shows whatever is in the folder (and its sub-folders) right
-- now, so files added to the folder later show up on the task too. Nothing is copied.
-- Deleting the folder in the vault removes it from every task.
-- Team only, like the rest of the vault: clients never see it (not even in the portal).
-- Additive and safe to run more than once. Paste into Supabase > SQL Editor > Run.

create table if not exists public.task_vault_folder_links (
  task_id    uuid not null references public.tasks (id) on delete cascade,
  folder_id  uuid not null references public.client_folders (id) on delete cascade,
  section    text not null default 'client' check (section in ('client', 'attachment', 'link')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (task_id, folder_id)
);
create index if not exists task_vault_folder_links_folder_idx on public.task_vault_folder_links (folder_id);

alter table public.task_vault_folder_links enable row level security;
grant select, insert, delete on public.task_vault_folder_links to authenticated, service_role;
revoke all on public.task_vault_folder_links from anon;

-- Same rules as linking single vault files: the team sees them on tasks they can see;
-- anyone who can edit the task links and unlinks, and only folders of that task's own client.
drop policy if exists task_vault_folder_links_select on public.task_vault_folder_links;
create policy task_vault_folder_links_select on public.task_vault_folder_links for select using (
  public.is_team() and public.can_see_task(task_id)
);
drop policy if exists task_vault_folder_links_insert on public.task_vault_folder_links;
create policy task_vault_folder_links_insert on public.task_vault_folder_links for insert with check (
  created_by = auth.uid() and public.is_team() and public.can_edit_task(task_id)
  and exists (
    select 1 from public.client_folders f join public.tasks t on t.client_id = f.client_id
    where f.id = folder_id and t.id = task_id
  )
);
drop policy if exists task_vault_folder_links_delete on public.task_vault_folder_links;
create policy task_vault_folder_links_delete on public.task_vault_folder_links for delete using (
  public.is_team() and public.can_edit_task(task_id)
);
