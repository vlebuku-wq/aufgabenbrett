import React, { useState, useEffect, useRef } from "react";
import { CalendarDays, ClipboardList, Wallet, History, House, Menu, Package, Shield, Eye, Users, ChevronRight } from "lucide-react";
import { MUELL_TERMINE, parseGermanDate, formatEUR, uid, toISODate, formatShortDate, getTaskView, PERMS, canDo, applyTaskEdit, assignTask, describeTaskChanges, requestValid, applyRequestToTasks } from "./logic.js";
import { valueText } from "./points.js";
import { applyRecurring } from "./recurring.js";
import { useSession } from "./session.js";
import { Avatar, Btn, Modal } from "./ui.jsx";
import { TaskForm, PostponeForm, RequestForm, EventForm, PaymentForm, InvestmentForm, PostForm, InventoryForm, RecurringForm } from "./forms.jsx";
import { TaskDetail, TasksTab, EventsTab, PaymentsTab, BoardTab, InventoryTab, HistoryTab } from "./tabs.jsx";
import { ProfileTab, ROLES } from "./profile.jsx";
import { LoginScreen } from "./login.jsx";
import "./app.css";

const TABS = [
  ["brett", House, "Schwarzes Brett"],
  ["aufgaben", ClipboardList, "Aufgaben"],
  ["termine", CalendarDays, "Termine"],
  ["zahlungen", Wallet, "Zahlungen"],
  ["bestand", Package, "Bestand"],
  ["verlauf", History, "Verlauf"],
];

