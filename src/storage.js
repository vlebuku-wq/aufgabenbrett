// Ersetzt das "window.storage" aus Claude durch Supabase.
//  - shared = true  -> gemeinsame Daten der WG (Tabelle "kv" in Supabase)
//  - shared = false -> persönlich auf diesem Gerät (localStorage), z. B. "wer bin ich"
// Ohne Supabase-Zugangsdaten (lokales Testen) wird alles im Browser gespeichert.

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY_ = import.meta.env.VITE_SUPABASE_ANON_KEY;
const useSupabase = !!(URL_ && KEY_);

const headers = {
  apikey: KEY_ || "",
  "Content-Type": "application/json",
};

async function remoteGet(key) {
  const r = await fetch(`${URL_}/rest/v1/kv?key=eq.${encodeURIComponent(key)}&select=value`, { headers });
  if (!r.ok) throw new Error("Supabase-Fehler " + r.status);
  const rows = await r.json();
  if (!rows.length) throw new Error("not found"); // so erwartet es die App beim ersten Start
  return { key, value: rows[0].value };
}

async function remoteSet(key, value) {
  const r = await fetch(`${URL_}/rest/v1/kv?on_conflict=key`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error("Supabase-Fehler " + r.status);
  return { key, value };
}

async function remoteDelete(key) {
  const r = await fetch(`${URL_}/rest/v1/kv?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", headers });
  if (!r.ok) throw new Error("Supabase-Fehler " + r.status);
  return { key, deleted: true };
}

const local = {
  get: async (key) => {
    const v = window.localStorage.getItem("ab:" + key);
    if (v === null) throw new Error("not found");
    return { key, value: v };
  },
  set: async (key, value) => { window.localStorage.setItem("ab:" + key, value); return { key, value }; },
  delete: async (key) => { window.localStorage.removeItem("ab:" + key); return { key, deleted: true }; },
};

window.storage = {
  get: (key, shared) => (shared && useSupabase ? remoteGet(key) : local.get(key)),
  set: (key, value, shared) => (shared && useSupabase ? remoteSet(key, value) : local.set(key, value)),
  delete: (key, shared) => (shared && useSupabase ? remoteDelete(key) : local.delete(key)),
};
