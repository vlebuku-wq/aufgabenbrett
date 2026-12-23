// Zugriff auf die Datenbank. Alles läuft über geprüfte Funktionen, siehe supabase/wg-life.sql.
const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY;

export async function rpc(fn, args = {}) {
  let r;
  try {
    r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, {
      method: "POST", headers: { apikey: KEY_, "Content-Type": "application/json" }, body: JSON.stringify(args),
    });
  } catch (e) {
    return { error: "Keine Verbindung. Prüfe dein Internet.", offline: true };
  }
  if (!r.ok) return { error: "Der Server hat nicht richtig geantwortet. Versuch es gleich noch einmal.", offline: r.status >= 500 };
  return r.json();
}

// Eine Anmeldung aus dem Watcher gilt nur in diesem Tab und überschreibt die eigene nicht.
export const tokens = {
  get() { try { return sessionStorage.getItem("wgl-via") || localStorage.getItem("wgl-token"); } catch (e) { return null; } },
  set(t, via) { try { via ? sessionStorage.setItem("wgl-via", t) : localStorage.setItem("wgl-token", t); } catch (e) {} },
  clear() {
    try {
      if (sessionStorage.getItem("wgl-via")) sessionStorage.removeItem("wgl-via");
      else localStorage.removeItem("wgl-token");
    } catch (e) {}
  },
};

// Zuletzt benutzte Kundennummer, damit man sie bei der nächsten Anmeldung nicht suchen muss
export const readLast = () => { try { return localStorage.getItem("wgl-nummer") || ""; } catch (e) { return ""; } };
export const rememberNumber = (n) => { try { localStorage.setItem("wgl-nummer", n); } catch (e) {} };
