-- Kopiert die Daten des Aufgabenbretts nach WG-Life (WG 101). public.kv wird nur gelesen.
-- Kann vor dem endgültigen Umstieg noch einmal laufen: Aufgaben, Termine usw. werden
-- dann durch den aktuellen Stand ersetzt, Konten, Nummern und PINs bleiben bestehen.
do $$
declare src jsonb; g wgl.groups; m jsonb; pid uuid; i int := 0; comp jsonb;
begin
  select value::jsonb into src from public.kv where key = 'aufgabenbrett-data-v1';
  if src is null then raise exception 'Keine Daten im Aufgabenbrett gefunden'; end if;
  select * into g from wgl.groups where number = 101;
  if g.id is null then
    insert into wgl.groups (number, name, invite_code) values (101, 'Unsere WG', encode(extensions.gen_random_bytes(12), 'hex')) returning * into g;
  end if;
  for m in select * from jsonb_array_elements(src -> 'members') loop
    i := i + 1;
    if not exists (select 1 from wgl.members where id = m ->> 'id') then
      insert into core.persons (name, locked) values (left(m ->> 'name', 40), coalesce((m ->> 'locked')::boolean, false)) returning id into pid;
      insert into wgl.members (id, group_id, person_id, person_no, role, color, created_at)
      values (m ->> 'id', g.id, pid, wgl.free_person_no(g.id), case when (m ->> 'isAdmin')::boolean then 'admin' else 'user' end,
        coalesce(m ->> 'color', '#5B7C8D'), now() + i * interval '1 millisecond');
    end if;
  end loop;
  -- Bereits erledigte Runden in die neue Liste der erledigten Aufgaben übernehmen
  select coalesce(jsonb_agg(jsonb_build_object('id', t ->> 'id' || '-' || c.key, 'taskId', t ->> 'id', 'name', t ->> 'name',
    'by', c.value ->> 'doneBy', 'ts', (extract(epoch from (c.value ->> 'doneAt')::timestamptz) * 1000)::bigint, 'value', null)), '[]') into comp
  from jsonb_array_elements(src -> 'tasks') t, jsonb_each(coalesce(t -> 'cycleState', '{}')) c
  where (c.value ->> 'done')::boolean and c.value ->> 'doneBy' is not null;
  src := (src - 'members' - 'rev') || jsonb_build_object('completions', comp, 'importedAt', now(),
    'settings', jsonb_build_object('perms', coalesce(src #> '{settings,perms}', '{}'), 'memberPerms',
      (select coalesce(jsonb_object_agg(x ->> 'id', x -> 'perms') filter (where x ? 'perms'), '{}') from jsonb_array_elements(src -> 'members') x)));
  insert into wgl.docs (group_id, data) values (g.id, src)
  on conflict (group_id) do update set data = excluded.data, rev = wgl.docs.rev + 1, updated_at = now();
end $$;
