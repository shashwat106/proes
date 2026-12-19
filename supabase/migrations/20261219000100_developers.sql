-- Marks the people who build the app. It is a label only: access still comes from the level (role).
-- The People list shows them last, tagged "Developer". Nobody can set it from the app; on the server:
--   update public.profiles set developer = true where email = '...';
alter table public.profiles add column if not exists developer boolean not null default false;