export default function WgLife() {
  const session = useSession();
  const { data, dataRef, info, byId, me, loading, saving, error, setError, commit } = session;
  const [tab, setTab] = useState("brett");
  const [profileId, setProfileId] = useState(null);
  const [modal, setModal] = useState(null);
  const meRef = useRef(null);
  const meId = me?.id || null;
  meRef.current = meId;
  const scale = info?.group.scale || "ten";
  const nameOf = (id) => byId[id]?.name || "";

  useEffect(() => { if (session.startTab) setTab(session.startTab); }, [session.startTab]);
  useEffect(() => { window.scrollTo(0, 0); }, [tab, profileId]);
  useEffect(() => { if (!meId) { setModal(null); setProfileId(null); setTab("brett"); } }, [meId]);

  function openProfile(id) { setModal(null); setProfileId(id === meId ? null : id); setTab("profil"); }

  // ---- Rechte -------------------------------------------------------------
  function allow(key) {
    const d = dataRef.current;
    const m = d.members.find((x) => x.id === meRef.current);
    if (canDo(d, m, key)) return true;
    setError("Das ist für dein Profil gesperrt. Frag einen Admin.");
    setTimeout(() => setError(null), 4000);
    return false;
  }

  const isAdminIn = (d) => !!d.members.find((m) => m.id === meRef.current)?.isAdmin;

  // ---- Aufgaben ------------------------------------------------------------
  function saveTask(existingId, taskData, formDue, value) {
    if (!allow("tasks")) return;
    commit(
      (d) => {
        if (existingId) {
          if (!d.tasks.some((t) => t.id === existingId)) return null;
          return { ...d, tasks: d.tasks.map((t) => (t.id === existingId ? applyTaskEdit(t, taskData, formDue) : t)) };
        }
        const task = {
          id: uid(), ...taskData, dueDate: formDue, cycleState: {},
          rotationOffset: 0, rotationStartDate: new Date().toISOString(),
          createdBy: meRef.current,
          // Admins legen den Wert fest, bei allen anderen ist es die erste Stimme
          ...(value && isAdminIn(d) ? { value } : { votes: value ? { [meRef.current]: value } : {} }),
        };
        return { ...d, tasks: [task, ...d.tasks] };
      },
      (before, after) => {
        if (!existingId) return `hat die Aufgabe „${taskData.name}“ angelegt`;
        const a = before.tasks.find((t) => t.id === existingId);
        const b = after.tasks.find((t) => t.id === existingId);
        if (!a || !b) return null;
        const nm = (id) => before.members.find((m) => m.id === id)?.name || "";
        const ch = describeTaskChanges(a, b, nm);
        return `hat die Aufgabe „${a.name}“ geändert${ch.length ? `: ${ch.join(", ")}` : ""}`;
      }
    );
    setModal(null);
  }
  function removeTask(id) {
    if (!allow("tasksDelete")) return;
    commit(
      (d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id), requests: d.requests.filter((r) => r.taskId !== id && r.otherTaskId !== id) }),
      (d) => `hat die Aufgabe „${d.tasks.find((t) => t.id === id)?.name || ""}“ gelöscht`
    );
    setModal(null);
  }
  function updateTaskState(taskId, updater) {
    return (d) => ({
      ...d,
      tasks: d.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const view = getTaskView(t);
        const cs = { ...(t.cycleState || {}), [view.cycle]: updater({ ...view.state }, view) };
        Object.keys(cs).forEach((k) => { if (Number(k) < view.cycle - 3) delete cs[k]; });
        return { ...t, cycleState: cs };
      }),
    });
  }
  function toggleDone(taskId) {
    let nowDone = false;
    commit(
      (d) => {
        const task = d.tasks.find((t) => t.id === taskId);
        if (!task) return null;
        const st = getTaskView(task).state;
        nowDone = !st.done;
        const completionId = nowDone ? uid() : null;
        const next = updateTaskState(taskId, (x) => ({ ...x, done: nowDone, doneAt: nowDone ? new Date().toISOString() : null, doneBy: nowDone ? meRef.current : null, completionId }))(d);
        const completions = nowDone
          ? [{ id: completionId, taskId, name: task.name, by: meRef.current, ts: Date.now(), value: task.value || null }, ...d.completions]
          : d.completions.filter((c) => c.id !== st.completionId && !(st.completionId === undefined && c.taskId === taskId && c.ts === new Date(st.doneAt).getTime()));
        return { ...next, completions };
      },
      (d) => `hat „${d.tasks.find((t) => t.id === taskId)?.name || ""}“ ${nowDone ? "als erledigt markiert" : "wieder geöffnet"}`
    );
  }
  // Einmalige Aufgabe noch einmal starten. Das Erledigte bleibt in den Profilen gezählt.
  function newRound(taskId) {
    commit(
      (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === taskId ? { ...t, cycleState: {}, dueDate: null, rotationStartDate: new Date().toISOString() } : t)) }),
      (d) => `hat „${d.tasks.find((t) => t.id === taskId)?.name || ""}“ neu gestartet`
    );
  }
  // Wert einer Aufgabe: Admins setzen ihn direkt, alle anderen stimmen ab.
  function voteValue(taskId, v) {
    const val = { v, s: scale };
    let direct = false;
    commit(
      (d) => {
        direct = isAdminIn(d);
        return {
          ...d,
          tasks: d.tasks.map((t) => {
            if (t.id !== taskId) return t;
            if (direct) { const { votes, ...rest } = t; return { ...rest, value: val }; }
            return { ...t, votes: { ...(t.votes || {}), [meRef.current]: val } };
          }),
        };
      },
      (d) => {
        const name = d.tasks.find((t) => t.id === taskId)?.name || "";
        return direct ? `hat den Wert von „${name}“ auf ${valueText(val, scale)} festgelegt` : `hat für „${name}“ den Wert ${valueText(val, scale)} vorgeschlagen`;
      }
    );
  }
  function toggleCheckItem(taskId, itemId) {
    commit(
      updateTaskState(taskId, (st) => {
        const checked = { ...(st.checked || {}) };
        if (checked[itemId]) delete checked[itemId];
        else checked[itemId] = true;
        return { ...st, checked };
      })
      // Einzelne Haken kommen bewusst nicht in den Verlauf
    );
  }
  function resetChecklist(taskId) {
    commit(
      updateTaskState(taskId, (st) => ({ ...st, checked: {} })),
      (d) => `hat die Checkliste von „${d.tasks.find((t) => t.id === taskId)?.name || ""}“ zurückgesetzt`
    );
  }
  function savePostpone(taskId, date, comment) {
    commit(
      updateTaskState(taskId, (st, view) => {
        const ns = { ...st };
        const c = comment.trim().slice(0, 300);
        if (c) ns.comment = c; else delete ns.comment;
        if (date && date !== view.due) {
          const original = st.postponedFrom || view.due || null;
          if (original && date === original) { delete ns.dueDate; delete ns.postponedFrom; }
          else { ns.dueDate = date; if (original) ns.postponedFrom = original; }
        }
        return ns;
      }),
      (d) => {
        const t = d.tasks.find((x) => x.id === taskId);
        return `hat „${t?.name || ""}“ verschoben/kommentiert${date ? ` (jetzt ${formatShortDate(date)})` : ""}${comment.trim() ? `: „${comment.trim().slice(0, 60)}“` : ""}`;
      }
    );
    setModal(null);
  }
  function claimTask(taskId) {
    commit(
      (d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === taskId ? assignTask(t, meRef.current) : t)) }),
      (d) => `hat „${d.tasks.find((t) => t.id === taskId)?.name || ""}“ übernommen`
    );
  }

  // ---- Anfragen -------------------------------------------------------------
  function sendRequest(p) {
    commit(
      (d) => ({
        ...d,
        requests: [{ id: uid(), status: "open", requesterId: meRef.current, ts: Date.now(), ...p }, ...d.requests],
      }),
      (d) => {
        const t = d.tasks.find((x) => x.id === p.taskId);
        const nm = (id) => d.members.find((m) => m.id === id)?.name || "?";
        if (p.type === "handover") return `möchte „${t?.name}“ an ${nm(p.targetId)} abgeben (Anfrage)`;
        if (p.type === "takeover") return `möchte „${t?.name}“ von ${nm(p.targetId)} übernehmen (Anfrage)`;
        return `möchte „${t?.name}“ mit ${nm(p.targetId)} gegen „${d.tasks.find((x) => x.id === p.otherTaskId)?.name}“ tauschen (Anfrage)`;
      }
    );
    setModal(null);
  }
  function respondRequest(reqId, accept) {
    let outcome = "";
    commit(
      (d) => {
        const req = d.requests.find((r) => r.id === reqId);
        if (!req || req.status !== "open") return null;
        let tasks = d.tasks;
        let status = accept ? "accepted" : "declined";
        if (accept) {
          if (requestValid(req, d.tasks)) tasks = applyRequestToTasks(req, d.tasks);
          else status = "expired";
        }
        outcome = status;
        return { ...d, tasks, requests: d.requests.map((r) => (r.id === reqId ? { ...r, status, resolvedAt: Date.now() } : r)) };
      },
      (d) => {
        const req = d.requests.find((r) => r.id === reqId);
        if (!req) return null;
        const nm = (id) => d.members.find((m) => m.id === id)?.name || "?";
        const tn = d.tasks.find((t) => t.id === req.taskId)?.name || "?";
        if (outcome === "accepted") return `hat die Anfrage von ${nm(req.requesterId)} zu „${tn}“ angenommen`;
        if (outcome === "expired") return `Anfrage von ${nm(req.requesterId)} zu „${tn}“ ist nicht mehr gültig (Zuständigkeit hat sich geändert)`;
        return `hat die Anfrage von ${nm(req.requesterId)} zu „${tn}“ abgelehnt`;
      }
    );
  }
  function withdrawRequest(reqId) {
    commit(
      (d) => ({ ...d, requests: d.requests.map((r) => (r.id === reqId && r.status === "open" ? { ...r, status: "withdrawn", resolvedAt: Date.now() } : r)) }),
      "hat eine Anfrage zurückgezogen"
    );
  }

  // ---- Termine ----------------------------------------------------------------
  function saveEvent(id, ev) {
    if (!allow("events")) return;
    commit(
      (d) => ({
        ...d,
        events: id ? d.events.map((e) => (e.id === id ? { ...e, ...ev } : e)) : [...d.events, { id: uid(), ...ev }],
      }),
      `hat den Termin „${ev.title}“ ${id ? "geändert" : "angelegt"}`
    );
    setModal(null);
  }
  function removeEvent(id) {
    if (!allow("events")) return;
    commit(
      (d) => ({ ...d, events: d.events.filter((e) => e.id !== id) }),
      (d) => `hat den Termin „${d.events.find((e) => e.id === id)?.title || ""}“ gelöscht`
    );
  }
  function importMuell() {
    if (!allow("events")) return;
    let added = 0;
    commit(
      (d) => {
        added = 0;
        let events = [...d.events];
        Object.entries(MUELL_TERMINE).forEach(([title, list]) => {
          const isos = list.map(parseGermanDate);
          const idx = events.findIndex((e) => e.title === title && e.dates);
          if (idx >= 0) {
            const merged = [...new Set([...events[idx].dates, ...isos])].sort();
            added += merged.length - events[idx].dates.length;
            events[idx] = { ...events[idx], dates: merged, date: merged[0] };
          } else {
            const sorted = [...new Set(isos)].sort();
            added += sorted.length;
            events.push({ id: uid(), title, category: "Müll", dateMode: "dates", dates: sorted, date: sorted[0], endDate: null, notes: "", reminderDays: 0, recurring: false, recurrenceIntervalDays: null });
          }
        });
        if (!added) return null;
        return { ...d, events };
      },
      () => `hat den Müllkalender importiert (${added} neue Termine)`
    );
  }

  // ---- Zahlungen / Investitionen ------------------------------------------------
  function savePayment(id, p, investmentId) {
    if (!allow("payments")) return;
    commit(
      (d) => ({
        ...d,
        payments: id
          ? d.payments.map((x) => (x.id === id ? { ...x, ...p } : x))
          : [{ id: uid(), createdAt: Date.now(), ...p, ...(investmentId ? { investmentId } : {}) }, ...d.payments],
        investments: investmentId
          ? d.investments.map((i) => (i.id === investmentId ? { ...i, status: "bought" } : i))
          : d.investments,
      }),
      `hat die Ausgabe „${p.description}“ (${formatEUR(p.amount)}) ${id ? "geändert" : "erfasst"}`
    );
    setModal(null);
  }
  function removePayment(id) {
    if (!allow("payments")) return;
    commit(
      (d) => ({ ...d, payments: d.payments.filter((p) => p.id !== id) }),
      (d) => `hat die Ausgabe „${d.payments.find((p) => p.id === id)?.description || ""}“ gelöscht`
    );
  }
  function saveRecurring(id, v) {
    if (!allow("payments")) return;
    commit(
      (d) => ({ ...d, recurring: id ? d.recurring.map((r) => (r.id === id ? { ...r, ...v } : r)) : [...d.recurring, { id: uid(), ...v }] }),
      `hat die regelmäßige Zahlung „${v.description}“ (${formatEUR(v.amount)}) ${id ? "geändert" : "angelegt"}`
    ).then((ok) => ok && commit((d) => applyRecurring(d, toISODate(new Date()))));
    setModal(null);
  }
  function removeRecurring(id) {
    if (!allow("payments")) return;
    commit(
      (d) => ({ ...d, recurring: d.recurring.filter((r) => r.id !== id) }),
      (d) => `hat die regelmäßige Zahlung „${d.recurring.find((r) => r.id === id)?.description || ""}“ beendet`
    );
  }
  function addInvestment(v) {
    if (!allow("investments")) return;
    commit(
      (d) => ({
        ...d,
        investments: [{ id: uid(), ts: Date.now(), proposerId: meRef.current, status: "open", votes: { [meRef.current]: "yes" }, ...v }, ...d.investments],
      }),
      `hat eine Investition vorgeschlagen: „${v.title}“ (${formatEUR(v.amount)})`
    );
    setModal(null);
  }
  function voteInvestment(id, choice) {
    commit(
      (d) => ({
        ...d,
        investments: d.investments.map((i) => {
          if (i.id !== id || i.status !== "open") return i;
          const votes = { ...(i.votes || {}) };
          if (votes[meRef.current] === choice) delete votes[meRef.current];
          else votes[meRef.current] = choice;
          return { ...i, votes };
        }),
      }),
      (d) => `hat bei „${d.investments.find((i) => i.id === id)?.title || ""}“ mit ${choice === "yes" ? "Ja" : "Nein"} gestimmt`
    );
  }
  function decideInvestment(id, status) {
    commit(
      (d) => ({ ...d, investments: d.investments.map((i) => (i.id === id ? { ...i, status } : i)) }),
      (d) => `hat „${d.investments.find((i) => i.id === id)?.title || ""}“ ${status === "accepted" ? "beschlossen" : status === "rejected" ? "abgelehnt" : "wieder geöffnet"}`
    );
  }
  function removeInvestment(id) {
    commit(
      (d) => ({ ...d, investments: d.investments.filter((i) => i.id !== id) }),
      (d) => `hat den Investitionsvorschlag „${d.investments.find((i) => i.id === id)?.title || ""}“ gelöscht`
    );
  }

  // ---- Schwarzes Brett --------------------------------------------------------------
  function addPost(v) {
    if (!allow("board")) return;
    commit(
      (d) => ({ ...d, posts: [{ id: uid(), ts: Date.now(), authorId: meRef.current, votes: {}, comments: [], closed: false, ...v }, ...d.posts] }),
      `hat ${v.type === "poll" ? "eine Abstimmung" : "einen Vorschlag"} aufgehängt: „${v.title}“`
    );
    setModal(null);
  }
  function votePoll(postId, optionId) {
    commit((d) => ({
      ...d,
      posts: d.posts.map((p) => {
        if (p.id !== postId || p.type !== "poll" || p.closed || (p.deadline && p.deadline < toISODate(new Date()))) return p;
        const cur = p.votes?.[meRef.current] || [];
        let next;
        if (p.multi) next = cur.includes(optionId) ? cur.filter((x) => x !== optionId) : [...cur, optionId];
        else next = cur.includes(optionId) ? [] : [optionId];
        return { ...p, votes: { ...(p.votes || {}), [meRef.current]: next } };
      }),
    }),
    (d) => `hat bei „${d.posts.find((p) => p.id === postId)?.title || ""}“ abgestimmt`);
  }
  function voteIdea(postId, choice) {
    commit(
      (d) => ({
        ...d,
        posts: d.posts.map((p) => {
          if (p.id !== postId || p.type !== "idea") return p;
          const votes = { ...(p.votes || {}) };
          if (votes[meRef.current] === choice) delete votes[meRef.current];
          else votes[meRef.current] = choice;
          return { ...p, votes };
        }),
      }),
      (d) => `hat beim Vorschlag „${d.posts.find((p) => p.id === postId)?.title || ""}“ mit ${choice === "yes" ? "Dafür" : "Dagegen"} gestimmt`
    );
  }
  function closePost(postId, closed) {
    commit(
      (d) => ({ ...d, posts: d.posts.map((p) => (p.id === postId ? { ...p, closed } : p)) }),
      (d) => `hat „${d.posts.find((p) => p.id === postId)?.title || ""}“ ${closed ? "abgeschlossen" : "wieder geöffnet"}`
    );
  }
  function removePost(postId) {
    commit(
      (d) => ({ ...d, posts: d.posts.filter((p) => p.id !== postId) }),
      (d) => `hat „${d.posts.find((p) => p.id === postId)?.title || ""}“ vom Schwarzen Brett genommen`
    );
  }
  function addComment(postId, text) {
    const t = text.trim().slice(0, 300);
    if (!t) return;
    commit(
      (d) => ({
        ...d,
        posts: d.posts.map((p) => (p.id === postId ? { ...p, comments: [...(p.comments || []), { id: uid(), by: meRef.current, ts: Date.now(), text: t }] } : p)),
      }),
      (d) => `hat „${d.posts.find((p) => p.id === postId)?.title || ""}“ kommentiert`
    );
  }

  // ---- Bestand -----------------------------------------------------------------------------
  function saveItem(id, v) {
    if (!allow("inventory")) return;
    commit(
      (d) => ({
        ...d,
        inventory: id
          ? d.inventory.map((i) => (i.id === id ? { ...i, ...v } : i))
          : [{ id: uid(), ts: Date.now(), addedBy: meRef.current, ...v }, ...d.inventory],
      }),
      `hat „${v.name}“ im Bestand ${id ? "geändert" : "hinzugefügt"}`
    );
    setModal(null);
  }
  function setHave(id, value) {
    const n = Math.max(0, Number(value) || 0);
    commit(
      (d) => ({ ...d, inventory: d.inventory.map((i) => (i.id === id ? { ...i, have: n, ...(n >= Number(i.soll) ? { claimedBy: null, claimDate: null } : {}) } : i)) }),
      (d) => { const it = d.inventory.find((i) => i.id === id); return `hat den Bestand von „${it?.name || ""}“ auf ${n} gesetzt (Soll ${it?.soll})`; }
    );
  }
  function refillItem(id, amount, price) {
    const n = Math.max(0, Number(amount) || 0);
    if (!n) return;
    commit(
      (d) => ({
        ...d,
        inventory: d.inventory.map((i) => {
          if (i.id !== id) return i;
          const have = Number(i.have || 0) + n;
          return { ...i, have, ...(have >= Number(i.soll) ? { claimedBy: null, claimDate: null } : {}) };
        }),
        payments: d.inventory.find((i) => i.id === id)?.toKasse === false ? d.payments : [
          {
            id: uid(), createdAt: Date.now(), cat: "kasse", itemId: id, description: `${d.inventory.find((i) => i.id === id)?.name || "Einkauf"} (${n} ${d.inventory.find((i) => i.id === id)?.unit || "Stück"})`,
            amount: Math.max(0, Number(price) || 0), paidByMemberId: meRef.current, participantMemberIds: [], date: toISODate(new Date()),
          },
          ...d.payments,
        ],
      }),
      (before, d) => {
        const it = d.inventory.find((i) => i.id === id);
        return `hat ${n} ${it?.unit || "Stück"} „${it?.name || ""}“ gekauft (Bestand jetzt ${it?.have}, Soll ${it?.soll})`;
      }
    );
  }
  function claimItem(id, date) {
    commit(
      (d) => ({ ...d, inventory: d.inventory.map((i) => (i.id === id ? { ...i, claimedBy: meRef.current, claimDate: date || null } : i)) }),
      (d) => `besorgt „${d.inventory.find((i) => i.id === id)?.name || ""}“${date ? ` bis ${formatShortDate(date)}` : ""}`
    );
  }
  function unclaimItem(id) {
    commit(
      (d) => ({ ...d, inventory: d.inventory.map((i) => (i.id === id ? { ...i, claimedBy: null, claimDate: null } : i)) }),
      (d) => `besorgt „${d.inventory.find((i) => i.id === id)?.name || ""}“ doch nicht`
    );
  }
  function removeItem(id) {
    if (!allow("inventory")) return;
    commit(
      (d) => ({ ...d, inventory: d.inventory.filter((i) => i.id !== id) }),
      (d) => `hat „${d.inventory.find((i) => i.id === id)?.name || ""}“ aus dem Bestand entfernt`
    );
  }
  function addCat(kind, name) {
    if (!allow("categories")) return;
    const key = kind === "event" ? "eventCats" : "invCats";
    commit(
      (d) => (d[key].includes(name) ? null : { ...d, [key]: [...d[key], name] }),
      `hat die Kategorie „${name}“ für ${kind === "event" ? "Termine" : "den Bestand"} angelegt`
    );
  }
  function removeCat(kind, name) {
    if (!allow("categories")) return;
    const key = kind === "event" ? "eventCats" : "invCats";
    commit(
      (d) => ({ ...d, [key]: d[key].filter((c) => c !== name) }),
      `hat die Kategorie „${name}“ gelöscht`
    );
  }

  // ---- WG-Admin -----------------------------------------------------------------
  function setPerm(memberId, key, value) {
    const label = PERMS.find((x) => x.key === key)?.label || key;
    commit(
      (d) => {
        if (!isAdminIn(d)) return null;
        const { perms, memberPerms } = d.settings;
        if (!memberId) return { ...d, settings: { ...d.settings, perms: { ...perms, [key]: value } } };
        const own = { ...(memberPerms[memberId] || {}) };
        if (value === null) delete own[key]; else own[key] = value;
        return { ...d, settings: { ...d.settings, memberPerms: { ...memberPerms, [memberId]: own } } };
      },
      (d) => `hat „${label}“ für ${memberId ? d.members.find((m) => m.id === memberId)?.name || "?" : "alle"} ${value === null ? "auf Standard gesetzt" : value ? "freigegeben" : "gesperrt"}`
    );
  }
  async function admin(action, target, value, text) {
    const res = await session.call("wgl_admin", { action, target, value });
    if (res.error) setError(res.error);
    else await commit((d) => ({ ...d }), text);
    return res;
  }
  async function removeMember(id) {
    const name = nameOf(id);
    const res = await admin("remove", id, null, `hat ${name} aus der WG entfernt`);
    if (res.error) return;
    setProfileId(null);
    commit((d) => ({
      ...d,
      tasks: d.tasks.map((t) => ({
        ...t,
        mode: t.mode === "fixed" && t.fixedMemberId === id ? "open" : t.mode,
        fixedMemberId: t.fixedMemberId === id ? "" : t.fixedMemberId,
        rotationMemberIds: (t.rotationMemberIds || []).filter((x) => x !== id),
      })),
      requests: d.requests.filter((r) => r.requesterId !== id && r.targetId !== id),
    }));
  }

  // ---- Abgeleitete Zähler (Badges) -------------------------------------------------------------
  const today = toISODate(new Date());
  const incoming = data.requests.filter((r) => r.status === "open" && r.targetId === meId && requestValid(r, data.tasks));
  const canVote = me?.role !== "visitor";
  const openPolls = data.posts.filter((p) => canVote && p.type === "poll" && !p.closed && !(p.deadline && p.deadline < today) && !(p.votes?.[meId]?.length));
  const openInv = data.investments.filter((i) => canVote && i.status === "open" && !i.votes?.[meId]);
  const openValues = me && me.role !== "visitor" ? data.tasks.filter((t) => t.votes && !t.votes[meId]) : [];
  const badges = { aufgaben: incoming.length + openValues.length, brett: openPolls.length, zahlungen: openInv.length };

  const waiting = Object.entries(badges).reduce((n, [k, v]) => n + (k === tab ? 0 : v), 0);

  const app = {
    data, me, meId, byId, nameOf, modal, setModal, tab, setTab, badges, scale, info, session, openProfile,
    can: (key) => canDo(data, me, key), isAdmin: !!me?.isAdmin, readOnly: me?.role === "visitor",
    commit, saveTask, removeTask, toggleDone, newRound, voteValue, toggleCheckItem, resetChecklist, savePostpone, claimTask,
    sendRequest, respondRequest, withdrawRequest,
    saveEvent, removeEvent, importMuell,
    savePayment, removePayment, saveRecurring, removeRecurring, addInvestment, voteInvestment, decideInvestment, removeInvestment,
    addPost, votePoll, voteIdea, closePost, removePost, addComment,
    saveItem, setHave, refillItem, claimItem, unclaimItem, removeItem, addCat, removeCat,
    setPerm, admin, removeMember,
  };

  if (!me) return <div className="wl-app"><LoginScreen session={session} /></div>;

  return (
    <div className="wl-app wl-in">
      <header className="wl-header">
        <div className="wl-header-in">
          <div style={{ minWidth: 0 }}>
            <h1 className="fb-display">WG-Life</h1>
            <p>{saving ? "Speichert …" : `${info.group.name} · WG ${info.group.number}`}</p>
          </div>
          <div className="wl-head-btns">
            <button type="button" className="wl-pill" onClick={() => setModal({ type: "members" })}><Users size={17} /> Mitglieder</button>
            <button type="button" className="wl-me" onClick={() => openProfile(meId)} aria-label="Mein Profil" aria-current={tab === "profil" && !profileId ? "page" : undefined}><Avatar m={me} size={38} /></button>
          </div>
        </div>
      </header>

      <div className="wl-title">
        {tab !== "brett" && <button type="button" className="wl-square" onClick={() => setTab("brett")} aria-label="Zum Schwarzen Brett"><House size={22} /></button>}
        <h2 className="fb-display">{tab === "profil" ? (profileId ? nameOf(profileId) : "Mein Profil") : TABS.find((t) => t[0] === tab)[2]}</h2>
        <button type="button" className="wl-square" onClick={() => setModal({ type: "menu" })} aria-label="Menü" aria-haspopup="dialog">
          <Menu size={24} />{waiting > 0 && <b className="wl-badge">{waiting}</b>}
        </button>
      </div>

      <main className="wl-main">
        {info.via && (
          <div className="wl-banner" style={{ background: "#D9A441", color: "#2B2620" }}>
            <Shield size={16} />
            <span style={{ flex: 1 }}>Über den Watcher als <strong>{me.name}</strong> angemeldet. Änderungen stehen mit „{info.via}“ im Verlauf.</span>
            <Btn small kind="primary" onClick={session.logout}>Beenden</Btn>
          </div>
        )}
        {app.readOnly && <div className="wl-banner" style={{ background: "#DCE8EE", color: "#2f4753" }}><Eye size={16} /> Du bist als Besucher hier. Du kannst alles ansehen, aber nichts ändern.</div>}
        {error && (
          <div className="wl-banner" role="alert" style={{ background: "#9A3A25", color: "#FAF6EE" }}>
            <span style={{ flex: 1 }}>{error}</span>
            <Btn small kind="light" onClick={() => setError(null)}>OK</Btn>
          </div>
        )}
        {tab === "brett" && <BoardTab app={app} />}
        {tab === "aufgaben" && <TasksTab app={app} />}
        {tab === "termine" && <EventsTab app={app} />}
        {tab === "zahlungen" && <PaymentsTab app={app} />}
        {tab === "bestand" && <InventoryTab app={app} />}
        {tab === "verlauf" && <HistoryTab app={app} />}
        {tab === "profil" && <ProfileTab key={profileId || meId} app={app} member={byId[profileId] || me} />}
      </main>

      <Modals app={app} />
    </div>
  );
}

