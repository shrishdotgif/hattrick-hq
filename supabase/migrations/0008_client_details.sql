-- Editable client details: logo and contact info.
-- Safe to run more than once. Paste into Supabase > SQL Editor > Run.

alter table public.clients add column if not exists logo_key      text;
alter table public.clients add column if not exists contact_name  text;
alter table public.clients add column if not exists contact_email text;
alter table public.clients add column if not exists website       text;
