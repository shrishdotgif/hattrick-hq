-- Clients can edit a post's caption from their portal, until the post is scheduled.
-- The edit is saved in the caption history (who and when) and every assignee is told.
-- Delivery and shoot dates are no longer used by the app; their columns and values are kept.
-- Run after 0009. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

create or replace function public.client_update_caption(tid uuid, body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  t tasks%rowtype;
  uid uuid;
  txt text := nullif(btrim(coalesce(body, '')), '');
begin
  if auth.uid() is null or public.is_team() or not public.can_see_task(tid) then
    raise exception 'Not allowed';
  end if;
  select * into t from tasks where id = tid;
  if t.id is null or t.internal or not t.client_visible then
    raise exception 'Not allowed';
  end if;
  if t.status in ('scheduled', 'published') then
    raise exception 'This post is already scheduled, so its caption can''t be changed here. Leave a comment instead.';
  end if;
  if char_length(coalesce(txt, '')) > 5000 then
    raise exception 'A caption can be up to 5,000 characters';
  end if;
  if txt is not distinct from t.caption then return; end if;

  perform set_config('hattrick.system', '1', true);
  update tasks set caption = txt where id = tid;
  perform set_config('hattrick.system', '', true);

  foreach uid in array coalesce(t.assignee_ids, '{}') loop
    if uid is distinct from auth.uid() then
      insert into notifications (user_id, actor_id, type, task_id, message)
      values (uid, auth.uid(), 'client_comment', tid, 'Edited the caption: ' || t.title);
    end if;
  end loop;
end $$;

revoke all on function public.client_update_caption(uuid, text) from public, anon;
grant execute on function public.client_update_caption(uuid, text) to authenticated;

-- Hide the retired built-in switches from saved client setups (purely cosmetic; nothing else reads them).
update public.client_field_setup
  set hidden_builtins = array_remove(array_remove(hidden_builtins, 'delivery_date'), 'shoot_date')
  where hidden_builtins && array['delivery_date', 'shoot_date'];
