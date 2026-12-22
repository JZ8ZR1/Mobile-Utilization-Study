-- Run this once in your Supabase project's SQL Editor
-- (https://supabase.com/dashboard -> SQL Editor -> New query)

create table if not exists public.studies (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_reasons (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reasons jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.studies enable row level security;
alter table public.user_reasons enable row level security;

create policy "Users can view their own studies"
  on public.studies for select
  using (auth.uid() = user_id);

create policy "Users can insert their own studies"
  on public.studies for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own studies"
  on public.studies for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own studies"
  on public.studies for delete
  using (auth.uid() = user_id);

create policy "Users can view their own reasons"
  on public.user_reasons for select
  using (auth.uid() = user_id);

create policy "Users can upsert their own reasons"
  on public.user_reasons for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own reasons"
  on public.user_reasons for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Newer Supabase projects don't grant table access automatically.
-- Row Level Security above still limits each user to their own rows.
grant select, insert, update, delete on public.studies to authenticated;
grant select, insert, update on public.user_reasons to authenticated;
