import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Search, ChevronRight, ChevronLeft, X, UserCog, IdCard, Clock3, LogIn, KeyRound, Plus, Copy } from "lucide-react";
import { rpc } from "./api.js";
import { SCALES } from "./points.js";
import "./watcher.css";

const KEY = "watcher-token";
const store = {
  get() { try { return sessionStorage.getItem(KEY); } catch (e) { return null; } },
  set(t) { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch (e) {} },
};
const ROLES = {
  admin: ["Admin", "Nur für die eigene WG: verwaltet Personen, Rechte und Punktesystem."],
  user: ["Benutzer", "Kann alles Normale nutzen und mit abstimmen."],
  visitor: ["Besucher", "Sieht alles, kann aber nichts ändern und nicht abstimmen."],
};
const appUrl = (hash) => new URL(`../${hash}`, window.location.href.split("#")[0]).href;
const when = (ts) => new Date(ts).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const digits = (s, n) => s.replace(/\D/g, "").slice(0, n);

function Face({ c }) {
  if (c.photo) return <img className="av" src={c.photo} alt="" />;
  return <span className="av" style={{ background: c.color }} aria-hidden="true">{c.name.trim().slice(0, 2).toUpperCase()}</span>;
}

function Dialog({ title, onClose, children }) {
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return (
    <div className="over" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={title}>
        <button className="dlg-x" onClick={onClose} aria-label="Schließen"><X size={20} /></button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// Jede Änderung braucht die Admin-PIN. Geprüft wird sie auf dem Server.
function PinForm({ w, action, target, vals, yes = "Speichern", no = "Abbrechen", danger, disabled, onClose, onDone, newTab, children }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    // Der neue Tab muss sofort beim Klick aufgehen, sonst blockiert ihn der Browser
    const tab = newTab ? window.open("", "_blank") : null;
    setBusy(true); setErr("");
    const r = await w.call("watcher_change", { pin, action, target, vals: vals || {} });
    setBusy(false);
    if (r.error) { tab?.close(); setErr(r.error); setPin(""); return; }
    onDone(r, tab);
  }
  return (
    <form className="form" onSubmit={submit}>
      {children}
      <div className="pin">
        <label>Admin-PIN<input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(digits(e.target.value, 8))} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <div className="acts">
          <button type="button" className="btn" onClick={onClose}>{no}</button>
          <button className={`btn ${danger ? "danger" : "main"}`} disabled={disabled || pin.length < 6 || busy}>{busy ? "Einen Moment …" : yes}</button>
        </div>
      </div>
    </form>
  );
}

function Watcher() {
  const [token, setToken] = useState(store.get);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("kunden");
  const [open, setOpen] = useState(null);
  function enter(t) { store.set(t); setToken(t); setNotice(""); }
  function leave(msg) { store.set(null); setToken(null); setOpen(null); setTab("kunden"); setNotice(msg || ""); }
  const w = {
    async call(fn, args) {
      const r = await rpc(fn, { token, ...args });
      if (r.auth) leave("Bitte melde dich neu an.");
      return r;
    },
    read: (what, q, before) => w.call("watcher_read", { what, q: q ?? null, before_id: before ?? null }),
  };
  if (!token) return <Login onToken={enter} notice={notice} />;
  const go = (t) => { setTab(t); setOpen(null); };
  return (
    <>
      <header className="bar">
        <div className="bar-in">
          <div className="bar-top"><div><h1>Watcher</h1><small>für WG-Life</small></div><button className="out" onClick={() => { rpc("watcher_logout", { token }); leave(); }}>Abmelden</button></div>
          <nav aria-label="Bereiche">
            {[["kunden", "Kunden"], ["wgs", "WGs"], ["verlauf", "Verlauf"]].map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}>{l}</button>)}
          </nav>
        </div>
      </header>
      <main className="page">
        {tab === "kunden" && (open ? <Customer w={w} id={open} onBack={() => setOpen(null)} /> : <Customers w={w} onOpen={setOpen} />)}
        {tab === "wgs" && <Groups w={w} />}
        {tab === "verlauf" && <Log w={w} />}
      </main>
    </>
  );
}

