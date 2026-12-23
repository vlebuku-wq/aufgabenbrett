import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { startDb, sampleKv } from "./db.mjs";

const { db, rpc } = await startDb(sampleKv);
const one = async (q) => (await db.query(q)).rows[0];
const invite = async () => (await one("select invite_code c from wgl.groups where number = 100")).c;
let alex, kim, w;

test("Tabellen sind für die API gesperrt", async () => {
  for (const t of ["core.persons", "wgl.docs", "watcher.setup", "watcher.log"]) {
    await db.exec("set role anon");
    await assert.rejects(db.query(`select * from ${t}`), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role anon");
  await assert.rejects(db.query("select core.open_session('alt1')"), /permission denied/);
  await db.exec("reset role");
});

test("Import übernimmt Daten und lässt das Aufgabenbrett unverändert", async () => {
  assert.deepEqual(JSON.parse((await one("select value v from public.kv")).v), sampleKv);
  const i = await rpc("wgl_invite_info", { code: await invite() });
  assert.deepEqual(i.open.map((x) => x.name), ["Alex", "Kim"]);
  assert.equal(i.number, 100);
});

test("Profil übernehmen, Anmelden, falsche PIN sperrt", async () => {
  const code = await invite();
  assert.match((await rpc("wgl_join", { code, member_id: "alt1", name: null, pin: "12", person_no: null })).error, /4 bis 8/);
  alex = (await rpc("wgl_join", { code, member_id: "alt1", name: null, pin: "1234", person_no: null })).token;
  assert.match((await rpc("wgl_join", { code, member_id: "alt1", name: null, pin: "9999", person_no: null })).error, /vergeben/);
  kim = (await rpc("wgl_join", { code, member_id: "alt2", name: null, pin: "5678", person_no: null })).token;
  assert.ok((await rpc("wgl_login", { number: "100-2", pin: "5678" })).token);
  for (let i = 0; i < 5; i++) assert.match((await rpc("wgl_login", { number: "100-2", pin: "0000" })).error, /stimmt nicht/);
  assert.match((await rpc("wgl_login", { number: "100-2", pin: "5678" })).error, /15 Minuten/);
  await db.exec("update core.persons set pin_locked_until = null");
});

test("Neue Person: Nummer einmal wählbar und eindeutig", async () => {
  const code = await invite();
  assert.match((await rpc("wgl_join", { code, member_id: null, name: "Sam", pin: "1111", person_no: 2 })).error, /schon vergeben/);
  const sam = (await rpc("wgl_join", { code, member_id: null, name: "Sam", pin: "1111", person_no: null })).token;
  let s = await rpc("wgl_state", { token: sam });
  assert.equal(s.members.find((m) => m.id === s.me.id).number, "100-3");
  assert.equal(s.members.find((m) => m.id === s.me.id).role, "user");
  assert.match((await rpc("wgl_choose_number", { token: sam, no: 1 })).error, /schon vergeben/);
  assert.ok((await rpc("wgl_choose_number", { token: sam, no: 77 })).ok);
  assert.match((await rpc("wgl_choose_number", { token: sam, no: 78 })).error, /schon gewählt/);
  assert.equal(s.group.invite, null);
  assert.equal(JSON.stringify(s).includes("pin_hash"), false);
});

test("Speichern: Konflikt, Besucher, Rechte", async () => {
  const s = await rpc("wgl_state", { token: kim });
  assert.equal(s.doc.completions.length, 1);
  assert.deepEqual(await rpc("wgl_save", { token: kim, base_rev: 99, doc: s.doc }), { conflict: true });
  const r = await rpc("wgl_save", { token: kim, base_rev: s.rev, doc: { ...s.doc, note: 1, settings: { perms: { tasks: true, hack: 1 } } } });
  assert.equal(r.rev, s.rev + 1);
  const s2 = await rpc("wgl_state", { token: kim, known_rev: s.rev });
  assert.equal(s2.doc.note, 1);
  assert.deepEqual(s2.doc.settings, s.doc.settings);
  assert.equal((await rpc("wgl_state", { token: kim, known_rev: s2.rev })).doc, null);
  assert.match((await rpc("wgl_admin", { token: kim, action: "scale", value: "grade" })).error, /WG-Admin/);
  assert.ok((await rpc("wgl_admin", { token: alex, action: "role", target: "alt2", value: "visitor" })).ok);
  assert.match((await rpc("wgl_save", { token: kim, base_rev: s2.rev, doc: s2.doc })).error, /Besucher/);
  await rpc("wgl_admin", { token: alex, action: "role", target: "alt2", value: "user" });
  assert.match((await rpc("wgl_admin", { token: alex, action: "role", target: "alt1", value: "user" })).error, /mindestens ein Admin/);
  assert.equal((await rpc("wgl_state", { token: "falsch" })).auth, true);
});

test("Watcher: Einrichtung nur einmal und nur mit Code", async () => {
  assert.equal(await rpc("watcher_needs_setup"), true);
  const args = { name: "Vic", password: "ein-langes-passwort", pin: "246810" };
  assert.match((await rpc("watcher_setup", { code: "X", ...args })).error, /Einrichtungscode/);
  const { code } = await one("select code from watcher.setup");
  w = (await rpc("watcher_setup", { code, ...args })).token;
  assert.ok(w);
  assert.match((await rpc("watcher_setup", { code, ...args })).error, /schon eingerichtet/);
  assert.ok((await rpc("watcher_login", { name: "vic", password: args.password })).token);
  assert.match((await rpc("watcher_login", { name: "vic", password: "nein" })).error, /stimmt nicht/);
});

test("Watcher: suchen, ändern mit PIN, Verlauf", async () => {
  const find = async (q) => (await rpc("watcher_read", { token: w, what: "search", q })).customers.map((c) => c.name);
  assert.deepEqual(await find("100-1"), ["Alex"]);
  assert.deepEqual(await find("10077"), ["Sam"]);
  assert.deepEqual(await find("%"), []);
  const ch = (action, vals, pin = "246810", target = "alt2") => rpc("watcher_change", { token: w, pin, action, target, vals });
  assert.match((await ch("data", { name: "Kimi" }, "000000")).error, /PIN/);
  assert.match((await ch("data", { personNo: "1" })).error, /vergeben/);
  assert.ok((await ch("data", { name: "Kimi", email: " Kim@Example.org ", personNo: "5" })).ok);
  assert.ok((await ch("verify_email", { on: true })).ok);
  let c = await rpc("watcher_read", { token: w, what: "customer", q: "alt2" });
  assert.equal(c.customer.number, "100-5");
  assert.equal(c.customer.email, "kim@example.org");
  assert.equal(c.customer.emailVerified, true);
  assert.deepEqual(c.log.map((l) => l.action), ["E-Mail bestätigt", "Kundennummer geändert", "E-Mail geändert", "Name geändert"]);
  assert.equal(c.log[3].old_value, "Kim");
  assert.ok((await ch("data", { email: "neu@example.org" })).ok);
  c = await rpc("watcher_read", { token: w, what: "customer", q: "alt2" });
  assert.equal(c.customer.emailVerified, false);
  assert.match((await ch("data", { email: "neu@example.org" }, "246810", "alt1")).error, /schon verwendet/);
});

test("Watcher: sperren, als Kunde einloggen, PIN zurücksetzen", async () => {
  const ch = (action, vals = {}) => rpc("watcher_change", { token: w, pin: "246810", action, target: "alt2", vals });
  assert.ok((await ch("lock", { on: true })).ok);
  assert.equal((await rpc("wgl_state", { token: kim })).auth, true);
  assert.match((await rpc("wgl_login", { number: "100-5", pin: "5678" })).error, /gesperrt/);
  const { code } = await ch("login_as");
  const t = (await rpc("wgl_redeem", { code })).token;
  assert.equal((await rpc("wgl_state", { token: t })).via, "Vic");
  assert.match((await rpc("wgl_redeem", { code })).error, /abgelaufen/);
  assert.match((await rpc("wgl_set_pin", { token: t, old_pin: "5678", new_pin: "1111" })).error, /Watcher/);
  assert.ok((await ch("lock", { on: false })).ok);
  assert.ok((await ch("reset_pin")).ok);
  assert.deepEqual((await rpc("wgl_invite_info", { code: await invite() })).open.map((x) => x.id), ["alt2"]);
});

test("Watcher: WG anlegen, Nummer der Reihe nach, erste Person wird Admin", async () => {
  const g = (action, target, vals) => rpc("watcher_change", { token: w, pin: "246810", action, target, vals });
  assert.ok((await g("group_create", null, { name: "WG Zwei" })).ok);
  const gs = (await rpc("watcher_read", { token: w, what: "groups" })).groups;
  assert.deepEqual(gs.map((x) => x.number), [100, 101]);
  assert.match((await g("group_data", gs[1].id, { number: "100" })).error, /vergeben/);
  assert.ok((await g("group_scale", gs[1].id, { scale: "grade" })).ok);
  const t = (await rpc("wgl_join", { code: gs[1].invite, member_id: null, name: "Neu", pin: "4321", person_no: null })).token;
  const s = await rpc("wgl_state", { token: t });
  assert.equal(s.members[0].role, "admin");
  assert.equal(s.members[0].number, "101-1");
  assert.equal(s.group.scale, "grade");
  assert.equal(s.members.length, 1);
});

test("Watcher-PIN sperrt nach 5 Fehlversuchen", async () => {
  for (let i = 0; i < 5; i++) await rpc("watcher_change", { token: w, pin: "1", action: "lock", target: "alt1", vals: { on: true } });
  assert.match((await rpc("watcher_change", { token: w, pin: "246810", action: "lock", target: "alt1", vals: { on: true } })).error, /15 Minuten/);
  assert.equal((await rpc("watcher_read", { token: "x", what: "log" })).auth, true);
});

test("Watcher zurücksetzen: alter Zugang weg, neuer Code gilt, Daten bleiben", async () => {
  const members = (await one("select count(*)::int n from wgl.members")).n;
  const logs = (await one("select count(*)::int n from watcher.log")).n;
  await db.exec("alter table watcher.setup drop column code"); // auch eine beschädigte Tabelle wird repariert
  const sql = readFileSync(new URL("../supabase/watcher-zuruecksetzen.sql", import.meta.url), "utf8");
  const code = (await db.exec(sql)).at(-1).rows[0].Einrichtungscode;
  assert.equal((await rpc("watcher_read", { token: w, what: "log" })).auth, true);
  assert.match((await rpc("watcher_login", { name: "vic", password: "ein-langes-passwort" })).error, /stimmt nicht/);
  assert.equal((await one("select count(*)::int n from wgl.members")).n, members);
  assert.equal((await one("select count(*)::int n from watcher.log")).n, logs + 1);
  assert.ok((await rpc("watcher_setup", { code, name: "Neu", password: "noch-ein-passwort", pin: "135790" })).token);
});
