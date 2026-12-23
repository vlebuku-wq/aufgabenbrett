import { useState, useEffect, useRef, useMemo } from "react";
import { rpc, tokens, rememberNumber } from "./api.js";
import { normalize, uid, toISODate } from "./logic.js";
import { settleVotes } from "./points.js";
import { applyRecurring, hasDueRecurring } from "./recurring.js";

// Liest Codes aus Links (#einladung=… oder #anmelden=…) und entfernt sie aus der Adresszeile.
function readLink() {
  const p = new URLSearchParams(window.location.hash.slice(1));
  const link = { invite: p.get("einladung"), redeem: p.get("anmelden") };
  if (link.invite || link.redeem) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return link;
}

const strip = ({ members, rev, ...doc }) => doc;

// Anmeldung, Laden, regelmäßiges Abgleichen und sicheres Speichern
export function useSession() {
  const [data, setData] = useState(() => normalize());
  const [info, setInfo] = useState(null); // { me, group, via }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [invite, setInvite] = useState(null);
  const [startTab, setStartTab] = useState(null);
  const dataRef = useRef(data);
  const infoRef = useRef(null);
  const docRef = useRef({ rev: -1, doc: normalize() });
  const photosRef = useRef({ key: "", map: {} });
  const queueRef = useRef(Promise.resolve());

  function show(doc, members) {
    const next = { ...doc, members };
    dataRef.current = next;
    setData(next);
  }
  function forget(msg) {
    tokens.clear();
    infoRef.current = null;
    docRef.current = { rev: -1, doc: normalize() };
    photosRef.current = { key: "", map: {} };
    setInfo(null);
    setNotice(msg || null);
    show(normalize(), []);
  }

  async function sync() {
    const token = tokens.get();
    if (!token) return { error: "Bitte melde dich neu an.", auth: true };
    const st = await rpc("wgl_state", { token, known_rev: docRef.current.rev });
    if (tokens.get() !== token) return { error: "Bitte versuch es noch einmal." };
    if (st.error) {
      if (st.auth) forget("Bitte melde dich neu an.");
      return st;
    }
    // Eine ältere Antwort darf einen neueren Stand nicht überschreiben
    if (st.rev < docRef.current.rev) return {};
    if (st.doc) docRef.current = { rev: st.rev, doc: normalize(st.doc) };
    const key = st.members.map((m) => `${m.id}:${m.photoRev}`).join(",");
    if (key !== photosRef.current.key) {
      const map = st.members.some((m) => m.photoRev > 0) ? await rpc("wgl_photos", { token }) : {};
      if (!map.error) photosRef.current = { key, map };
    }
    const members = st.members.map((m) => ({ ...m, isAdmin: m.role === "admin", photo: photosRef.current.map[m.id] || null }));
    infoRef.current = { me: st.me, group: st.group, via: st.via };
    setInfo(infoRef.current);
    if (!st.via) rememberNumber(st.members.find((m) => m.id === st.me.id).number);
    show(docRef.current.doc, members);
    return {};
  }

  // Holt vor jeder Änderung den neuesten Stand, wendet die Änderung darauf an und speichert.
  // Hat jemand anderes gleichzeitig gespeichert, wird es mit dem neuen Stand wiederholt.
  function commit(mutator, logText) {
    const run = async () => {
      setSaving(true);
      try {
        for (let attempt = 0; attempt < 5; attempt++) {
          const st = await sync();
          if (st.error) { setError(st.error); return false; }
          const base = dataRef.current;
          const meId = infoRef.current.me.id;
          const actor = base.members.find((m) => m.id === meId);
          if (actor.role === "visitor") { setError("Als Besucher kannst du alles ansehen, aber nichts ändern."); return false; }
          let next = mutator(base);
          if (!next || next === base) return false;
          const text = typeof logText === "function" ? logText(base, next) : logText;
          next = settleVotes(next, base.members, infoRef.current.group.scale);
          const via = infoRef.current.via;
          const final = {
            ...next,
            history: (text ? [{ id: uid(), ts: Date.now(), by: actor.id, byName: actor.name, ...(via ? { via } : {}), text }, ...next.history] : next.history).slice(0, 400),
            requests: next.requests.filter((r) => r.status === "open" || Date.now() - (r.resolvedAt || 0) < 14 * 86400000),
          };
          show(final, base.members);
          const res = await rpc("wgl_save", { token: tokens.get(), base_rev: docRef.current.rev, doc: strip(final) });
          if (res.conflict) continue;
          if (res.error) {
            show(docRef.current.doc, base.members);
            setError(`${res.error} Die Änderung wurde nicht gespeichert.`);
            return false;
          }
          docRef.current = { rev: res.rev, doc: normalize(strip(final)) };
          setError(null);
          return true;
        }
        show(docRef.current.doc, dataRef.current.members);
        setError("Gerade speichern mehrere Personen gleichzeitig. Versuch es bitte noch einmal.");
        return false;
      } finally { setSaving(false); }
    };
    const p = queueRef.current.then(run, run);
    queueRef.current = p.catch(() => {});
    return p;
  }

  // Aufruf, der etwas außerhalb des WG-Dokuments ändert (Foto, PIN, Rolle …)
  async function call(fn, args = {}) {
    const res = await rpc(fn, { token: tokens.get(), ...args });
    if (!res.error) await refresh();
    return res;
  }
  // Abgleich läuft in derselben Warteschlange wie das Speichern
  function refresh() {
    const run = async () => {
      const st = await sync();
      if (st.error && !st.auth) setError(st.offline ? "Keine Verbindung. Die Anzeige ist vielleicht nicht aktuell." : st.error);
      else if (!st.error) setError((e) => (e?.startsWith("Keine Verbindung") ? null : e));
      return st;
    };
    const p = queueRef.current.then(run, run);
    queueRef.current = p.catch(() => {});
    return p;
  }
  function bookDue() {
    const today = toISODate(new Date());
    const me = dataRef.current.members.find((m) => m.id === infoRef.current?.me.id);
    if (me && me.role !== "visitor" && hasDueRecurring(dataRef.current, today)) commit((d) => applyRecurring(d, today));
  }

  async function enter(token, via) {
    docRef.current = { rev: -1, doc: normalize() };
    tokens.set(token, via);
    setInvite(null);
    setNotice(null);
    await refresh();
    bookDue();
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      const link = readLink();
      if (link.redeem) {
        const r = await rpc("wgl_redeem", { code: link.redeem });
        if (r.token) { await enter(r.token, true); setStartTab("profil"); } else setNotice(r.error);
      } else if (tokens.get()) { await refresh(); bookDue(); }
      if (!alive) return;
      if (link.invite && !infoRef.current) setInvite(link.invite);
      setLoading(false);
    })();
    const tick = async () => { if (!document.hidden && tokens.get()) { await refresh(); bookDue(); } };
    const t = setInterval(tick, 15000);
    const onHash = () => { if (/einladung=|anmelden=/.test(window.location.hash)) window.location.reload(); };
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("hashchange", onHash);
    return () => { alive = false; clearInterval(t); document.removeEventListener("visibilitychange", tick); window.removeEventListener("hashchange", onHash); };
  }, []);

  async function logout() {
    const token = tokens.get();
    forget();
    if (token) await rpc("wgl_logout", { token });
  }

  const byId = useMemo(() => Object.fromEntries(data.members.map((m) => [m.id, m])), [data.members]);
  return { data, dataRef, info, infoRef, byId, me: info ? byId[info.me.id] || null : null, loading, saving, error, setError, notice, invite, setInvite, startTab, commit, call, refresh, enter, logout };
}