function Login({ onToken, notice }) {
  const [setup, setSetup] = useState(null);
  const [f, setF] = useState({ code: "", name: "", password: "", pin: "", pin2: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { rpc("watcher_needs_setup").then((r) => { if (r && r.error) { setErr(r.error); setSetup(false); } else setSetup(r === true); }); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: k.startsWith("pin") ? digits(e.target.value, 8) : e.target.value });
  const ok = setup ? f.code && f.name.trim() && f.password.length >= 10 && f.pin.length >= 6 && f.pin === f.pin2 : f.name && f.password;
  async function submit(e) {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setErr("");
    const r = setup ? await rpc("watcher_setup", { code: f.code, name: f.name, password: f.password, pin: f.pin }) : await rpc("watcher_login", { name: f.name, password: f.password });
    setBusy(false);
    if (r.token) onToken(r.token); else setErr(r.error);
  }
  return (
    <div className="login">
      <h1>Watcher</h1><p className="muted">Kundenverwaltung für WG-Life</p>
      <div className="card">
        {notice && <p className="err" style={{ marginBottom: 12 }}>{notice}</p>}
        {setup === null ? <p>Lädt …</p> : (
          <form className="form" onSubmit={submit}>
            {setup && <p>Richte den Watcher einmalig ein. Den Einrichtungscode findest du in Supabase.</p>}
            {setup && <label>Einrichtungscode<input value={f.code} onChange={set("code")} autoComplete="off" autoCapitalize="characters" /></label>}
            <label>Name<input value={f.name} onChange={set("name")} autoComplete="username" /></label>
            <label>Passwort{setup && " (mindestens 10 Zeichen)"}<input type="password" value={f.password} onChange={set("password")} autoComplete={setup ? "new-password" : "current-password"} /></label>
            {setup && <label>Admin-PIN (6 bis 8 Ziffern)<input type="password" inputMode="numeric" value={f.pin} onChange={set("pin")} autoComplete="off" /></label>}
            {setup && <label>Admin-PIN wiederholen<input type="password" inputMode="numeric" value={f.pin2} onChange={set("pin2")} autoComplete="off" /></label>}
            {setup && f.pin2.length >= 6 && f.pin !== f.pin2 && <p className="err">Die beiden PINs sind nicht gleich.</p>}
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn main" disabled={!ok || busy}>{busy ? "Einen Moment …" : setup ? "Watcher einrichten" : "Anmelden"}</button>
          </form>
        )}
      </div>
    </div>
  );
}

function Customers({ w, onOpen }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const r = await w.read("search", q);
      if (n !== seq.current) return;
      setErr(r.error || "");
      if (!r.error) setList(r.customers);
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <>
      <label className="card search"><Search size={20} /><input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kundennummer, Name oder E-Mail" aria-label="Kunden suchen" /></label>
      {err && <p className="err" role="alert">{err}</p>}
      {list && (
        <div className="card" style={{ overflow: "hidden" }}>
          {list.map((c) => (
            <button key={c.id} className="row" onClick={() => onOpen(c.id)}>
              <Face c={c} />
              <span className="grow"><span className="no">{c.number}</span> {c.name}<br /><span className="muted">{c.groupName}{c.email ? `, ${c.email}` : ""}</span></span>
              {c.locked ? <span className="tag bad">Gesperrt</span> : <span className="tag">{ROLES[c.role][0]}</span>}
              <ChevronRight size={18} />
            </button>
          ))}
          {!list.length && <p style={{ padding: 18 }}>{q ? `Kein Kunde passt zu „${q}“.` : "Noch keine Kunden."}</p>}
        </div>
      )}
    </>
  );
}

