-- Notification settings, browser push and live pop-ups.
-- Nothing existing changes: everyone starts with every notification on (pop-up, push and email),
-- and push only starts once a person turns it on in a browser.
-- Run after 0007_client_fields.sql (it does not depend on 0008_client_details). Safe to run more than once. Paste into Supabase > SQL Editor > Run.

-- ---------------------------------------------------------------------------
-- Per-person settings
-- ---------------------------------------------------------------------------

-- { "<event>": { "popup": bool, "push": bool, "email": bool } }. A missing entry means on.
-- Events: mention, assigned (also "asked to review"), client_comment, client_decision.
alter table public.profiles add column if not exists notify_prefs jsonb not null default '{}';
-- Pop-ups and push stay quiet until this time. Emails follow their own switches.
alter table public.profiles add column if not exists muted_until timestamptz;

-- Does this person want this kind of notification on this channel ('popup' | 'push' | 'email')?
create or replace function public.notify_wants(uid uuid, ntype text, channel text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select coalesce((p.notify_prefs -> (case when ntype = 'review_requested' then 'assigned' else ntype end) ->> channel)::boolean, true)
       and (channel = 'email' or p.muted_until is null or p.muted_until < now())
    from profiles p where p.id = uid
  ), false);
$$;
revoke all on function public.notify_wants(uuid, text, text) from public, anon;
grant execute on function public.notify_wants(uuid, text, text) to authenticated;

-- Of these people, who wants an email about this kind of notification?
create or replace function public.filter_email_recipients(uids uuid[], ntype text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select u from unnest(uids) u where public.notify_wants(u, ntype, 'email');
$$;
revoke all on function public.filter_email_recipients(uuid[], text) from public, anon;
grant execute on function public.filter_email_recipients(uuid[], text) to authenticated;

-- Comment emails now respect each person's email switches.
create or replace function public.comment_email_recipients(cid uuid)
returns table (email text, full_name text, kind text, type text)
language sql stable security definer set search_path = public as $$
  select p.email, p.full_name, p.kind, n.type
  from notifications n
  join profiles p on p.id = n.user_id
  join comments c on c.id = n.comment_id
  where n.comment_id = cid and c.author_id = auth.uid()
    and public.notify_wants(n.user_id, n.type, 'email');
$$;
revoke all on function public.comment_email_recipients(uuid) from public, anon;
grant execute on function public.comment_email_recipients(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Browser push: one row per browser or phone a person turned push on in
-- ---------------------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
grant select, delete on public.push_subscriptions to authenticated, service_role;
drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions for select using (user_id = auth.uid());
drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete on public.push_subscriptions for delete using (user_id = auth.uid());

-- Save this browser for the signed-in person (a shared browser moves to whoever turned it on last).
create or replace function public.save_push_subscription(ep text, key_p256dh text, key_auth text, ua text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), ep, key_p256dh, key_auth, left(ua, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
end $$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- A browser the push service says is gone (unsubscribed, app removed).
create or replace function public.drop_push_subscription(ep text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = ep;
$$;
revoke all on function public.drop_push_subscription(text) from public, anon;
grant execute on function public.drop_push_subscription(text) to authenticated;

-- Each notification is pushed once, by the app, right after the action that caused it.
alter table public.notifications add column if not exists pushed_at timestamptz;

-- The push messages owed for what the signed-in person just did: their recent notifications
-- to others that weren't pushed yet, for each browser of each recipient who wants push.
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
         r.kind, t.title, coalesce(nullif(a.full_name, ''), split_part(a.email, '@', 1)),
         s.endpoint, s.p256dh, s.auth
  from claimed c
  join profiles r on r.id = c.user_id
  join push_subscriptions s on s.user_id = c.user_id
  left join tasks t on t.id = c.task_id
  left join profiles a on a.id = c.actor_id
  where public.notify_wants(c.user_id, c.type, 'push');
$$;
revoke all on function public.claim_push_jobs() from public, anon;
grant execute on function public.claim_push_jobs() to authenticated;

-- ---------------------------------------------------------------------------
-- Live pop-ups: stream new notifications to the person they're for
-- (row level security still limits each person to their own).
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
