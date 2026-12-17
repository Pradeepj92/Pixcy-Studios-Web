-- Run once in the Supabase SQL editor after deploying the updated Edge Functions.
-- Allows the showcase to record WhatsApp / Instagram / Reviews taps ("contact" events).
alter table public.showcase_events drop constraint if exists showcase_events_kind_check;
alter table public.showcase_events add constraint showcase_events_kind_check
  check (kind in ('visit','video','pdf','time','video_play','video_progress','contact'));
-- Speeds up the admin client list ("last opened") and activity pages.
create index if not exists showcase_events_client_time on public.showcase_events (client_id, created_at desc);
