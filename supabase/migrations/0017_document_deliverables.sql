-- PDF deliverables.
--   * assets.kind            : new 'document' (a PDF) next to 'image' and 'video'.
--   * asset_versions          : page_count (pages in the PDF) and thumb_key (a picture of page 1,
--                               made in the browser while uploading, shown on the tile).
--   * comments.page           : which page of a document a comment is on (1 = first page).
--                               pos_x / pos_y / drawing are reused for pins and drawings on that page.
-- Run after 0016. Safe to run more than once. Paste into Supabase > SQL Editor > Run.

alter table public.assets drop constraint if exists assets_kind_check;
alter table public.assets add constraint assets_kind_check check (kind in ('image', 'video', 'document'));

alter table public.asset_versions add column if not exists page_count int;
alter table public.asset_versions add column if not exists thumb_key text;

alter table public.comments add column if not exists page int;
alter table public.comments drop constraint if exists comments_page_check;
alter table public.comments add constraint comments_page_check check (page is null or page >= 1);
