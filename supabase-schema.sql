create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  description text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  settings jsonb not null default '{}'::jsonb,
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

alter table public.characters
  add column if not exists blocks jsonb not null default '[]'::jsonb;

alter table public.characters
  add column if not exists settings jsonb not null default '{}'::jsonb;

alter table public.characters
  add column if not exists deleted_at timestamptz;

alter table public.journals
  add column if not exists deleted_at timestamptz;

update public.characters
set blocks = jsonb_build_array(
  jsonb_build_object(
    'id', gen_random_uuid()::text,
    'type', 'text',
    'text', description
  )
)
where blocks = '[]'::jsonb
  and nullif(description, '') is not null;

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
create index if not exists characters_user_deleted_idx
  on public.characters (user_id, deleted_at desc);
create index if not exists journals_user_deleted_idx
  on public.journals (user_id, deleted_at desc);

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

create table if not exists public.document_assistant_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0
);

alter table public.document_assistant_usage enable row level security;

create or replace function public.consume_document_assistant_quota(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_count integer;
begin
  insert into public.document_assistant_usage as current_usage (user_id, window_started_at, request_count)
  values (p_user_id, now(), 1)
  on conflict (user_id) do update set
    window_started_at = case
      when current_usage.window_started_at <= now() - interval '1 minute' then now()
      else current_usage.window_started_at
    end,
    request_count = case
      when current_usage.window_started_at <= now() - interval '1 minute' then 1
      else current_usage.request_count + 1
    end
  returning request_count into current_count;

  return current_count <= 10;
end;
$$;

revoke all on function public.consume_document_assistant_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_document_assistant_quota(uuid) to service_role;
