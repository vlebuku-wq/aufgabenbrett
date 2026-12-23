// Klickt WG-Life und den Watcher auf einem Handy-Bildschirm einmal komplett durch.
// Vorher: VITE_SUPABASE_URL=http://localhost:4600 npx vite build --outDir /tmp/dist-e2e
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { startServer } from "./server.mjs";
import { sampleKv } from "./db.mjs";

const { chromium } = createRequire("/opt/node-tools/node_modules/")("playwright");
const out = process.env.SHOTS || "/tmp/shots";
const base = "http://localhost:4600/";
const kv = { ...sampleKv, tasks: [...sampleKv.tasks, { ...sampleKv.tasks[0], id: "t2", name: "Ofen putzen", intervalDays: null, cycleState: {} }] };
const s = await startServer(4600, "/tmp/dist-e2e", kv);
const code = (await s.db.query("select invite_code c from wgl.groups")).rows[0].c;
const browser = await chromium.launch();
const errors = [];
let n = 0;
async function person(size = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport: size, locale: "de-DE", timezoneId: "Europe/Berlin", hasTouch: true });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && !/ERR_FAILED/.test(m.text()) && errors.push(m.text()));
  return p;
}
const shot = async (p, name) => {
  await p.waitForTimeout(150);
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `${name}: ${wide}px zu breit`);
  await p.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png` });
};
const btn = (p, name, o = {}) => p.getByRole("button", { name, ...o });
const nav = async (p, name) => { await btn(p, "Menü").click(); await p.locator(".wl-menu").getByRole("button", { name }).click(); };
const doc = async () => (await s.db.query("select data from wgl.docs order by group_id limit 1")).rows[0].data;
const saved = async (p, fn, what) => { for (let i = 0; i < 40; i++) { if (fn(await doc())) return; await p.waitForTimeout(100); } assert.fail(`nicht gespeichert: ${what}`); };

try {
  // Einladung: vorhandenes Profil übernehmen
  const a = await person();
  await a.goto(`${base}#einladung=${code}`);
  await btn(a, "Ich bin Alex").waitFor(); await shot(a, "einladung");
  assert.ok(!a.url().includes("einladung"));
  await btn(a, "Ich bin Alex").click();
  await a.getByLabel("Neue PIN").fill("1234"); await a.getByLabel("PIN wiederholen").fill("1234");
  await btn(a, "Loslegen").click();
  await a.getByText("Unsere WG · WG 100").waitFor(); await shot(a, "brett");
