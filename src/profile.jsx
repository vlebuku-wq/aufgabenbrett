import React, { useState, useRef, useEffect } from "react";
import { Camera, Check, Copy, LogOut, Trophy, ChevronRight, RefreshCw, Settings, BadgeCheck } from "lucide-react";
import { Avatar, Btn, Col, Field, Row, Switch, ArmButton, inputStyle, badgeStyle } from "./ui.jsx";
import { PERMS, canDo, fmtDateTime } from "./logic.js";
import { SCALES, scoreboard, topTasks, valueText } from "./points.js";
import { PinInput } from "./login.jsx";

export const ROLES = { admin: "WG-Admin", user: "Benutzer", visitor: "Besucher" };

// Schneidet das Foto quadratisch zu und verkleinert es, damit die App schnell bleibt.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 288;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const g = c.getContext("2d");
    g.fillStyle = "#FAF6EE";
    g.fillRect(0, 0, 288, 288);
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 288, 288);
    return c.toDataURL("image/jpeg", 0.82);
  } finally { URL.revokeObjectURL(url); }
}

const Card = ({ title, icon, children }) => (
  <section className="fb-card" style={{ padding: 16, marginBottom: 16 }}>
    {title && <h2 className="fb-display wl-card-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>{icon}{title}</h2>}
    {children}
  </section>
);

export function ProfileTab({ app, member }) {
  const { me, data, openProfile } = app;
  const mine = member.id === me.id;
  return (
    <div style={{ maxWidth: 620, margin: "0 auto" }}>
      {!mine && <Btn small kind="light" style={{ marginBottom: 12 }} onClick={() => openProfile(me.id)}>Zurück zu meinem Profil</Btn>}
      <Head app={app} member={member} mine={mine} />
      {member.role !== "visitor" && <Scoreboard app={app} member={member} />}
      {member.role !== "visitor" && <DoneTasks app={app} member={member} />}
      {!mine && app.isAdmin && <MemberSettings app={app} member={member} />}
      {mine && (
        <>
          <Card title="Eure WG">
            {data.members.map((m) => (
              <button key={m.id} type="button" className="wl-plain wl-line" style={{ width: "100%" }} onClick={() => openProfile(m.id)}>
                <Avatar m={m} size={32} />
                <span className="wl-grow"><strong>{m.name}</strong><br /><span className="wl-muted">{m.number} · {ROLES[m.role]}{m.locked ? " · gesperrt" : !m.joined ? " · noch nicht angemeldet" : ""}</span></span>
                <ChevronRight size={18} color="#a89b83" />
              </button>
            ))}
          </Card>
          {app.isAdmin && <WgSettings app={app} />}
          <Account app={app} />
        </>
      )}
    </div>
  );
}

function Head({ app, member, mine }) {
  const input = useRef(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(photo) {
    setBusy(true);
    const r = await app.session.call("wgl_set_photo", { photo });
    setErr(r.error || "");
    setBusy(false);
  }
  async function pick(e) {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try { await save(await shrink(f)); } catch (x) { setErr("Dieses Bild kann nicht gelesen werden. Nimm am besten ein normales Foto (JPG oder PNG)."); }
  }
  return (
    <Card>
      <Row gap={16} style={{ flexWrap: "nowrap" }}>
        <Avatar m={member} size={88} />
        <div className="wl-grow">
          <h1 className="fb-display" style={{ margin: 0, fontSize: 25, overflowWrap: "anywhere" }}>{member.name}</h1>
          <div style={{ fontSize: 14, margin: "3px 0 8px" }}>Kundennummer <strong>{member.number}</strong></div>
          <span style={badgeStyle}>{ROLES[member.role]}</span>
        </div>
      </Row>
      {mine && (
        <Row style={{ marginTop: 14 }}>
          <input ref={input} type="file" accept="image/*" hidden onChange={pick} aria-label="Foto auswählen" />
          <Btn small disabled={busy} onClick={() => input.current.click()} style={{ minHeight: 38 }}><Camera size={15} /> {busy ? "Lädt hoch …" : member.photo ? "Foto ändern" : "Foto hochladen"}</Btn>
          {member.photo && <ArmButton armedLabel="Wirklich entfernen?" onConfirm={() => save(null)}>Foto entfernen</ArmButton>}
        </Row>
      )}
      {err && <p role="alert" style={{ margin: "10px 0 0", color: "#9A3A25", fontSize: 14 }}>{err}</p>}
    </Card>
  );
}

function Scoreboard({ app, member }) {
  const [days, setDays] = useState(30);
  const rows = scoreboard(app.data.members, app.data.completions, days);
  const max = Math.max(1, ...rows.map((r) => r.points));
  const open = rows.reduce((s, r) => s + r.open, 0);
  return (
    <Card title="Scoreboard" icon={<Trophy size={18} color="#B8862B" />}>
      <div className="wl-seg light">
        <button type="button" className={days === 30 ? "on" : ""} onClick={() => setDays(30)}>Letzte 30 Tage</button>
        <button type="button" className={days === null ? "on" : ""} onClick={() => setDays(null)}>Gesamt</button>
      </div>
      {rows.map((r, i) => (
        <div key={r.member.id} className="wl-line" style={r.member.id === member.id ? { background: "#F3E7C9", margin: "0 -8px", padding: "9px 8px", borderRadius: 8 } : undefined}>
          <strong style={{ width: 18 }}>{i + 1}.</strong><Avatar m={r.member} size={32} />
          <div className="wl-grow">
            <Row style={{ justifyContent: "space-between", flexWrap: "nowrap" }}><strong>{r.member.name}</strong><strong style={{ whiteSpace: "nowrap" }}>{r.points} {r.points === 1 ? "Punkt" : "Punkte"}</strong></Row>
            <div className="wl-bar"><i style={{ width: `${(r.points / max) * 100}%` }} /></div>
            <div className="wl-muted" style={{ marginTop: 3 }}>{r.count === 1 ? "1 Aufgabe" : `${r.count} Aufgaben`} erledigt</div>
          </div>
        </div>
      ))}
      <p className="wl-muted" style={{ margin: "10px 0 0" }}>
        Punkte gehen immer von 1 bis 10{app.scale === "grade" ? ", Note 1 zählt 10 Punkte" : ""}.
        {open > 0 && ` ${open === 1 ? "Eine erledigte Aufgabe zählt" : `${open} erledigte Aufgaben zählen`} noch nicht mit, weil der Wert noch nicht bestätigt ist.`}
      </p>
    </Card>
  );
}

function DoneTasks({ app, member }) {
  const [limit, setLimit] = useState(8);
  const own = app.data.completions.filter((c) => c.by === member.id).sort((a, b) => b.ts - a.ts);
  const top = topTasks(app.data.completions, member.id);
  return (
    <Card title="Erledigte Aufgaben">
      {!own.length && <p className="wl-muted" style={{ margin: 0 }}>Noch keine Aufgabe erledigt.</p>}
      {top.length > 0 && (
        <>
          <div className="wl-muted" style={{ marginBottom: 6 }}>Am häufigsten</div>
          <Row gap={6} style={{ marginBottom: 12 }}>{top.map(([n, c]) => <span key={n} style={badgeStyle}>{c}× {n}</span>)}</Row>
        </>
      )}
      {own.slice(0, limit).map((c) => (
        <div key={c.id} className="wl-line">
          <Check size={16} color="#4A6B4F" style={{ flexShrink: 0 }} />
          <span className="wl-grow"><strong>{c.name}</strong><br /><span className="wl-muted">{fmtDateTime(c.ts)}</span></span>
          <span className="wl-muted">{c.value ? valueText(c.value, app.scale) : "Wert offen"}</span>
        </div>
      ))}
      {own.length > limit && <Btn small style={{ marginTop: 8 }} onClick={() => setLimit(limit + 20)}>Mehr anzeigen</Btn>}
    </Card>
  );
}

function Account({ app }) {
  const { info, session } = app;
  const { me } = info;
  const [email, setEmail] = useState(me.email || "");
  const [oldPin, setOldPin] = useState("");
  const [pin, setPin] = useState("");
  const [no, setNo] = useState("");
  const [msg, setMsg] = useState({});
  const [part, setPart] = useState(null);
  useEffect(() => { setEmail(me.email || ""); }, [me.email]);
  async function run(key, fn, args, done) {
    const r = await session.call(fn, args);
    setMsg({ key, text: r.error || done, bad: !!r.error });
    if (!r.error && key !== "email") { setPart(null); setOldPin(""); setPin(""); }
  }
  const note = (key) => msg.key === key && <p role="status" style={{ margin: "8px 0 0", fontSize: 14, color: msg.bad ? "#9A3A25" : "#3B5A3F" }}>{msg.text}</p>;
  return (
    <Card title="Mein Konto" icon={<Settings size={18} />}>
      <Col>
        <Field label="E-Mail" hint="(freiwillig)">
          <Row style={{ flexWrap: "nowrap" }}>
            <input type="email" value={email} autoComplete="email" aria-label="E-Mail" disabled={!!info.via} placeholder="Keine eingetragen" onChange={(e) => setEmail(e.target.value)} style={inputStyle} />
            <Btn small disabled={email.trim() === (me.email || "") || !!info.via} onClick={() => run("email", "wgl_set_email", { email }, "Gespeichert.")} style={{ minHeight: 40 }}>Speichern</Btn>
          </Row>
          {me.email && <p className="wl-muted" style={{ margin: "6px 0 0", display: "flex", gap: 5, alignItems: "center" }}>{me.emailVerified ? <><BadgeCheck size={15} color="#4A6B4F" /> Bestätigt</> : "Noch nicht bestätigt"}</p>}
          {note("email")}
        </Field>
        {!info.via && (
          <Row>
            <Btn small style={{ minHeight: 38 }} onClick={() => { setMsg({}); setPart(part === "pin" ? null : "pin"); }}>PIN ändern</Btn>
            {!me.noChosen && <Btn small style={{ minHeight: 38 }} onClick={() => { setMsg({}); setPart(part === "no" ? null : "no"); }}>Eigene Nummer aussuchen</Btn>}
          </Row>
        )}
        {part === "pin" && (
          <Col gap={10}>
            <Field label="Alte PIN"><PinInput value={oldPin} onChange={setOldPin} label="Alte PIN" /></Field>
            <Field label="Neue PIN"><PinInput value={pin} onChange={setPin} label="Neue PIN" autoComplete="new-password" /></Field>
            <Btn kind="primary" disabled={oldPin.length < 4 || pin.length < 4} onClick={() => run("pin", "wgl_set_pin", { old_pin: oldPin, new_pin: pin }, "Deine PIN ist geändert.")}>PIN speichern</Btn>
          </Col>
        )}
        {part === "no" && (
          <Field label="Deine Nummer" hint="(geht nur ein einziges Mal)">
            <Row style={{ flexWrap: "nowrap" }}>
              <strong>{info.group.number}-</strong>
              <input value={no} inputMode="numeric" aria-label="Eigene Nummer" placeholder="1 bis 9999" onChange={(e) => setNo(e.target.value.replace(/\D/g, "").slice(0, 4))} style={inputStyle} />
              <Btn kind="primary" disabled={!Number(no)} onClick={() => run("no", "wgl_choose_number", { no: Number(no) }, "Deine neue Nummer gilt ab sofort, auch beim Anmelden.")}>Festlegen</Btn>
            </Row>
          </Field>
        )}
        {note("pin")}{note("no")}
        <Btn onClick={session.logout}><LogOut size={15} /> {info.via ? "Zugang über den Watcher beenden" : "Abmelden"}</Btn>
      </Col>
    </Card>
  );
}

function PermRows({ app, member }) {
  return PERMS.map(({ key, label }) => {
    const on = member ? canDo(app.data, member, key) : app.data.settings.perms[key] !== false;
    return <div key={key} className="wl-line"><span className="wl-grow">{label}</span><Switch on={on} label={label} onChange={(v) => app.setPerm(member?.id || null, key, v)} /></div>;
  });
}

function MemberSettings({ app, member }) {
  const roles = Object.entries(ROLES);
  return (
    <Card title="Verwalten" icon={<Settings size={18} />}>
      <div className="wl-seg light">
        {roles.map(([r, label]) => (
          <button key={r} type="button" className={member.role === r ? "on" : ""} onClick={() => member.role !== r && app.admin("role", member.id, r, `hat ${member.name} zu „${label}“ gemacht`)}>{label}</button>
        ))}
      </div>
      {member.role === "user" && <><p className="wl-muted" style={{ margin: "0 0 4px" }}>Was {member.name} darf:</p><PermRows app={app} member={member} /></>}
      {member.role === "visitor" && <p className="wl-muted" style={{ margin: 0 }}>Besucher sehen alles, können aber nichts ändern und nicht abstimmen.</p>}
      <div style={{ marginTop: 12 }}><ArmButton armedLabel="Wirklich entfernen?" onConfirm={() => app.removeMember(member.id)}>Aus der WG entfernen</ArmButton></div>
    </Card>
  );
}

function WgSettings({ app }) {
  const { info } = app;
  const [copied, setCopied] = useState(false);
  const [perms, setPerms] = useState(false);
  const link = `${window.location.origin}${window.location.pathname}#einladung=${info.group.invite}`;
  async function share() {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "WG-Life", text: `Komm in unsere WG „${info.group.name}“ bei WG-Life`, url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 3000); }
    } catch (e) {}
  }
  return (
    <Card title="WG-Einstellungen" icon={<Settings size={18} />}>
      <Col>
        <Field label="Einladungslink">
          <input readOnly value={link} aria-label="Einladungslink" onFocus={(e) => e.target.select()} style={inputStyle} />
          <Row style={{ marginTop: 8 }}>
            <Btn small kind="primary" style={{ minHeight: 38 }} onClick={share}><Copy size={14} /> {copied ? "Kopiert" : "Link teilen"}</Btn>
            <ArmButton armedLabel="Alten Link ungültig machen?" onConfirm={() => app.admin("invite", null, null, "hat den Einladungslink erneuert")}><RefreshCw size={13} /> Neuer Link</ArmButton>
          </Row>
          <p className="wl-muted" style={{ margin: "8px 0 0" }}>Gib den Link nur an Leute weiter, die in die WG sollen.</p>
        </Field>
        <Field label="Punktesystem">
          <div className="wl-seg light">
            {Object.entries(SCALES).map(([k, s]) => <button key={k} type="button" className={app.scale === k ? "on" : ""} onClick={() => app.scale !== k && app.admin("scale", null, k, `hat das Punktesystem auf „${s.label}“ gestellt`)}>{s.label}</button>)}
          </div>
          <p className="wl-muted" style={{ margin: 0 }}>Beim Umstellen werden alle Werte umgerechnet.</p>
        </Field>
        <div>
          <Btn small style={{ minHeight: 38 }} aria-expanded={perms} onClick={() => setPerms(!perms)}>Rechte für alle {perms ? "ausblenden" : "anzeigen"}</Btn>
          {perms && <div style={{ marginTop: 8 }}><PermRows app={app} /></div>}
        </div>
      </Col>
    </Card>
  );
}
