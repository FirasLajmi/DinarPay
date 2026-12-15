-- 008 · Choose how a product image is shown: fill the card, or as a logo (fit inside with space).
-- Run AFTER 001-007. Safe to run twice.
alter table public.products add column if not exists image_fit text not null default 'cover';
alter table public.products drop constraint if exists products_image_fit_check;
alter table public.products add constraint products_image_fit_check check (image_fit in ('cover','logo'));