await btn(a, "Menü").click(); await shot(a, "menue");
  assert.deepEqual(await a.locator(".wl-menu button span").allTextContents(), ["Schwarzes Brett", "Aufgaben", "Termine", "Zahlungen", "Bestand", "Verlauf"]);
  await btn(a, "Schließen").click(); await btn(a, "Mitglieder").click(); await shot(a, "mitglieder"); await btn(a, /Kim/).click(); await a.getByText("Verwalten").waitFor(); await btn(a, "Zum Schwarzen Brett").click(); await a.getByRole("heading", { name: "Schwarzes Brett" }).waitFor();

  const k = await person({ width: 360, height: 740 });
  await k.goto(`${base}#einladung=${code}`);
  await btn(k, "Ich bin Kim").click();
  await k.getByLabel("Neue PIN").fill("5678"); await k.getByLabel("PIN wiederholen").fill("5678"); await btn(k, "Loslegen").click();
  await k.getByText("Unsere WG · WG 100").waitFor();

  // Kim legt eine Aufgabe an: ohne Person, Wert nur vorgeschlagen
  await nav(k, "Aufgaben"); await shot(k, "aufgaben-360");
  await btn(k, "Aufgabe hinzufügen").click();
  await k.getByPlaceholder(/z\. B\./).first().fill("Flur putzen");
  await k.getByRole("radiogroup", { name: "Wert" }).getByRole("radio", { name: "3", exact: true }).click();
  await k.getByRole("radiogroup", { name: "Dringlichkeit" }).getByRole("radio", { name: "8", exact: true }).click();
  await shot(k, "aufgabe-neu");
  await btn(k, /Speichern|Anlegen|Hinzufügen/).last().click();
  await saved(k, (d) => d.tasks.some((t) => t.name === "Flur putzen" && t.mode === "open" && !t.value && Object.keys(t.votes).length === 1), "Aufgabe");
  await k.getByText("Flur putzen").first().click(); await k.getByText("Noch nicht bestätigt").waitFor(); await shot(k, "wert-abstimmen");
  await btn(k, "Als erledigt markieren").click();
  await saved(k, (d) => d.completions.some((c) => c.name === "Flur putzen" && c.by === "alt2" && !c.value), "erledigt ohne Wert");

  // Neue Person tritt bei, stimmt anders ab, dann gleich
  const m = await person();
  await m.goto(`${base}#einladung=${code}`);
  await m.getByLabel("Dein Name").fill("Mia"); await btn(m, "Selbst aussuchen").click(); await m.getByLabel("Eigene Nummer").fill("4711");
  await m.getByLabel("Neue PIN").fill("2468"); await m.getByLabel("PIN wiederholen").fill("2468"); await shot(m, "neu-dabei"); await btn(m, "Loslegen").click();
  await m.getByText("Unsere WG · WG 100").waitFor();
  const mia = (await s.db.query("select id from wgl.members where person_no = 4711")).rows[0].id;
  // Alex setzt als Admin den Wert direkt; Erledigtes bekommt ihn nachträglich
  await nav(a, "Aufgaben"); await btn(a, "Details").first().waitFor();
  await a.reload(); await nav(a, "Aufgaben"); await a.getByText("Ofen putzen").first().click();
  await a.getByRole("radiogroup", { name: "Wert" }).getByRole("radio", { name: "9", exact: true }).click();
  await saved(a, (d) => d.tasks.find((t) => t.id === "t2").value?.v === 9, "Admin setzt Wert");
  await btn(a, "Schließen").click();
  // Abstimmung mit allen drei
  const vote = async (p, v) => {
    await p.reload(); await nav(p, "Aufgaben"); await p.getByText("Flur putzen").first().click();
    if (!(await p.getByRole("radiogroup", { name: "Wert" }).count())) await btn(p, /Wert vorschlagen|Wert ändern/).click();
    await p.getByRole("radiogroup", { name: "Wert" }).getByRole("radio", { name: String(v), exact: true }).click();
  };
  await vote(m, 5); await saved(m, (d) => d.tasks.find((t) => t.name === "Flur putzen").votes?.[mia]?.v === 5, "Stimme Mia");
  assert.ok(!(await doc()).tasks.find((t) => t.name === "Flur putzen").value);
  await s.db.query("update wgl.members set role = 'user' where id = 'alt1'");
  await vote(m, 3); await vote(a, 3);
  await saved(a, (d) => d.tasks.find((t) => t.name === "Flur putzen").value?.v === 3 && !d.tasks.find((t) => t.name === "Flur putzen").votes, "einstimmig");
  assert.equal((await doc()).completions.find((c) => c.name === "Flur putzen").value.v, 3);
  await s.db.query("update wgl.members set role = 'admin' where id = 'alt1'");
  await a.reload();

  // Bestand -> WG-Kasse, einklappen
  await nav(a, "Bestand"); await shot(a, "bestand");
  await btn(a, "Gekauft").first().click(); await a.getByLabel("Gekaufte Menge").fill("2"); await a.getByLabel("Preis").fill("3.5"); await shot(a, "gekauft"); await btn(a, "Eintragen").click();
  await saved(a, (d) => d.payments.some((p) => p.cat === "kasse" && p.amount === 3.5 && p.paidByMemberId === "alt1"), "WG-Kasse");
  await btn(a, /Ist da/).click(); assert.equal(await a.getByText("Spülmittel").count(), 0); await a.reload(); await nav(a, "Bestand"); assert.equal(await a.getByText("Spülmittel").count(), 0);
  await btn(a, /Ist da/).click();
  await nav(a, "Zahlungen"); await a.getByText("Alles ausgeglichen").waitFor();
  await btn(a, "WG-Kasse").click(); await a.getByText("Spülmittel (2 Stück)").waitFor(); await shot(a, "wg-kasse");
  // Monatliche Zahlung, zwei Monate rückwirkend fällig
  await btn(a, "Monatlich").click(); await btn(a, "Regelmäßige Zahlung anlegen").click();
  await btn(a, "Strom").click(); await a.getByPlaceholder("z. B. 45").fill("90");
  const d0 = new Date(); const iso = new Date(Date.UTC(d0.getFullYear(), d0.getMonth() - 1, 1)).toISOString().slice(0, 10);
  await a.locator('input[type="date"]').fill(iso); await shot(a, "monatlich-neu"); await btn(a, "Speichern").click();
  await saved(a, (d) => d.payments.filter((p) => p.recurringId).length === 2 && d.recurring[0].nextDate > new Date().toISOString().slice(0, 10), "monatlich gebucht");
  await shot(a, "monatlich"); await btn(a, "Ausgaben").click(); await shot(a, "ausgaben");
  assert.equal((await doc()).payments.filter((p) => p.recurringId).length, 2);

  // Profil: Foto, Scoreboard, Skala
  await btn(k, "Schließen").click(); await k.reload(); await btn(k, "Mein Profil").click();
  const png = await k.screenshot();
  await k.locator('input[type="file"]').setInputFiles({ name: "ich.png", mimeType: "image/png", buffer: png });
  await k.locator('main img[alt="Kim"]').first().waitFor(); await k.getByText("Scoreboard").waitFor(); await shot(k, "profil");
  await k.screenshot({ path: `${out}/profil-lang.png`, fullPage: true });
  await k.getByLabel("E-Mail", { exact: true }).fill("kim@example.org"); await btn(k, "Speichern").click(); await k.getByText("Noch nicht bestätigt").waitFor();
  await btn(a, "Mein Profil").click(); await btn(a, "Schulnoten 1 bis 6").click(); await a.waitForTimeout(500);
  await a.screenshot({ path: `${out}/profil-admin-lang.png`, fullPage: true });
  await nav(a, "Aufgaben"); await a.getByText(/Wert Note 1/).waitFor(); await shot(a, "aufgaben-noten");
  await nav(a, "Termine"); await shot(a, "termine"); await nav(a, "Verlauf"); await shot(a, "verlauf");
  await nav(a, "Schwarzes Brett"); await btn(a, "Ans Brett hängen").click(); await shot(a, "brett-neu"); await btn(a, "Schließen").click();

  // Watcher
  const w = await person({ width: 1200, height: 800 });
  await w.goto(`${base}watcher/`);
  const setup = (await s.db.query("select code from watcher.setup")).rows[0].code;
  await w.getByLabel("Einrichtungscode").fill(setup); await w.getByLabel("Name").fill("Test"); await w.getByLabel(/Passwort/).fill("nur-fuer-den-test"); await w.getByLabel("Admin-PIN (").fill("246810"); await w.getByLabel("Admin-PIN wiederholen").fill("246810");
  await shot(w, "watcher-einrichten"); await btn(w, "Watcher einrichten").click();
  await w.getByLabel("Kunden suchen").fill("100-2"); await w.waitForTimeout(500); await shot(w, "watcher-suche");
  await btn(w, /100-2/).click(); await w.getByText("Kundendaten").waitFor(); await shot(w, "watcher-kunde");
  await btn(w, /Kundendaten/).click(); await w.getByLabel("Name").fill("Kimi"); await w.getByLabel("Nummer der Person").fill("9999"); await w.getByLabel("Admin-PIN").fill("000000"); await btn(w, "Speichern").click();
  await w.getByText("Die Admin-PIN stimmt nicht").waitFor(); await w.getByLabel("Admin-PIN").fill("246810"); await shot(w, "watcher-kundendaten"); await btn(w, "Speichern").click();
  await w.getByRole("heading", { name: "100-9999" }).waitFor();
  await btn(w, /Kundendaten/).click(); await btn(w, "E-Mail bestätigen").click(); await w.getByLabel("Admin-PIN").fill("246810"); await btn(w, "Bestätigen").click(); await w.getByText("E-Mail bestätigt").first().waitFor();
  await btn(w, /Kundenstatus/).click(); await w.getByLabel(/Besucher/).check(); await w.getByLabel("Admin-PIN").fill("246810"); await shot(w, "watcher-status"); await btn(w, "Speichern").click(); await w.getByText("ist jetzt Besucher").waitFor();
  // Besucher: sieht alles, ändert nichts
  await k.reload(); await k.getByText("Du bist als Besucher hier").waitFor(); assert.equal(await btn(k, "Ans Brett hängen").count(), 0);
  await nav(k, "Aufgaben"); assert.equal(await btn(k, "Aufgabe hinzufügen").count(), 0); assert.ok(await btn(k, /Abhaken|Erledigt/).first().isDisabled()); await shot(k, "besucher");
  await nav(k, "Bestand"); assert.equal(await btn(k, "Gekauft").count(), 0);
  // Als Kunde einloggen
  await btn(w, "Als Kunde einloggen").click(); await w.getByLabel("Admin-PIN").fill("246810"); await shot(w, "watcher-als-kunde");
  const [t] = await Promise.all([w.context().waitForEvent("page"), btn(w, "Ja").click()]);
  await t.getByText("Über den Watcher als").waitFor(); await t.getByRole("heading", { name: "Kimi" }).waitFor(); await shot(t, "als-kunde");
  // Sperren
  await w.getByRole("switch").click(); await w.getByLabel("Admin-PIN").fill("246810"); await btn(w, "Sperren", { exact: true }).click(); await w.getByText("Der Account ist gesperrt.").waitFor(); await shot(w, "watcher-gesperrt");
  await k.reload(); await k.getByText("Bitte melde dich neu an").waitFor(); await shot(k, "login");
  await k.getByLabel("PIN").fill("5678"); assert.equal(await k.getByLabel("Deine Nummer").inputValue(), "9999"); await btn(k, "Anmelden").click(); await k.getByText("gesperrt").waitFor();
  await btn(w, "Verlauf").click(); await w.getByText("Konto gesperrt").waitFor(); await shot(w, "watcher-verlauf");
  await btn(w, "WGs").click(); await btn(w, "Neue WG anlegen").click(); await w.getByLabel("Name der WG").fill("Zweite WG"); await w.getByLabel("Admin-PIN").fill("246810"); await btn(w, "Anlegen", { exact: true }).click(); await w.getByText("Zweite WG").waitFor(); await shot(w, "watcher-wgs");
  await w.setViewportSize({ width: 390, height: 844 }); await btn(w, "Kunden").click(); await btn(w, /100-9999/).click(); await w.getByText("Kommt später").waitFor(); await shot(w, "watcher-handy"); await btn(w, /Kundendaten/).click(); await shot(w, "watcher-handy-daten");
  await a.setViewportSize({ width: 1200, height: 850 }); await a.reload(); await nav(a, "Aufgaben"); await shot(a, "desktop");
  assert.deepEqual(errors, []);
  console.log("Alles bestanden,", n, "Bilder");
} catch (e) {
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${out}/fehler-${n++}.png` }).catch(() => {});
  console.error(e.message, "\n", (e.stack.match(/e2e\.mjs:\d+/g) || []).join(" "), errors);
  process.exitCode = 1;
} finally { await browser.close(); await s.close(); }