function Customer({ w, id, onBack }) {
  const [d, setD] = useState(null);
  const [dlg, setDlg] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  async function load() {
    const r = await w.read("customer", id);
    if (r.error || !r.customer) setErr(r.error || "Dieser Kunde ist nicht mehr da."); else setD(r);
  }
  useEffect(() => { load(); }, [id]);
  const back = <button className="back" onClick={onBack}><ChevronLeft size={18} /> Alle Kunden</button>;
  if (!d) return <>{back}<p>{err || "Lädt …"}</p></>;
  const c = d.customer;
  const close = () => setDlg(null);
  const done = (text) => () => { setDlg(null); setMsg(text); load(); };
  const base = { w, target: c.id, onClose: close };
  return (
    <>
      {back}
      {msg && <p className="ok" role="status">{msg}</p>}
      <section className="card head">
        <Face c={c} />
        <div className="grow"><h2>{c.number}</h2><div style={{ fontSize: 18 }}>{c.name}</div><div className="muted">{c.groupName}{c.joined ? "" : ", noch nicht angemeldet"}</div></div>
        <div className="lock"><span id="lock-l">Account sperren</span><button className={`switch${c.locked ? " on" : ""}`} role="switch" aria-checked={c.locked} aria-labelledby="lock-l" onClick={() => setDlg("lock")}><i /></button></div>
        <button className="btn main" onClick={() => setDlg("login")}><LogIn size={18} /> Als Kunde einloggen</button>
      </section>
      {c.locked && <p className="err" style={{ marginBottom: 12 }}>Dieser Account ist gesperrt. Die Person kann sich nicht anmelden.</p>}
      <div className="tiles">
        <button className="card tile" onClick={() => setDlg("data")}><IdCard size={24} color="#2F5D50" /><strong>Kundendaten</strong>
          <span className="muted">{c.email ? <>{c.email}<br />{c.emailVerified ? "E-Mail bestätigt" : "E-Mail nicht bestätigt"}</> : "Keine E-Mail eingetragen"}</span></button>
        <button className="card tile" onClick={() => setDlg("status")}><UserCog size={24} color="#2F5D50" /><strong>Kundenstatus</strong><span className="muted">{ROLES[c.role][0]}</span></button>
        <div className="card tile later"><Clock3 size={24} /><strong>Kommt später</strong><span>Hier kommt noch etwas dazu.</span></div>
      </div>
      <h2 className="sec">Änderungen an diesem Kunden</h2>
      <div className="card">{d.log.map((l) => <LogRow key={l.id} l={l} />)}{!d.log.length && <p style={{ padding: 16 }} className="muted">Noch keine Änderungen.</p>}</div>

      {dlg === "data" && <DataDialog c={c} base={base} done={done} />}
      {dlg === "status" && <StatusDialog c={c} base={base} done={done} />}
      {dlg === "lock" && (
        <Dialog title={c.locked ? "Account entsperren?" : "Account sperren?"} onClose={close}>
          <PinForm {...base} action="lock" vals={{ on: !c.locked }} yes={c.locked ? "Entsperren" : "Sperren"} danger={!c.locked} onDone={done(c.locked ? "Der Account ist entsperrt." : "Der Account ist gesperrt.")}>
            <p>{c.locked ? `${c.name} kann sich danach wieder anmelden.` : `${c.name} wird sofort abgemeldet und kommt nicht mehr hinein. Die Daten bleiben erhalten.`}</p>
          </PinForm>
        </Dialog>
      )}
      {dlg === "login" && (
        <Dialog title="Als Kunde anmelden?" onClose={close}>
          <PinForm {...base} action="login_as" yes="Ja" no="Nein" newTab onDone={(r, tab) => {
            const url = appUrl(`#anmelden=${r.code}`);
            if (tab) tab.location.replace(url); else window.location.href = url;
            done(`Du bist im neuen Tab als ${c.name} angemeldet.`)();
          }}>
            <p>WG-Life öffnet sich in einem neuen Tab mit dem Profil von {c.name}. Der Zugang endet nach 30 Minuten.</p>
          </PinForm>
        </Dialog>
      )}
    </>
  );
}

