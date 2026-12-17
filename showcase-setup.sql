-- Run once in the Supabase SQL editor. Does not change existing site tables.
create table if not exists public.showcase_presets (
  id uuid primary key default gen_random_uuid(), name text not null,
  content jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create sequence if not exists public.showcase_client_number;
create table if not exists public.showcase_clients (
  id uuid primary key default gen_random_uuid(),
  client_code text unique not null default ('PX-' || lpad(nextval('public.showcase_client_number')::text, 3, '0')),
  share_token uuid unique not null default gen_random_uuid(), client_name text not null,
  preset_name text not null, content jsonb not null default '{}'::jsonb,
  enabled boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.showcase_events (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.showcase_clients(id) on delete cascade,
  session_id uuid not null, kind text not null check (kind in ('visit','video','pdf','time','video_play','video_progress','contact')),
  item text not null default '', amount integer not null default 0 check (amount between 0 and 60),
  created_at timestamptz not null default now()
);
alter table public.showcase_presets enable row level security;
alter table public.showcase_clients enable row level security;
alter table public.showcase_events enable row level security;
drop policy if exists "showcase admin presets" on public.showcase_presets;
create policy "showcase admin presets" on public.showcase_presets for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "showcase admin clients" on public.showcase_clients;
create policy "showcase admin clients" on public.showcase_clients for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "showcase admin events" on public.showcase_events;
create policy "showcase admin events" on public.showcase_events for select to authenticated using ((select public.is_admin()));
grant select, insert, update, delete on public.showcase_presets, public.showcase_clients to authenticated;
grant select on public.showcase_events to authenticated;
grant usage, select on sequence public.showcase_client_number to authenticated;
insert into public.showcase_presets(name, content)
select n, jsonb_build_object('headline','The moments that stay.','videos','[]'::jsonb,'pdfs','[]'::jsonb)
from unnest(array['Brahmin','Christian','Hindu','Muslim','Birthday','Baby shower']) n
where not exists (select 1 from public.showcase_presets p where p.name = n);
