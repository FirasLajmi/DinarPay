-- ============================================================================
-- DINAR PAY — 003_storefront_media.sql  (run AFTER 002, once)
-- Public bucket for product images and hero artwork, uploaded by staff from the admin panel.
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('storefront-media', 'storefront-media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists media_read on storage.objects;
drop policy if exists media_staff_write on storage.objects;
drop policy if exists media_staff_update on storage.objects;
drop policy if exists media_staff_delete on storage.objects;

create policy media_read on storage.objects for select to anon, authenticated using (bucket_id = 'storefront-media');
create policy media_staff_write on storage.objects for insert to authenticated with check (bucket_id = 'storefront-media' and public.is_staff());
create policy media_staff_update on storage.objects for update to authenticated using (bucket_id = 'storefront-media' and public.is_staff());
create policy media_staff_delete on storage.objects for delete to authenticated using (bucket_id = 'storefront-media' and public.is_staff());