function DataDialog({ c, base, done }) {
  const [f, setF] = useState({ name: c.name, email: c.email || "", personNo: String(c.personNo) });
  const [mode, setMode] = useState("data");
  const set = (k) => (e) => setF({ ...f, [k]: k === "personNo" ? digits(e.target.value, 4) : e.target.value });
  const changed = f.name.trim() !== c.name || f.email.trim().toLowerCase() !== (c.email || "") || Number(f.personNo) !== c.personNo;
  if (mode === "pin") return (
    <Dialog title="PIN zurücksetzen?" onClose={base.onClose}>
      <PinForm {...base} action="reset_pin" yes="Zurücksetzen" danger onDone={done("Die PIN ist zurückgesetzt. Mit dem Einladungslink der WG kann eine neue gewählt werden.")}>
        <p>{c.name} wird abgemeldet und wählt über den Einladungslink der WG eine neue PIN.</p>
      </PinForm>
    </Dialog>
  );
  if (mode === "verify") return (
    <Dialog title={c.emailVerified ? "Bestätigung entfernen?" : "E-Mail bestätigen?"} onClose={base.onClose}>
      <PinForm {...base} action="verify_email" vals={{ on: !c.emailVerified }} yes={c.emailVerified ? "Entfernen" : "Bestätigen"} onDone={done(c.emailVerified ? "Die Bestätigung ist entfernt." : "Die E-Mail-Adresse ist bestätigt.")}><p>{c.email}</p></PinForm>
    </Dialog>
  );
  return (
    <Dialog title="Kundendaten" onClose={base.onClose}>
      <PinForm {...base} action="data" vals={f} disabled={!changed || !f.name.trim() || !Number(f.personNo)} onDone={done("Die Kundendaten sind gespeichert.")}>
        <label>Name<input value={f.name} maxLength={40} onChange={set("name")} /></label>
        <label>E-Mail (freiwillig)<input type="email" value={f.email} onChange={set("email")} /></label>
        <label>Kundennummer
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}><strong>{c.groupNo}-</strong><input inputMode="numeric" value={f.personNo} onChange={set("personNo")} aria-label="Nummer der Person" /></span>
        </label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {c.email && <button type="button" className="btn small" onClick={() => setMode("verify")}>{c.emailVerified ? "E-Mail-Bestätigung entfernen" : "E-Mail bestätigen"}</button>}
          {c.joined && <button type="button" className="btn small" onClick={() => setMode("pin")}><KeyRound size={15} /> PIN zurücksetzen</button>}
        </div>
      </PinForm>
    </Dialog>
  );
}

function StatusDialog({ c, base, done }) {
  const [role, setRole] = useState(c.role);
  return (
    <Dialog title="Kundenstatus" onClose={base.onClose}>
      <PinForm {...base} action="status" vals={{ role }} disabled={role === c.role} onDone={done(`${c.name} ist jetzt ${ROLES[role][0]}.`)}>
        {Object.entries(ROLES).map(([k, [l, t]]) => (
          <label key={k} className={`opt${role === k ? " on" : ""}`}><input type="radio" name="role" checked={role === k} onChange={() => setRole(k)} /><span><strong>{l}</strong><br /><span className="muted">{t}</span></span></label>
        ))}
      </PinForm>
    </Dialog>
  );
}

function Groups({ w }) {
  const [list, setList] = useState(null);
  const [dlg, setDlg] = useState(null); // { kind, g }
  const [msg, setMsg] = useState("");
  const load = async () => { const r = await w.read("groups"); if (r.error) setMsg(r.error); else setList(r.groups); };
  useEffect(() => { load(); }, []);
  const close = () => setDlg(null);
  const done = (text) => () => { setDlg(null); setMsg(text); load(); };
  async function copy(g) {
    try { await navigator.clipboard.writeText(appUrl(`#einladung=${g.invite}`)); setMsg(`Der Einladungslink für ${g.name} ist kopiert.`); } catch (e) { setMsg(appUrl(`#einladung=${g.invite}`)); }
  }
  return (
    <>
      {msg && <p className="ok" role="status" style={{ overflowWrap: "anywhere" }}>{msg}</p>}
      <button className="btn main" style={{ marginBottom: 16 }} onClick={() => setDlg({ kind: "new" })}><Plus size={18} /> Neue WG anlegen</button>
      <div className="card">
        {list?.map((g) => (
          <div key={g.id} className="row" style={{ flexWrap: "wrap" }}>
            <span className="grow" style={{ minWidth: 180 }}><span className="no">{g.number}</span> {g.name}<br /><span className="muted">{g.members} {g.members === 1 ? "Person" : "Personen"}, Punkte: {SCALES[g.scale].label}</span></span>
            <button className="btn small" onClick={() => copy(g)}><Copy size={15} /> Einladungslink</button>
            <button className="btn small" onClick={() => setDlg({ kind: "edit", g })}>Bearbeiten</button>
          </div>
        ))}
      </div>
      {dlg?.kind === "new" && <NewGroup w={w} close={close} done={done} />}
      {dlg?.kind === "edit" && <EditGroup w={w} g={dlg.g} close={close} done={done} />}
    </>
  );
}

