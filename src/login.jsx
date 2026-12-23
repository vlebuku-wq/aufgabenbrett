import React, { useState, useEffect } from "react";
import { Check, UserRound, Plus } from "lucide-react";
import { rpc, readLast } from "./api.js";
import { Avatar, Btn, Col, Field, Row, inputStyle, enterToSubmit } from "./ui.jsx";

const digits = (s, n) => s.replace(/\D/g, "").slice(0, n);

export function PinInput({ value, onChange, label = "PIN", onEnter, autoComplete = "current-password" }) {
  return (
    <input type="password" inputMode="numeric" autoComplete={autoComplete} aria-label={label} placeholder="4 bis 8 Ziffern" value={value}
      onChange={(e) => onChange(digits(e.target.value, 8))} onKeyDown={onEnter ? enterToSubmit(onEnter) : undefined} style={inputStyle} />
  );
}

export function LoginScreen({ session }) {
  const { loading, notice, invite, setInvite } = session;
  return (
    <div style={{ maxWidth: 400, margin: "0 auto", paddingTop: "max(48px, 9vh)" }}>
      <h1 className="fb-display" style={{ color: "#FAF6EE", fontSize: 40, margin: "0 0 4px", textAlign: "center", textShadow: "0 2px 6px rgba(0,0,0,.25)" }}>WG-Life</h1>
      <p style={{ color: "#FAF6EE", textAlign: "center", margin: "0 0 24px", fontSize: 15 }}>Alles für eure WG an einem Ort</p>
      <div className="fb-card" style={{ padding: 20 }}>
        {notice && <p role="alert" style={{ margin: "0 0 14px", fontSize: 14, color: "#8a6a1f", background: "#F3E7C9", padding: "9px 12px", borderRadius: 8 }}>{notice}</p>}
        {loading ? <p style={{ margin: 0, textAlign: "center" }}>Lädt …</p>
          : invite ? <Join code={invite} session={session} onLogin={() => setInvite(null)} /> : <Login session={session} />}
      </div>
    </div>
  );
}

const ErrorText = ({ children }) => (children ? <p role="alert" style={{ margin: 0, color: "#9A3A25", fontSize: 14, fontWeight: 600 }}>{children}</p> : null);

function Login({ session }) {
  const [last] = useState(() => readLast().split("-"));
  const [wg, setWg] = useState(last[0] || "");
  const [no, setNo] = useState(last[1] || "");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = wg.length >= 3 && no && pin.length >= 4;
  async function go() {
    if (!ok || busy) return;
    setBusy(true); setErr("");
    const r = await rpc("wgl_login", { number: `${wg}-${no}`, pin });
    if (r.token) await session.enter(r.token); else { setErr(r.error); setPin(""); }
    setBusy(false);
  }
  return (
    <Col>
      <Field label="Kundennummer">
        <Row style={{ flexWrap: "nowrap" }}>
          <input value={wg} inputMode="numeric" aria-label="Nummer der WG" placeholder="100" style={inputStyle} onChange={(e) => setWg(digits(e.target.value, 9))} />
          <strong>-</strong>
          <input value={no} inputMode="numeric" aria-label="Deine Nummer" placeholder="1" style={inputStyle} onChange={(e) => setNo(digits(e.target.value, 4))} />
        </Row>
      </Field>
      <Field label="PIN"><PinInput value={pin} onChange={setPin} onEnter={go} /></Field>
      <ErrorText>{err}</ErrorText>
      <Btn kind="primary" disabled={!ok || busy} onClick={go} style={{ minHeight: 46 }}>{busy ? "Einen Moment …" : "Anmelden"}</Btn>
      <p className="wl-muted" style={{ margin: 0 }}>Noch kein Konto? Öffne den Einladungslink eurer WG. PIN vergessen? Dann kann sie im Watcher zurückgesetzt werden.</p>
    </Col>
  );
}

