-- Im Supabase-Dashboard: SQL Editor -> New query -> einfügen -> Run
create table if not exists public.kv (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.kv enable row level security;
grant select, insert, update on public.kv to anon;

-- Die App darf nur genau diesen einen Eintrag lesen, anlegen und ändern (nicht löschen).
create policy "kv lesen" on public.kv for select to anon
  using (key = 'aufgabenbrett-data-v1');
create policy "kv anlegen" on public.kv for insert to anon
  with check (key = 'aufgabenbrett-data-v1');
create policy "kv aendern" on public.kv for update to anon
  using (key = 'aufgabenbrett-data-v1') with check (key = 'aufgabenbrett-data-v1');
