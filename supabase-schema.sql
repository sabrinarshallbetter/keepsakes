create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.journals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.journals
  add column if not exists blocks jsonb not null default '[]'::jsonb;

alter table public.journals
  add column if not exists settings jsonb not null default '{}'::jsonb;

update public.journals
set blocks = jsonb_build_array(
  jsonb_build_object(
    'id', gen_random_uuid()::text,
    'type', 'text',
    'text', body
  )
)
where blocks = '[]'::jsonb
  and nullif(body, '') is not null;

create index if not exists characters_user_created_idx
  on public.characters (user_id, created_at desc);
create index if not exists journals_user_created_idx
  on public.journals (user_id, created_at desc);

alter table public.characters enable row level security;
alter table public.journals enable row level security;

drop policy if exists "Users manage their own characters" on public.characters;
create policy "Users manage their own characters"
  on public.characters
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage their own journals" on public.journals;
create policy "Users manage their own journals"
  on public.journals
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.characters to authenticated;
grant select, insert, update, delete on public.journals to authenticated;
