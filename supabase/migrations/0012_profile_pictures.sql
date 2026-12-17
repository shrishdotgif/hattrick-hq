-- Profile pictures: everyone (team and client accounts) can upload their own picture in Settings.
--   * profiles.avatar_key : where the picture is stored (avatars/<profile id>/<random>.webp)
--   * profiles.avatar_url : set by the app to /api/avatar/<profile id>?v=<random>, so every
--                           place that already shows avatar_url shows the new picture
-- Who can change it is the existing RLS: yourself (profiles_update_self), or people whose
-- role can manage the team (profiles_admin_update). The guard below also makes sure nobody
-- can point their picture at someone else's file or at an outside web address.
-- Additive and safe to run more than once. Paste into Supabase > SQL Editor > Run.

alter table public.profiles add column if not exists avatar_key text;

create or replace function public.guard_profile_avatar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Sign-up (Google pictures) and system jobs are not limited.
  if auth.uid() is null or public.in_system_update() then return new; end if;

  if new.avatar_key is distinct from old.avatar_key and new.avatar_key is not null
     and new.avatar_key not like 'avatars/' || new.id::text || '/%' then
    raise exception 'That picture belongs to someone else';
  end if;

  if new.avatar_url is distinct from old.avatar_url and new.avatar_url is not null
     and new.avatar_url not like '/api/avatar/' || new.id::text || '?v=%' then
    raise exception 'Profile pictures have to be uploaded in Settings';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_avatar on public.profiles;
create trigger profiles_guard_avatar before update of avatar_key, avatar_url on public.profiles
  for each row execute function public.guard_profile_avatar();

select count(*) as profiles_with_uploaded_picture from public.profiles where avatar_key is not null;