// Modale
function Modals({ app }) {
  const { data, modal, setModal, me } = app;
  if (!modal) return null;
  const close = () => setModal(null);
  const active = data.members.filter((m) => m.role !== "visitor");

  if (modal.type === "menu")
    return (
      <Modal title="Wohin?" onClose={close}>
        <nav aria-label="Bereiche" className="wl-menu">
          {TABS.map(([key, Icon, label]) => (
            <button key={key} type="button" className={app.tab === key ? "on" : ""} aria-current={app.tab === key ? "page" : undefined} onClick={() => { app.setTab(key); close(); }}>
              <Icon size={22} /><span>{label}</span>{app.badges[key] > 0 && <b className="wl-badge">{app.badges[key]}</b>}
            </button>
          ))}
        </nav>
      </Modal>
    );
  if (modal.type === "members")
    return (
      <Modal title="Mitglieder" onClose={close}>
        {data.members.map((m) => (
          <button key={m.id} type="button" className="wl-plain wl-line" style={{ width: "100%" }} onClick={() => app.openProfile(m.id)}>
            <Avatar m={m} size={40} />
            <span className="wl-grow"><strong style={{ fontSize: 16 }}>{m.name}</strong><br /><span className="wl-muted">{m.number} · {ROLES[m.role]}{m.locked ? " · gesperrt" : !m.joined ? " · noch nicht angemeldet" : ""}</span></span>
            <ChevronRight size={18} color="#a89b83" />
          </button>
        ))}
      </Modal>
    );
  if (modal.type === "taskForm") {
    const task = modal.id ? data.tasks.find((t) => t.id === modal.id) : null;
    return (
      <Modal title={task ? "Aufgabe bearbeiten" : "Neue Aufgabe"} onClose={close} wide>
        <TaskForm task={task} members={active} scale={app.scale} isAdmin={app.isAdmin} onCancel={close} onSave={(td, due, value) => app.saveTask(task?.id || null, td, due, value)} />
      </Modal>
    );
  }
  if (modal.type === "taskDetail") {
    const task = data.tasks.find((t) => t.id === modal.id);
    if (!task) return null;
    return (
      <Modal title={task.name} onClose={close} wide>
        <TaskDetail app={app} task={task} />
      </Modal>
    );
  }
  if (modal.type === "postpone") {
    const task = data.tasks.find((t) => t.id === modal.id);
    if (!task) return null;
    return (
      <Modal title="Verschieben / Kommentar" onClose={close}>
        <PostponeForm task={task} onCancel={close} onSave={(date, c) => app.savePostpone(task.id, date, c)} />
      </Modal>
    );
  }
  if (modal.type === "request") {
    const task = data.tasks.find((t) => t.id === modal.id);
    if (!task) return null;
    const title = modal.kind === "handover" ? "Aufgabe zuschieben" : modal.kind === "swap" ? "Aufgabe tauschen" : "Aufgabe übernehmen";
    return (
      <Modal title={title} onClose={close}>
        <RequestForm kind={modal.kind} task={task} tasks={data.tasks} members={active} meId={me.id} onCancel={close} onSend={app.sendRequest} />
      </Modal>
    );
  }
  if (modal.type === "event") {
    const ev = modal.id ? data.events.find((e) => e.id === modal.id) : null;
    return (
      <Modal title={ev ? "Termin bearbeiten" : "Neuer Termin"} onClose={close}>
        <EventForm event={ev} canCats={app.can("categories")} cats={data.eventCats} usedCats={data.events.map((e) => e.category)} onAddCat={(n) => app.addCat("event", n)} onRemoveCat={(n) => app.removeCat("event", n)} onCancel={close} onSave={(v) => app.saveEvent(ev?.id || null, v)} />
      </Modal>
    );
  }
  if (modal.type === "payment") {
    const p = modal.id ? data.payments.find((x) => x.id === modal.id) : null;
    return (
      <Modal title={p ? "Ausgabe bearbeiten" : "Neue Ausgabe"} onClose={close}>
        <PaymentForm
          payment={p} prefill={modal.prefill} members={active} meId={me.id} onCancel={close}
          onSave={(v) => app.savePayment(p?.id || null, v, modal.investmentId || null)}
        />
      </Modal>
    );
  }
  if (modal.type === "recurring") {
    const r = modal.id ? data.recurring.find((x) => x.id === modal.id) : null;
    return (
      <Modal title={r ? "Regelmäßige Zahlung bearbeiten" : "Neue regelmäßige Zahlung"} onClose={close}>
        <RecurringForm item={r} members={active} meId={me.id} onCancel={close} onSave={(v) => app.saveRecurring(r?.id || null, v)} />
      </Modal>
    );
  }
  if (modal.type === "investment")
    return (
      <Modal title="Investition vorschlagen" onClose={close}>
        <InvestmentForm onCancel={close} onSave={app.addInvestment} />
      </Modal>
    );
  if (modal.type === "post")
    return (
      <Modal title="Ans Schwarze Brett" onClose={close}>
        <PostForm onCancel={close} onSave={app.addPost} />
      </Modal>
    );
  if (modal.type === "item") {
    const it = modal.id ? data.inventory.find((i) => i.id === modal.id) : null;
    return (
      <Modal title={it ? "Bestand bearbeiten" : "Zum Bestand hinzufügen"} onClose={close}>
        <InventoryForm item={it} canCats={app.can("categories")} cats={data.invCats} usedCats={data.inventory.map((i) => i.category)} members={data.members} onAddCat={(n) => app.addCat("inv", n)} onRemoveCat={(n) => app.removeCat("inv", n)} onCancel={close} onSave={(v) => app.saveItem(it?.id || null, v)} />
      </Modal>
    );
  }
  return null;
}
