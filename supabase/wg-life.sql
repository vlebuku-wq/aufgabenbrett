-- WG-Life + Watcher: Datenbank
-- Die Tabellen liegen in eigenen Schemas, die über die API nicht erreichbar sind.
-- Apps greifen nur über die Funktionen wgl_* und watcher_* zu. Jede Funktion prüft
-- die Anmeldung selbst. Die alte Tabelle public.kv (Aufgabenbrett) wird nicht verändert.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists core;     -- Personen, gemeinsam für alle Apps
create schema if not exists wgl;      -- WG-Life
create schema if not exists watcher;  -- Watcher
revoke all on schema core, wgl, watcher from public, anon, authenticated;

-- ---------------------------------------------------------------- Tabellen
create table core.persons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 40),
  email text check (length(email) <= 200),
  email_verified_at timestamptz,
  locked boolean not null default false,
  pin_hash text,
  pin_fails int not null default 0,
  pin_locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index persons_email_unique on core.persons (lower(email)) where email is not null;

create table wgl.groups (
  id uuid primary key default gen_random_uuid(),
  number int not null unique check (number between 100 and 999),
  name text not null check (length(name) between 1 and 60),
  invite_code text not null unique,
  scale text not null default 'ten' check (scale in ('ten', 'grade')),
  created_at timestamptz not null default now()
);

create table wgl.members (
  id text primary key,
  group_id uuid not null references wgl.groups(id),
  person_id uuid not null references core.persons(id),
  person_no int not null check (person_no between 1 and 999),
  no_chosen boolean not null default false,
  role text not null default 'user' check (role in ('admin', 'user', 'visitor')),
  color text not null default '#5B7C8D',
  photo text,
  photo_rev int not null default 0,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (group_id, person_no),
  unique (group_id, person_id)
);

create table wgl.docs (
  group_id uuid primary key references wgl.groups(id),
  data jsonb not null default '{}',
  rev int not null default 1,
  updated_at timestamptz not null default now()
);