function NewGroup({ w, close, done }) {
  const [name, setName] = useState("");
  return (
    <Dialog title="Neue WG" onClose={close}>
      <PinForm w={w} action="group_create" target={null} vals={{ name }} yes="Anlegen" disabled={!name.trim()} onClose={close} onDone={done("Die WG ist angelegt. Schick jetzt den Einladungslink an die erste Person, sie wird Admin der WG.")}>
        <label>Name der WG<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <p className="muted">Die Kundennummer wird der Reihe nach vergeben.</p>
      </PinForm>
    </Dialog>
  );
}

function EditGroup({ w, g, close, done }) {
  const [mode, setMode] = useState("data");
  const [name, setName] = useState(g.name);
  const [number, setNumber] = useState(String(g.number));
  const [scale, setScale] = useState(g.scale);
  const base = { w, target: g.id, onClose: close };
  return (
    <Dialog title={`WG ${g.number}`} onClose={close}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
        {[["data", "Name und Nummer"], ["scale", "Punktesystem"], ["invite", "Einladungslink"]].map(([k, l]) => <button key={k} className={`btn small${mode === k ? " main" : ""}`} onClick={() => setMode(k)}>{l}</button>)}
      </div>
      {mode === "data" && (
        <PinForm key="d" {...base} action="group_data" vals={{ name, number }} disabled={!name.trim() || number.length < 3 || (name.trim() === g.name && number === String(g.number))} onDone={done("Die WG ist gespeichert.")}>
          <label>Name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
          <label>Kundennummer der WG<input inputMode="numeric" value={number} onChange={(e) => setNumber(digits(e.target.value, 9))} /></label>
          <p className="muted">Eine neue Nummer gilt sofort für alle Personen der WG, auch beim Anmelden.</p>
        </PinForm>
      )}
      {mode === "scale" && (
        <PinForm key="s" {...base} action="group_scale" vals={{ scale }} disabled={scale === g.scale} onDone={done("Das Punktesystem ist umgestellt.")}>
          {Object.entries(SCALES).map(([k, s]) => <label key={k} className={`opt${scale === k ? " on" : ""}`}><input type="radio" name="scale" checked={scale === k} onChange={() => setScale(k)} /><span><strong>{s.label}</strong><br /><span className="muted">{s.hint}</span></span></label>)}
        </PinForm>
      )}
      {mode === "invite" && (
        <PinForm key="i" {...base} action="group_invite" yes="Link erneuern" danger onDone={done("Der Einladungslink ist neu. Der alte funktioniert nicht mehr.")}><p>Der bisherige Link wird ungültig. Wer schon ein Konto hat, merkt davon nichts.</p></PinForm>
      )}
    </Dialog>
  );
}

function LogRow({ l, subject }) {
  return (
    <div className="log">
      <time>{when(l.ts)}</time>
      <div className="grow">
        <strong>{l.action}</strong>{subject && l.subject ? `: ${l.subject}` : ""}
        {(l.old_value || l.new_value) && <div>{l.old_value && <>vorher „{l.old_value}“{l.new_value ? ", jetzt " : ""}</>}{l.new_value && <>„{l.new_value}“</>}</div>}
        <div className="muted">von {l.admin_name}</div>
      </div>
    </div>
  );
}

function Log({ w }) {
  const [list, setList] = useState([]);
  const [more, setMore] = useState(true);
  const [err, setErr] = useState("");
  async function load(before) {
    const r = await w.read("log", null, before);
    if (r.error) return setErr(r.error);
    setList((x) => (before ? [...x, ...r.log] : r.log));
    setMore(r.log.length === 50);
  }
  useEffect(() => { load(null); }, []);
  return (
    <>
      <h2 className="sec">Alles, was im Watcher geändert wurde</h2>
      {err && <p className="err">{err}</p>}
      <div className="card">{list.map((l) => <LogRow key={l.id} l={l} subject />)}</div>
      {more && list.length > 0 && <button className="btn" style={{ marginTop: 14 }} onClick={() => load(list[list.length - 1].id)}>Ältere anzeigen</button>}
    </>
  );
}

createRoot(document.getElementById("root")).render(<Watcher />);