function Join({ code, session, onLogin }) {
  const [info, setInfo] = useState(null);
  const [who, setWho] = useState(null); // Mitglied aus dem Aufgabenbrett oder "new"
  const [name, setName] = useState("");
  const [own, setOwn] = useState(null);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { rpc("wgl_invite_info", { code }).then((r) => { setInfo(r); if (!r.error && !r.open.length) setWho("new"); }); }, [code]);

  if (!info) return <p style={{ margin: 0, textAlign: "center" }}>Lädt …</p>;
  if (info.error) return <Col><ErrorText>{info.error}</ErrorText><Btn onClick={onLogin}>Zur Anmeldung</Btn></Col>;
  const isNew = who === "new";
  const ok = who && (!isNew || name.trim()) && pin.length >= 4 && pin === pin2 && !(isNew && own !== null && !Number(own));
  async function go() {
    if (!ok || busy) return;
    setBusy(true); setErr("");
    const r = await rpc("wgl_join", { code, member_id: isNew ? null : who.id, name: isNew ? name.trim() : null, pin, person_no: isNew && own !== null ? Number(own) : null });
    if (r.token) await session.enter(r.token); else setErr(r.error);
    setBusy(false);
  }
  return (
    <Col>
      <div>
        <h2 className="fb-display" style={{ margin: 0, fontSize: 21 }}>Willkommen bei „{info.name}“</h2>
        <p className="wl-muted" style={{ margin: "4px 0 0" }}>Eure WG hat die Kundennummer {info.number}.</p>
      </div>
      {!who && (
        <Field label="Wer bist du?">
          <Col gap={8}>
            {info.open.map((m) => (
              <Btn key={m.id} onClick={() => setWho(m)} style={{ justifyContent: "flex-start", minHeight: 48 }}><Avatar m={m} size={28} /> Ich bin {m.name}</Btn>
            ))}
            <Btn onClick={() => setWho("new")} style={{ justifyContent: "flex-start", minHeight: 48 }}><Plus size={18} /> Ich bin neu hier</Btn>
          </Col>
        </Field>
      )}
      {who && !isNew && <Row><Avatar m={who} size={32} /><strong>{who.name}</strong><Btn small kind="link" onClick={() => setWho(null)}>Das bin ich nicht</Btn></Row>}
      {isNew && (
        <>
          <Field label="Dein Name"><input value={name} maxLength={40} autoComplete="given-name" aria-label="Dein Name" onChange={(e) => setName(e.target.value)} style={inputStyle} /></Field>
          <Field label="Deine Kundennummer">
            {own === null ? (
              <Row><strong>{info.number}-{info.nextNo}</strong><Btn small kind="link" onClick={() => setOwn("")}>Selbst aussuchen</Btn></Row>
            ) : (
              <>
                <Row style={{ flexWrap: "nowrap" }}><strong>{info.number}-</strong><input value={own} inputMode="numeric" aria-label="Eigene Nummer" placeholder="1 bis 9999" onChange={(e) => setOwn(digits(e.target.value, 4))} style={inputStyle} /></Row>
                <p className="wl-muted" style={{ margin: "6px 0 0" }}>Du kannst sie nur einmal aussuchen. <button type="button" className="wl-plain" style={{ textDecoration: "underline" }} onClick={() => setOwn(null)}>Doch die nächste freie nehmen</button></p>
              </>
            )}
          </Field>
        </>
      )}
      {who && (
        <>
          <Field label="Denk dir eine PIN aus"><PinInput value={pin} onChange={setPin} label="Neue PIN" autoComplete="new-password" /></Field>
          <Field label="PIN wiederholen"><PinInput value={pin2} onChange={setPin2} label="PIN wiederholen" autoComplete="new-password" onEnter={go} /></Field>
          {pin2.length >= pin.length && pin2 && pin !== pin2 && <ErrorText>Die beiden PINs sind nicht gleich.</ErrorText>}
          <ErrorText>{err}</ErrorText>
          <Btn kind="primary" disabled={!ok || busy} onClick={go} style={{ minHeight: 46 }}><Check size={16} /> {busy ? "Einen Moment …" : "Loslegen"}</Btn>
          <p className="wl-muted" style={{ margin: 0 }}>Eine E-Mail-Adresse brauchst du nicht. Du kannst sie später im Profil eintragen.</p>
        </>
      )}
      <Btn small kind="link" onClick={onLogin}><UserRound size={13} /> Ich habe schon ein Konto</Btn>
    </Col>
  );
}
