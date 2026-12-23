// Startet eine lokale Test-Datenbank (PGlite) mit demselben SQL wie in Supabase.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";

const sql = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

export async function startDb(kv) {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec("create role anon; create role authenticated; create schema extensions;");
  await db.exec(sql("supabase.sql"));
  await db.exec(sql("supabase/wg-life.sql"));
  if (kv) {
    await db.query("insert into public.kv (key, value) values ('aufgabenbrett-data-v1', $1)", [JSON.stringify(kv)]);
    await db.exec(sql("supabase/import-aufgabenbrett.sql"));
  }
  // Ruft eine Funktion so auf, wie es die App über die API tut (Rolle anon).
  let chain = Promise.resolve();
  const rpc = (fn, args = {}) => {
    const run = async () => {
      if (!/^[a-z_]+$/.test(fn)) throw new Error("Ungültiger Name");
      const keys = Object.keys(args);
      const params = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
      await db.exec("set role anon");
      try {
        const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, params);
        return r.rows[0].r;
      } finally { await db.exec("reset role"); }
    };
    const p = chain.then(run);
    chain = p.catch(() => {});
    return p;
  };
  return { db, rpc };
}

export const sampleKv = {
  rev: 5, settings: { selfSignup: true, perms: {} },
  members: [
    { id: "alt1", name: "Alex", color: "#B14B33", pinHash: "h1", isAdmin: true },
    { id: "alt2", name: "Kim", color: "#3B4A3A", pinHash: "h2" },
  ],
  tasks: [
    { id: "t1", name: "Boden wischen", description: "", checklist: [], mode: "rotation", fixedMemberId: "", rotationMemberIds: [], intervalDays: 2, dueDate: null,
      cycleState: { 0: { done: true, doneAt: new Date(Date.now() - 3 * 86400000).toISOString(), doneBy: "alt2" } }, rotationOffset: 0,
      rotationStartDate: new Date(Date.now() - 3 * 86400000).toISOString(), createdBy: "alt1" },
  ],
  events: [], payments: [], history: [], requests: [], posts: [], investments: [],
  inventory: [{ id: "i1", kind: "product", name: "Spülmittel", category: "Putzmittel", have: 1, soll: 2, unit: "", note: "" }],
  eventCats: ["Müll"], invCats: ["Putzmittel"],
};
