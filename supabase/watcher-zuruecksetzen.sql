-- Setzt die Einrichtung des Watchers zurück, wenn Passwort oder Admin-PIN vergessen wurden.
-- Der bisherige Watcher-Zugang wird gelöscht. WG-Daten, Kunden und Verlauf bleiben erhalten.
-- Im Ergebnis steht danach der neue Einrichtungscode.
alter table watcher.setup add column if not exists code text primary key;
insert into watcher.log (admin_name, action) select name, 'Watcher-Einrichtung zurückgesetzt' from watcher.admins;
delete from watcher.admins where id is not null;
delete from watcher.setup where code is not null;
insert into watcher.setup (code) values (upper(encode(extensions.gen_random_bytes(8), 'hex')));
select code as "Einrichtungscode" from watcher.setup;