create table watcher.admins (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  password_hash text not null,
  pin_hash text not null,
  fails int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index admins_name_unique on watcher.admins (lower(name));

create table watcher.sessions (
  token_hash text primary key,
  admin_id uuid not null references watcher.admins(id) on delete cascade,
  expires_at timestamptz not null
);

create table core.sessions (
  token_hash text primary key,
  member_id text not null references wgl.members(id) on delete cascade,
  via_admin uuid references watcher.admins(id) on delete cascade,
  expires_at timestamptz not null
);
create index sessions_member on core.sessions (member_id);

create table watcher.login_codes (
  code_hash text primary key,
  member_id text not null references wgl.members(id) on delete cascade,
  admin_id uuid not null references watcher.admins(id) on delete cascade,
  expires_at timestamptz not null
);

-- Einmal-Code für die Einrichtung des Watchers. Nur im Supabase-Dashboard lesbar.
create table watcher.setup (code text primary key);
insert into watcher.setup values (upper(encode(extensions.gen_random_bytes(8), 'hex')));

create table watcher.log (
  id bigint generated always as identity primary key,
  ts timestamptz not null default now(),
  admin_name text not null,
  action text not null,
  group_id uuid,
  member_id text,
  subject text not null default '',
  old_value text,
  new_value text
);
create index log_member on watcher.log (member_id, id desc);

alter table core.persons enable row level security;
alter table core.sessions enable row level security;
alter table wgl.groups enable row level security;
alter table wgl.members enable row level security;
alter table wgl.docs enable row level security;
alter table watcher.admins enable row level security;
alter table watcher.sessions enable row level security;
alter table watcher.login_codes enable row level security;
alter table watcher.setup enable row level security;
alter table watcher.log enable row level security;

-- ---------------------------------------------------------------- Helfer
create function core.err(msg text) returns jsonb language sql immutable
set search_path = '' as $$ select jsonb_build_object('error', msg) $$;

create function core.sha(t text) returns text language sql immutable
set search_path = '' as $$ select encode(extensions.digest(coalesce(t, ''), 'sha256'), 'hex') $$;

create function core.new_token() returns text language sql volatile
set search_path = '' as $$ select encode(extensions.gen_random_bytes(32), 'hex') $$;

create function core.hash_pw(t text) returns text language sql volatile
set search_path = '' as $$ select extensions.crypt(t, extensions.gen_salt('bf', 10)) $$;

create function core.clean_email(t text) returns text language sql immutable
set search_path = '' as $$ select nullif(lower(btrim(coalesce(t, ''))), '') $$;

create function core.email_ok(t text) returns boolean language sql immutable
set search_path = '' as $$ select t is null or (length(t) <= 200 and t ~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$') $$;

create function wgl.fmt_no(g int, p int) returns text language sql immutable
set search_path = '' as $$ select g::text || '-' || lpad(p::text, 3, '0') $$;

create function wgl.free_person_no(gid uuid) returns int language sql stable
set search_path = '' as $$
  select n from generate_series(1, 999) n
  where not exists (select 1 from wgl.members m where m.group_id = gid and m.person_no = n)
  order by n limit 1 $$;

create function wgl.free_group_no() returns int language sql stable
set search_path = '' as $$
  select n from generate_series(101, 999) n
  where not exists (select 1 from wgl.groups g where g.number = n)
  order by n limit 1 $$;

-- Prüft eine PIN und zählt Fehlversuche: 5 falsche = 15 Minuten Pause.
create function core.check_pin(pid uuid, pin text) returns text language plpgsql
set search_path = '' as $$
declare p core.persons;
begin
  select * into p from core.persons where id = pid for update;
  if p.id is null or p.pin_hash is null then return 'Kundennummer oder PIN stimmt nicht.'; end if;
  if p.pin_locked_until > now() then return 'Zu viele Versuche. Bitte warte 15 Minuten.'; end if;
  if extensions.crypt(coalesce(pin, ''), p.pin_hash) = p.pin_hash then
    update core.persons set pin_fails = 0, pin_locked_until = null where id = pid;
    return null;
  end if;
  update core.persons set
    pin_fails = case when pin_fails >= 4 then 0 else pin_fails + 1 end,
    pin_locked_until = case when pin_fails >= 4 then now() + interval '15 minutes' end
  where id = pid;
  return 'Kundennummer oder PIN stimmt nicht.';
end $$;

create function core.open_session(mid text, admin uuid default null) returns text language plpgsql
set search_path = '' as $$
declare t text := core.new_token();
begin
  delete from core.sessions where expires_at < now();
  insert into core.sessions values (core.sha(t), mid, admin,
    now() + case when admin is null then interval '180 days' else interval '30 minutes' end);
  return t;
end $$;

create function core.session(token text) returns core.sessions language sql stable
set search_path = '' as $$
  select s from core.sessions s
  join wgl.members m on m.id = s.member_id and m.removed_at is null
  join core.persons p on p.id = m.person_id
  where s.token_hash = core.sha(token) and s.expires_at > now()
    and (not p.locked or s.via_admin is not null) $$;

create function wgl.admin_count(gid uuid, except_id text) returns bigint language sql stable
set search_path = '' as $$
  select count(*) from wgl.members where group_id = gid and role = 'admin' and removed_at is null and id <> except_id $$;

-- ---------------------------------------------------------------- WG-Life: Anmeldung
create function public.wgl_invite_info(code text) returns jsonb language sql stable security definer
set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('name', g.name, 'number', g.number, 'nextNo', wgl.free_person_no(g.id), 'open', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', p.name, 'color', m.color) order by m.person_no)
      from wgl.members m join core.persons p on p.id = m.person_id
      where m.group_id = g.id and m.removed_at is null and p.pin_hash is null and not p.locked), '[]'))
    from wgl.groups g where g.invite_code = code), core.err('Der Einladungslink ist ungültig oder wurde erneuert.')) $$;

create function public.wgl_join(code text, member_id text, name text, pin text, person_no int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g wgl.groups; m wgl.members; p core.persons; nm text := btrim(coalesce(name, '')); no int; first boolean;
  colors text[] := array['#B14B33','#3B4A3A','#D9A441','#5B7C8D','#8B5E83','#4A6B4F','#A6622B'];
begin
  select * into g from wgl.groups where invite_code = code for update;
  if g.id is null then return core.err('Der Einladungslink ist ungültig oder wurde erneuert.'); end if;
  if coalesce(pin, '') !~ '^\d{4,8}$' then return core.err('Die PIN muss aus 4 bis 8 Ziffern bestehen.'); end if;

  if member_id is not null then
    select * into m from wgl.members x where x.id = wgl_join.member_id and x.group_id = g.id and x.removed_at is null;
    select * into p from core.persons where id = m.person_id for update;
    if m.id is null or p.pin_hash is not null or p.locked then return core.err('Dieses Profil ist schon vergeben.'); end if;
    update core.persons set pin_hash = core.hash_pw(pin), pin_fails = 0, pin_locked_until = null where id = p.id;
    return jsonb_build_object('token', core.open_session(m.id));
  end if;

  if length(nm) not between 1 and 40 then return core.err('Bitte gib einen Namen mit höchstens 40 Zeichen ein.'); end if;
  no := coalesce(person_no, wgl.free_person_no(g.id));
  if no is null or no not between 1 and 999 then return core.err('Die Nummer muss zwischen 001 und 999 liegen.'); end if;
  if exists (select 1 from wgl.members x where x.group_id = g.id and x.person_no = no) then
    return core.err('Diese Kundennummer ist schon vergeben.'); end if;
  first := not exists (select 1 from wgl.members x where x.group_id = g.id);
  insert into core.persons (name, pin_hash) values (nm, core.hash_pw(pin)) returning * into p;
  insert into wgl.members (id, group_id, person_id, person_no, no_chosen, role, color)
  values (encode(extensions.gen_random_bytes(6), 'hex'), g.id, p.id, no, person_no is not null,
    case when first then 'admin' else 'user' end,
    colors[1 + (select count(*) from wgl.members x where x.group_id = g.id)::int % 7]) returning * into m;
  return jsonb_build_object('token', core.open_session(m.id));
end $$;

create function public.wgl_login(number text, pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m wgl.members; p core.persons; e text; n text := regexp_replace(coalesce(number, ''), '\s', '', 'g');
begin
  if n !~ '^\d{3}-?\d{1,3}$' then return core.err('Die Kundennummer sieht so aus: 101-001.'); end if;
  select x.* into m from wgl.members x join wgl.groups g on g.id = x.group_id
  where g.number = left(n, 3)::int and x.person_no = replace(substr(n, 4), '-', '')::int and x.removed_at is null;
  if m.id is null then return core.err('Kundennummer oder PIN stimmt nicht.'); end if;
  e := core.check_pin(m.person_id, pin);
  if e is not null then return core.err(e); end if;
  select * into p from core.persons where id = m.person_id;
  if p.locked then return core.err('Dein Konto ist gesperrt.'); end if;
  return jsonb_build_object('token', core.open_session(m.id));
end $$;

-- Anmeldung mit dem Einmal-Code aus dem Watcher ("Als Kunde einloggen")
create function public.wgl_redeem(code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c watcher.login_codes;
begin
  delete from watcher.login_codes where code_hash = core.sha(code) returning * into c;
  if c.code_hash is null or c.expires_at < now() then return core.err('Der Zugang ist abgelaufen. Starte ihn im Watcher neu.'); end if;
  return jsonb_build_object('token', core.open_session(c.member_id, c.admin_id));
end $$;

create function public.wgl_logout(token text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin delete from core.sessions where token_hash = core.sha(token); return '{"ok":true}'; end $$;

-- ---------------------------------------------------------------- WG-Life: Daten
create function public.wgl_state(token text, known_rev int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s core.sessions := core.session(token); m wgl.members; g wgl.groups; p core.persons; d wgl.docs;
begin
  if s.member_id is null then return jsonb_build_object('error', 'Bitte melde dich neu an.', 'auth', true); end if;
  select * into m from wgl.members where id = s.member_id;
  select * into g from wgl.groups where id = m.group_id;
  select * into p from core.persons where id = m.person_id;
  select * into d from wgl.docs where group_id = g.id;
  return jsonb_build_object(
    'me', jsonb_build_object('id', m.id, 'email', p.email, 'emailVerified', p.email_verified_at is not null, 'noChosen', m.no_chosen),
    'via', (select name from watcher.admins where id = s.via_admin),
    'group', jsonb_build_object('name', g.name, 'number', g.number, 'scale', g.scale,
      'invite', case when m.role = 'admin' then g.invite_code end),
    'members', (select jsonb_agg(jsonb_build_object('id', x.id, 'name', y.name, 'color', x.color, 'role', x.role,
        'locked', y.locked, 'photoRev', x.photo_rev, 'number', wgl.fmt_no(g.number, x.person_no), 'joined', y.pin_hash is not null) order by x.created_at, x.person_no)
      from wgl.members x join core.persons y on y.id = x.person_id where x.group_id = g.id and x.removed_at is null),
    'rev', coalesce(d.rev, 0),
    'doc', case when coalesce(d.rev, 0) <> coalesce(known_rev, 0) then coalesce(d.data, '{}') end);
end $$;

create function public.wgl_save(token text, base_rev int, doc jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s core.sessions := core.session(token); m wgl.members; d wgl.docs; n jsonb;
begin
  if s.member_id is null then return jsonb_build_object('error', 'Bitte melde dich neu an.', 'auth', true); end if;
  select * into m from wgl.members where id = s.member_id;
  if m.role = 'visitor' then return core.err('Als Besucher kannst du nichts ändern.'); end if;
  if jsonb_typeof(doc) <> 'object' or length(doc::text) > 3000000 then return core.err('Die Daten sind zu groß.'); end if;
  select * into d from wgl.docs where group_id = m.group_id for update;
  if d.rev <> base_rev then return jsonb_build_object('conflict', true); end if;
  n := doc - 'members';
  -- Rechte darf nur ein WG-Admin ändern
  if m.role <> 'admin' then n := (n - 'settings') || jsonb_build_object('settings', coalesce(d.data -> 'settings', '{}')); end if;
  update wgl.docs set data = n, rev = rev + 1, updated_at = now() where group_id = m.group_id;
  return jsonb_build_object('rev', d.rev + 1);
end $$;

create function public.wgl_photos(token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s core.sessions := core.session(token);
begin
  if s.member_id is null then return core.err('Bitte melde dich neu an.'); end if;
  return (select coalesce(jsonb_object_agg(x.id, x.photo), '{}') from wgl.members x
    where x.photo is not null and x.group_id = (select group_id from wgl.members where id = s.member_id));
end $$;

-- ---------------------------------------------------------------- WG-Life: eigenes Profil
create function public.wgl_set_photo(token text, photo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s core.sessions := core.session(token);
begin
  if s.member_id is null then return core.err('Bitte melde dich neu an.'); end if;
  if photo is not null and (length(photo) > 120000 or photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') then
    return core.err('Das Foto konnte nicht gespeichert werden.'); end if;
  update wgl.members set photo = wgl_set_photo.photo, photo_rev = photo_rev + 1 where id = s.member_id;
  return '{"ok":true}';
end $$;

create function public.wgl_set_pin(token text, old_pin text, new_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s core.sessions := core.session(token); pid uuid; e text;
begin
  if s.member_id is null then return core.err('Bitte melde dich neu an.'); end if;
  if s.via_admin is not null then return core.err('Über den Watcher kannst du die PIN hier nicht ändern.'); end if;
  if coalesce(new_pin, '') !~ '^\d{4,8}$' then return core.err('Die PIN muss aus 4 bis 8 Ziffern bestehen.'); end if;
  select person_id into pid from wgl.members where id = s.member_id;
  e := core.check_pin(pid, old_pin);
  if e is not null then return core.err(replace(e, 'Kundennummer oder PIN stimmt nicht.', 'Die alte PIN stimmt nicht.')); end if;
  update core.persons set pin_hash = core.hash_pw(new_pin) where id = pid;
  delete from core.sessions where member_id = s.member_id and token_hash <> s.token_hash;
  return '{"ok":true}';
end $$;

create function public.wgl_set_email(token text, email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s core.sessions := core.session(token); e text := core.clean_email(email); pid uuid;
begin
  if s.member_id is null then return core.err('Bitte melde dich neu an.'); end if;
  if s.via_admin is not null then return core.err('Ändere die E-Mail-Adresse bitte im Watcher.'); end if;
  if not core.email_ok(e) then return core.err('Diese E-Mail-Adresse sieht nicht richtig aus.'); end if;
  select person_id into pid from wgl.members where id = s.member_id;
  update core.persons p set email = e, email_verified_at = case when p.email is not distinct from e then p.email_verified_at end where p.id = pid;
  return '{"ok":true}';
exception when unique_violation then return core.err('Diese E-Mail-Adresse wird schon verwendet.');
end $$;

create function public.wgl_choose_number(token text, no int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s core.sessions := core.session(token);
begin
  if s.member_id is null then return core.err('Bitte melde dich neu an.'); end if;
  if s.via_admin is not null then return core.err('Ändere die Kundennummer bitte im Watcher.'); end if;
  if no is null or no not between 1 and 999 then return core.err('Die Nummer muss zwischen 001 und 999 liegen.'); end if;
  update wgl.members set person_no = no, no_chosen = true where id = s.member_id and not no_chosen;
  if not found then return core.err('Du hast deine Nummer schon gewählt. Ändern kann sie nur noch der Watcher.'); end if;
  return '{"ok":true}';
exception when unique_violation then return core.err('Diese Kundennummer ist schon vergeben.');
end $$;

-- ---------------------------------------------------------------- WG-Life: WG-Admin
create function public.wgl_admin(token text, action text, target text default null, value text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s core.sessions := core.session(token); m wgl.members; t wgl.members;
begin
  if s.member_id is null then return core.err('Bitte melde dich neu an.'); end if;
  select * into m from wgl.members where id = s.member_id;
  if m.role <> 'admin' then return core.err('Das darf nur ein WG-Admin.'); end if;
  perform 1 from wgl.groups where id = m.group_id for update;
  if action = 'scale' then
    if coalesce(value, '') not in ('ten', 'grade') then return core.err('Unbekanntes Punktesystem.'); end if;
    update wgl.groups set scale = value where id = m.group_id;
  elsif action = 'invite' then
    update wgl.groups set invite_code = encode(extensions.gen_random_bytes(12), 'hex') where id = m.group_id;
  elsif action in ('role', 'remove') then
    select * into t from wgl.members where id = target and group_id = m.group_id and removed_at is null;
    if t.id is null then return core.err('Person nicht gefunden.'); end if;
    if t.role = 'admin' and (action = 'remove' or value <> 'admin') and wgl.admin_count(m.group_id, t.id) = 0 then
      return core.err('Es muss mindestens ein Admin in der WG bleiben.'); end if;
    if action = 'role' then
      if coalesce(value, '') not in ('admin', 'user', 'visitor') then return core.err('Unbekannter Status.'); end if;
      update wgl.members set role = value where id = t.id;
    else
      update wgl.members set removed_at = now(), photo = null where id = t.id;
      delete from core.sessions where member_id = t.id;
    end if;
  else return core.err('Unbekannte Aktion.');
  end if;
  return '{"ok":true}';
end $$;

-- ---------------------------------------------------------------- Watcher
create function watcher.session(token text) returns watcher.admins language sql stable
set search_path = '' as $$
  select a from watcher.sessions s join watcher.admins a on a.id = s.admin_id
  where s.token_hash = core.sha(token) and s.expires_at > now() $$;

-- Prüft Passwort oder PIN eines Watcher-Admins, 5 falsche = 15 Minuten Pause.
create function watcher.check_secret(aid uuid, secret text, kind text) returns text language plpgsql
set search_path = '' as $$
declare a watcher.admins; h text;
begin
  select * into a from watcher.admins where id = aid for update;
  if a.locked_until > now() then return 'Zu viele Versuche. Bitte warte 15 Minuten.'; end if;
  h := case kind when 'pin' then a.pin_hash else a.password_hash end;
  if extensions.crypt(coalesce(secret, ''), h) = h then
    update watcher.admins set fails = 0, locked_until = null where id = aid;
    return null;
  end if;
  update watcher.admins set fails = case when fails >= 4 then 0 else fails + 1 end,
    locked_until = case when fails >= 4 then now() + interval '15 minutes' end where id = aid;
  return case kind when 'pin' then 'Die Admin-PIN stimmt nicht.' else 'Name oder Passwort stimmt nicht.' end;
end $$;

create function watcher.open_session(aid uuid) returns text language plpgsql
set search_path = '' as $$
declare t text := core.new_token();
begin
  delete from watcher.sessions where expires_at < now();
  insert into watcher.sessions values (core.sha(t), aid, now() + interval '12 hours');
  return t;
end $$;

create function public.watcher_needs_setup() returns boolean language sql stable security definer
set search_path = '' as $$ select not exists (select 1 from watcher.admins) $$;

create function public.watcher_setup(code text, name text, password text, pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid; nm text := btrim(coalesce(name, ''));
begin
  perform 1 from watcher.setup for update;
  if exists (select 1 from watcher.admins) then return core.err('Der Watcher ist schon eingerichtet.'); end if;
  if not exists (select 1 from watcher.setup s where s.code = upper(btrim(coalesce(watcher_setup.code, '')))) then
    return core.err('Der Einrichtungscode stimmt nicht.'); end if;
  if length(nm) not between 1 and 40 then return core.err('Bitte gib einen Namen ein.'); end if;
  if length(coalesce(password, '')) not between 10 and 72 then return core.err('Das Passwort braucht mindestens 10 Zeichen.'); end if;
  if coalesce(pin, '') !~ '^\d{6,8}$' then return core.err('Die Admin-PIN muss aus 6 bis 8 Ziffern bestehen.'); end if;
  insert into watcher.admins (name, password_hash, pin_hash) values (nm, core.hash_pw(password), core.hash_pw(pin)) returning id into aid;
  delete from watcher.setup s where s.code is not null;
  insert into watcher.log (admin_name, action) values (nm, 'Watcher eingerichtet');
  return jsonb_build_object('token', watcher.open_session(aid));
end $$;

create function public.watcher_login(name text, password text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a watcher.admins; e text;
begin
  select * into a from watcher.admins x where lower(x.name) = lower(btrim(coalesce(watcher_login.name, '')));
  if a.id is null then return core.err('Name oder Passwort stimmt nicht.'); end if;
  e := watcher.check_secret(a.id, password, 'password');
  if e is not null then return core.err(e); end if;
  insert into watcher.log (admin_name, action) values (a.name, 'Im Watcher angemeldet');
  return jsonb_build_object('token', watcher.open_session(a.id));
end $$;

create function public.watcher_logout(token text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin delete from watcher.sessions where token_hash = core.sha(token); return '{"ok":true}'; end $$;

create function watcher.customer_json(mid text) returns jsonb language sql stable
set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'name', p.name, 'email', p.email, 'emailVerified', p.email_verified_at is not null,
    'number', wgl.fmt_no(g.number, m.person_no), 'groupNo', g.number, 'personNo', m.person_no, 'role', m.role, 'locked', p.locked,
    'joined', p.pin_hash is not null, 'color', m.color, 'photo', m.photo, 'groupId', g.id, 'groupName', g.name, 'created', m.created_at)
  from wgl.members m join wgl.groups g on g.id = m.group_id join core.persons p on p.id = m.person_id
  where m.id = mid and m.removed_at is null $$;

-- Lesen: Suche, Kunde, WGs, Verlauf
create function public.watcher_read(token text, what text, q text default null, before_id bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a watcher.admins := watcher.session(token); s text := lower(btrim(coalesce(q, ''))); pat text;
begin
  if a.id is null then return jsonb_build_object('error', 'Bitte melde dich neu an.', 'auth', true); end if;
  pat := '%' || replace(replace(replace(s, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  if what = 'search' then
    return jsonb_build_object('admin', a.name, 'customers', (select coalesce(jsonb_agg(watcher.customer_json(z.id) - 'photo' order by z.gn, z.pn), '[]') from (
      select m.id, g.number gn, m.person_no pn from wgl.members m join wgl.groups g on g.id = m.group_id join core.persons p on p.id = m.person_id
      where m.removed_at is null and (s = '' or wgl.fmt_no(g.number, m.person_no) like pat or g.number::text || lpad(m.person_no::text, 3, '0') like pat
        or lower(p.name) like pat or lower(coalesce(p.email, '')) like pat)
      order by g.number, m.person_no limit 100) z));
  elsif what = 'customer' then
    return jsonb_build_object('customer', watcher.customer_json(q), 'log', (select coalesce(jsonb_agg(to_jsonb(l) order by l.id desc), '[]')
      from (select * from watcher.log where member_id = q order by id desc limit 50) l));
  elsif what = 'groups' then
    return jsonb_build_object('groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'number', g.number, 'name', g.name, 'scale', g.scale,
      'invite', g.invite_code, 'members', (select count(*) from wgl.members m where m.group_id = g.id and m.removed_at is null)) order by g.number), '[]') from wgl.groups g));
  elsif what = 'log' then
    return jsonb_build_object('log', (select coalesce(jsonb_agg(to_jsonb(l) order by l.id desc), '[]')
      from (select * from watcher.log where before_id is null or id < before_id order by id desc limit 50) l));
  end if;
  return core.err('Unbekannte Abfrage.');
end $$;

-- Ändern: immer mit Admin-PIN, immer im Verlauf
create function public.watcher_change(token text, pin text, action text, target text, vals jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a watcher.admins := watcher.session(token); e text; m wgl.members; p core.persons; g wgl.groups;
  subj text; nm text; em text; n int; code text; labels jsonb := '{"admin":"Admin","user":"Benutzer","visitor":"Besucher","ten":"1 bis 10","grade":"Schulnoten"}';
begin
  if a.id is null then return jsonb_build_object('error', 'Bitte melde dich neu an.', 'auth', true); end if;
  e := watcher.check_secret(a.id, pin, 'pin');
  if e is not null then return core.err(e); end if;

  if action = 'group_create' then
    nm := btrim(coalesce(vals ->> 'name', ''));
    if length(nm) not between 1 and 60 then return core.err('Bitte gib der WG einen Namen.'); end if;
    n := wgl.free_group_no();
    if n is null then return core.err('Es sind keine dreistelligen WG-Nummern mehr frei.'); end if;
    insert into wgl.groups (number, name, invite_code) values (n, nm, encode(extensions.gen_random_bytes(12), 'hex')) returning * into g;
    insert into wgl.docs (group_id) values (g.id);
    insert into watcher.log (admin_name, action, group_id, subject, new_value) values (a.name, 'WG angelegt', g.id, 'WG ' || n, nm);
    return '{"ok":true}';
  end if;

  if action like 'group_%' then
    select * into g from wgl.groups where id::text = target for update;
    if g.id is null then return core.err('WG nicht gefunden.'); end if;
    subj := 'WG ' || g.number;
    if action = 'group_data' then
      nm := btrim(coalesce(vals ->> 'name', g.name));
      if length(nm) not between 1 and 60 then return core.err('Bitte gib der WG einen Namen.'); end if;
      if coalesce(vals ->> 'number', g.number::text) !~ '^[1-9]\d\d$' then return core.err('Die WG-Nummer muss dreistellig sein (100 bis 999).'); end if;
      n := coalesce((vals ->> 'number')::int, g.number);
      update wgl.groups set name = nm, number = n where id = g.id;
      if nm <> g.name then insert into watcher.log (admin_name, action, group_id, subject, old_value, new_value) values (a.name, 'WG-Name geändert', g.id, subj, g.name, nm); end if;
      if n <> g.number then insert into watcher.log (admin_name, action, group_id, subject, old_value, new_value) values (a.name, 'WG-Nummer geändert', g.id, subj, g.number::text, n::text); end if;
    elsif action = 'group_scale' then
      if coalesce(vals ->> 'scale', '') not in ('ten', 'grade') then return core.err('Unbekanntes Punktesystem.'); end if;
      update wgl.groups set scale = vals ->> 'scale' where id = g.id;
      insert into watcher.log (admin_name, action, group_id, subject, old_value, new_value) values (a.name, 'Punktesystem geändert', g.id, subj, labels ->> g.scale, labels ->> (vals ->> 'scale'));
    elsif action = 'group_invite' then
      update wgl.groups set invite_code = encode(extensions.gen_random_bytes(12), 'hex') where id = g.id;
      insert into watcher.log (admin_name, action, group_id, subject) values (a.name, 'Einladungslink erneuert', g.id, subj);
    else return core.err('Unbekannte Aktion.');
    end if;
    return '{"ok":true}';
  end if;

  select * into m from wgl.members where id = target and removed_at is null for update;
  if m.id is null then return core.err('Kunde nicht gefunden.'); end if;
  select * into p from core.persons where id = m.person_id for update;
  select * into g from wgl.groups where id = m.group_id for update;
  subj := wgl.fmt_no(g.number, m.person_no) || ' ' || p.name;

  if action = 'data' then
    nm := btrim(coalesce(vals ->> 'name', p.name));
    em := case when vals ? 'email' then core.clean_email(vals ->> 'email') else p.email end;
    if length(nm) not between 1 and 40 then return core.err('Bitte gib einen Namen mit höchstens 40 Zeichen ein.'); end if;
    if not core.email_ok(em) then return core.err('Diese E-Mail-Adresse sieht nicht richtig aus.'); end if;
    if coalesce(vals ->> 'personNo', m.person_no::text) !~ '^\d{1,3}$' then return core.err('Die Nummer muss zwischen 001 und 999 liegen.'); end if;
    n := coalesce((vals ->> 'personNo')::int, m.person_no);
    if n not between 1 and 999 then return core.err('Die Nummer muss zwischen 001 und 999 liegen.'); end if;
    if exists (select 1 from wgl.members x where x.group_id = m.group_id and x.person_no = n and x.id <> m.id) then return core.err('Diese Kundennummer ist schon vergeben.'); end if;
    if exists (select 1 from core.persons x where lower(x.email) = em and x.id <> p.id) then return core.err('Diese E-Mail-Adresse wird schon verwendet.'); end if;
    update core.persons set name = nm, email = em, email_verified_at = case when p.email is not distinct from em then p.email_verified_at end where id = p.id;
    update wgl.members set person_no = n, no_chosen = no_chosen or n <> m.person_no where id = m.id;
    if nm <> p.name then insert into watcher.log (admin_name, action, group_id, member_id, subject, old_value, new_value) values (a.name, 'Name geändert', g.id, m.id, subj, p.name, nm); end if;
    if em is distinct from p.email then insert into watcher.log (admin_name, action, group_id, member_id, subject, old_value, new_value) values (a.name, 'E-Mail geändert', g.id, m.id, subj, p.email, em); end if;
    if n <> m.person_no then insert into watcher.log (admin_name, action, group_id, member_id, subject, old_value, new_value) values (a.name, 'Kundennummer geändert', g.id, m.id, subj, wgl.fmt_no(g.number, m.person_no), wgl.fmt_no(g.number, n)); end if;
  elsif action = 'verify_email' then
    if p.email is null then return core.err('Es ist keine E-Mail-Adresse eingetragen.'); end if;
    update core.persons set email_verified_at = case when (vals ->> 'on')::boolean then now() end where id = p.id;
    insert into watcher.log (admin_name, action, group_id, member_id, subject, new_value) values (a.name, case when (vals ->> 'on')::boolean then 'E-Mail bestätigt' else 'E-Mail-Bestätigung entfernt' end, g.id, m.id, subj, p.email);
  elsif action = 'status' then
    if coalesce(vals ->> 'role', '') not in ('admin', 'user', 'visitor') then return core.err('Unbekannter Status.'); end if;
    if m.role = 'admin' and vals ->> 'role' <> 'admin' and wgl.admin_count(g.id, m.id) = 0 then return core.err('Es muss mindestens ein Admin in der WG bleiben.'); end if;
    update wgl.members set role = vals ->> 'role' where id = m.id;
    insert into watcher.log (admin_name, action, group_id, member_id, subject, old_value, new_value) values (a.name, 'Kundenstatus geändert', g.id, m.id, subj, labels ->> m.role, labels ->> (vals ->> 'role'));
  elsif action = 'lock' then
    update core.persons set locked = (vals ->> 'on')::boolean where id = p.id;
    if (vals ->> 'on')::boolean then delete from core.sessions where member_id = m.id; end if;
    insert into watcher.log (admin_name, action, group_id, member_id, subject) values (a.name, case when (vals ->> 'on')::boolean then 'Konto gesperrt' else 'Konto entsperrt' end, g.id, m.id, subj);
  elsif action = 'reset_pin' then
    update core.persons set pin_hash = null, pin_fails = 0, pin_locked_until = null where id = p.id;
    delete from core.sessions where member_id = m.id;
    insert into watcher.log (admin_name, action, group_id, member_id, subject) values (a.name, 'PIN zurückgesetzt', g.id, m.id, subj);
  elsif action = 'login_as' then
    code := core.new_token();
    delete from watcher.login_codes where expires_at < now();
    insert into watcher.login_codes values (core.sha(code), m.id, a.id, now() + interval '2 minutes');
    insert into watcher.log (admin_name, action, group_id, member_id, subject) values (a.name, 'Als Kunde eingeloggt', g.id, m.id, subj);
    return jsonb_build_object('code', code);
  else return core.err('Unbekannte Aktion.');
  end if;
  return '{"ok":true}';
exception when unique_violation then return core.err('Diese Nummer oder E-Mail-Adresse ist schon vergeben.');
end $$;

-- ---------------------------------------------------------------- Zugriffsrechte
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('core', 'wgl', 'watcher') or (n.nspname = 'public' and (p.proname like 'wgl\_%' or p.proname like 'watcher\_%'))
  loop execute format('revoke all on function %s from public, anon, authenticated', f); end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'wgl\_%' or p.proname like 'watcher\_%')
  loop execute format('grant execute on function %s to anon', f); end loop;
end $$;
