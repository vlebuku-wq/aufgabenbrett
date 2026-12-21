import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Plus, Pin, RotateCw, Users, Trash2, X, Check, Pencil, CalendarDays, ClipboardList,
  Wallet, ArrowUp, ArrowDown, MessageSquare, History, ListChecks, Megaphone, Package,
  LogOut, UserRound, Repeat, HandHelping, Send, ThumbsUp, ThumbsDown, ShoppingCart,
  Lock, Vote, Lightbulb, Inbox, Shield, LogIn, KeyRound,
} from "lucide-react";

const MEMBER_COLORS = [
  "#B14B33", "#3B4A3A", "#D9A441", "#5B7C8D", "#8B5E83", "#4A6B4F", "#A6622B",
];

const INTERVALS = [
  { label: "Wöchentlich", days: 7 },
  { label: "Alle 2 Wochen", days: 14 },
  { label: "Monatlich", days: 30 },
];

// Abfuhrtermine Augsburger Str. 431, Untertürkheim, Stuttgart
// Zeitraum: 29.07.2026 – 29.01.2027 (Quelle: Abfallwirtschaft Stuttgart PDF)
const MUELL_TERMINE = {
  Restabfall: [
    "05.08.2026", "19.08.2026", "02.09.2026", "16.09.2026", "30.09.2026",
    "15.10.2026", "28.10.2026", "11.11.2026", "25.11.2026", "09.12.2026",
    "22.12.2026", "07.01.2027", "20.01.2027",
  ],
  Bioabfall: [
    "04.08.2026", "11.08.2026", "18.08.2026", "25.08.2026", "01.09.2026",
    "08.09.2026", "15.09.2026", "22.09.2026", "29.09.2026", "06.10.2026",
    "14.10.2026", "20.10.2026", "27.10.2026", "03.11.2026", "10.11.2026",
    "17.11.2026", "24.11.2026", "01.12.2026", "08.12.2026", "15.12.2026",
    "21.12.2026", "29.12.2026", "05.01.2027", "12.01.2027", "19.01.2027",
    "26.01.2027",
  ],
  Altpapier: [
    "17.08.2026", "07.09.2026", "28.09.2026", "19.10.2026", "09.11.2026",
    "30.11.2026", "19.12.2026", "11.01.2027",
  ],
  "Gelber Sack": [
    "10.08.2026", "31.08.2026", "21.09.2026", "12.10.2026", "02.11.2026",
    "23.11.2026", "14.12.2026",
  ],
};

function parseGermanDate(str) {
  const [d, m, y] = str.split(".");
  return `${y}-${m}-${d}`;
}

function formatEUR(amount) {
  return amount.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

// Net balance per member: positive = bekommt Geld, negative = schuldet Geld.
function computeBalances(members, payments) {
  const totals = Object.fromEntries(members.map((m) => [m.id, 0]));
  payments.forEach((p) => {
    const participants = p.participantMemberIds.filter((id) => totals[id] !== undefined);
    if (participants.length === 0) return;
    const share = p.amount / participants.length;
    participants.forEach((id) => {
      totals[id] -= share;
    });
    if (totals[p.paidByMemberId] !== undefined) {
      totals[p.paidByMemberId] += p.amount;
    }
  });
  return members.map((m) => ({ id: m.id, name: m.name, color: m.color, amount: totals[m.id] }));
}

// Direct pairwise debts based on actual shared expenses only — never routes
// a debt through someone who wasn't part of that expense.
function computePairwiseDebts(members, payments) {
  const owed = {}; // owed[fromId][toId] = amount "from" owes "to"
  members.forEach((m) => {
    owed[m.id] = {};
  });

  payments.forEach((p) => {
    const participants = p.participantMemberIds.filter((id) => owed[id] !== undefined);
    if (participants.length === 0 || !owed[p.paidByMemberId]) return;
    const share = p.amount / participants.length;
    participants.forEach((id) => {
      if (id === p.paidByMemberId) return;
      owed[id][p.paidByMemberId] = (owed[id][p.paidByMemberId] || 0) + share;
    });
  });

  const results = [];
  const seenPairs = new Set();
  members.forEach((a) => {
    members.forEach((b) => {
      if (a.id === b.id) return;
      const pairKey = [a.id, b.id].sort().join("|");
      if (seenPairs.has(pairKey)) return;
      seenPairs.add(pairKey);

      const aOwesB = owed[a.id]?.[b.id] || 0;
      const bOwesA = owed[b.id]?.[a.id] || 0;
      const net = aOwesB - bOwesA;
      if (Math.abs(net) < 0.005) return;

      if (net > 0) {
        results.push({ from: a, to: b, amount: net });
      } else {
        results.push({ from: b, to: a, amount: -net });
      }
    });
  });
  return results;
}

const STORAGE_KEY = "aufgabenbrett-data-v1";
const ME_KEY = "aufgabenbrett-me-v1";

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysISO(iso, n) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

function formatShortDate(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
  });
}

// Number of completed rotation periods since the rotation started (0 if the
// task has no rotation interval).
function taskCycle(task) {
  if (
    task.mode !== "rotation" ||
    !task.intervalDays ||
    !task.rotationMemberIds?.length
  )
    return 0;
  const start = new Date(task.rotationStartDate).getTime();
  const elapsedDays = Math.max(0, Math.floor((Date.now() - start) / 86400000));
  return Math.floor(elapsedDays / task.intervalDays);
}

function currentAssigneeId(task) {
  if (task.mode === "fixed") return task.fixedMemberId || "";
  const ids = task.rotationMemberIds || [];
  if (!ids.length) return "";
  return ids[(taskCycle(task) + (task.rotationOffset || 0)) % ids.length];
}

// Everything the UI needs to know about a task *right now*: who is responsible,
// the due date of the current round, and its status (done / overdue / due-today
// / neutral). Done state, postponement and comment are stored per rotation
// round in task.cycleState, so a new round starts fresh automatically.
function getTaskView(task) {
  const rotating =
    task.mode === "rotation" &&
    !!task.intervalDays &&
    (task.rotationMemberIds?.length || 0) > 0;
  const cycle = taskCycle(task);
  const state = task.cycleState?.[cycle] || {};
  let due = null;
  if (state.dueDate) due = state.dueDate;
  else if (task.dueDate)
    due = rotating ? addDaysISO(task.dueDate, cycle * task.intervalDays) : task.dueDate;

  const today = toISODate(new Date());
  let status = "neutral";
  if (state.done) status = "done";
  else if (due && due < today) status = "overdue";
  else if (due && due === today) status = "due-today";

  return {
    cycle, state, due, status, rotating,
    assigneeId: state.assigneeOverride || currentAssigneeId(task),
  };
}

const STATUS_STYLE = {
  done: { bg: "#E4EFDC", border: "#4A6B4F", text: "#3B5A3F" },
  overdue: { bg: "#F8E1DB", border: "#B14B33", text: "#9A3A25" },
  "due-today": { bg: "#F8E1DB", border: "#B14B33", text: "#9A3A25" },
  neutral: { bg: "#FAF6EE", border: "transparent", text: "#8a7f6e" },
};

function statusLabel(view) {
  if (view.status === "done") return "Erledigt";
  if (view.status === "due-today") return "Heute fällig";
  if (view.status === "overdue") return `Überfällig seit ${formatShortDate(view.due)}`;
  if (view.due) return `Fällig am ${formatShortDate(view.due)}`;
  return "";
}

function nextRotationDate(task) {
  if (!task.intervalDays || !task.rotationMemberIds?.length) return null;
  const start = new Date(task.rotationStartDate).getTime();
  const now = Date.now();
  const elapsedDays = Math.max(0, Math.floor((now - start) / 86400000));
  const cycles = Math.floor(elapsedDays / task.intervalDays);
  const nextChangeDay = (cycles + 1) * task.intervalDays;
  const nextDate = new Date(start + nextChangeDay * 86400000);
  return nextDate;
}

function sameMemberSet(a = [], b = []) {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// Returns the next relevant occurrence {date, endDate} for a (possibly recurring) event.
function eventOccurrence(event) {
  if (event.dates?.length) {
    const nowD = startOfToday();
    const sorted = [...event.dates].sort();
    const nextIso = sorted.find((d) => new Date(d + "T00:00:00") >= nowD);
    const iso = nextIso || sorted[sorted.length - 1];
    return {
      date: new Date(iso + "T00:00:00"),
      endDate: null,
      past: !nextIso,
      upcoming: nextIso ? sorted.filter((d) => d > iso).slice(0, 3) : [],
    };
  }
  const baseDate = new Date(event.date + "T00:00:00");
  const baseEnd = event.endDate ? new Date(event.endDate + "T00:00:00") : null;

  if (!event.recurring || !event.recurrenceIntervalDays) {
    return { date: baseDate, endDate: baseEnd };
  }

  const now = startOfToday();
  const interval = event.recurrenceIntervalDays;
  const occFor = (c) => ({
    date: new Date(baseDate.getTime() + c * interval * 86400000),
    endDate: baseEnd ? new Date(baseEnd.getTime() + c * interval * 86400000) : null,
  });

  let cycle = Math.floor((now - baseDate) / 86400000 / interval);
  if (cycle < 0) cycle = 0;
  let occ = occFor(cycle);
  const endCompare = occ.endDate || occ.date;
  if (endCompare < now) occ = occFor(cycle + 1);
  return occ;
}

function daysUntil(date) {
  return Math.round((date.getTime() - startOfToday().getTime()) / 86400000);
}

function isReminderActive(event, occurrence) {
  if (event.reminderDays === null || event.reminderDays === undefined) return false;
  const now = startOfToday();
  const reminderStart = new Date(
    occurrence.date.getTime() - event.reminderDays * 86400000
  );
  return now >= reminderStart && now <= occurrence.date;
}

// Returns { [dayOfMonth]: [event, ...] } for every occurrence (incl. recurring
// and multi-day ranges) that falls within the given month.
function getMonthEventDays(events, year, month) {
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);
  const map = {};

  const markRange = (occStart, occEnd, ev) => {
    if (occEnd < monthStart || occStart > monthEnd) return;
    let d = new Date(Math.max(occStart.getTime(), monthStart.getTime()));
    const last = new Date(Math.min(occEnd.getTime(), monthEnd.getTime()));
    while (d <= last) {
      const day = d.getDate();
      if (!map[day]) map[day] = [];
      map[day].push(ev);
      d = new Date(d.getTime() + 86400000);
    }
  };

  events.forEach((ev) => {
    if (ev.dates?.length) {
      ev.dates.forEach((s) => {
        const dd = new Date(s + "T00:00:00");
        markRange(dd, dd, ev);
      });
      return;
    }
    const baseDate = new Date(ev.date + "T00:00:00");
    const baseEnd = ev.endDate ? new Date(ev.endDate + "T00:00:00") : baseDate;
    const spanDays = Math.max(0, Math.round((baseEnd - baseDate) / 86400000));

    if (!ev.recurring || !ev.recurrenceIntervalDays) {
      markRange(baseDate, baseEnd, ev);
      return;
    }

    const interval = ev.recurrenceIntervalDays;
    let cycle = Math.floor((monthStart - baseDate) / 86400000 / interval) - 1;
    if (cycle < 0) cycle = 0;
    let occStart = new Date(baseDate.getTime() + cycle * interval * 86400000);
    let guard = 0;
    while (occStart <= monthEnd && guard < 400) {
      if (occStart >= baseDate) {
        const occEnd = new Date(occStart.getTime() + spanDays * 86400000);
        markRange(occStart, occEnd, ev);
      }
      cycle += 1;
      occStart = new Date(baseDate.getTime() + cycle * interval * 86400000);
      guard += 1;
    }
  });

  return map;
}

// ---------------------------------------------------------------------------
// Datenmodell
// ---------------------------------------------------------------------------
const LIST_KEYS = [
  "members", "tasks", "events", "payments", "history",
  "requests", "posts", "investments", "inventory", "eventCats", "invCats",
];

function normalize(p) {
  const out = { rev: 0, ...(p || {}) };
  out.settings = { selfSignup: true, ...(out.settings || {}), perms: { ...((out.settings || {}).perms || {}) } };
  LIST_KEYS.forEach((k) => {
    if (!Array.isArray(out[k])) out[k] = [];
  });
  if (out.eventCats.length === 0) out.eventCats = [...DEFAULT_EVENT_CATS];
  if (out.invCats.length === 0) out.invCats = [...DEFAULT_INV_CATS];
  // Bestand: alte Einträge nur mit Status -> Haben/Soll
  out.inventory = out.inventory.map((it) => {
    const c = { kind: "product", ...it };
    if (c.kind === "product" && !isTracked(c)) {
      c.have = c.status === "have" ? 1 : 0;
      c.soll = 1;
    }
    return c;
  });
  // Mehrere Einzeltermine desselben Müll-Eintrags zu einem Eintrag zusammenfassen
  const muellTitles = new Set(Object.keys(MUELL_TERMINE));
  const fold = {};
  const keep = [];
  out.events.forEach((e) => {
    const foldable = muellTitles.has(e.title) && !e.recurring && !e.dates && e.dateMode === "single" && !e.notes;
    if (!foldable) { keep.push(e); return; }
    if (!fold[e.title]) {
      fold[e.title] = { ...e, dateMode: "dates", dates: [], category: e.category || "Müll" };
      keep.push(fold[e.title]);
    }
    fold[e.title].dates.push(e.date);
  });
  Object.values(fold).forEach((e) => {
    e.dates = [...new Set(e.dates)].sort();
    e.date = e.dates[0];
  });
  out.events = keep;
  out.members = out.members.map((m) => ({ ...m }));
  out.tasks = out.tasks.map((t) => ({
    description: "",
    ...t,
    checklist: Array.isArray(t.checklist) ? t.checklist : [],
  }));
  return out;
}

// Kein Sicherheitsmerkmal, nur ein einfacher Hash, damit die PIN nicht im Klartext liegt.
function hashPin(pin) {
  const s = "aufgabenbrett:" + pin;
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return "h" + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

// ---------------------------------------------------------------------------
// Rechte (Admin)
// ---------------------------------------------------------------------------
const PERMS = [
  { key: "tasks", label: "Aufgaben anlegen & bearbeiten" },
  { key: "tasksDelete", label: "Aufgaben löschen" },
  { key: "events", label: "Termine anlegen, ändern, löschen & Müllkalender importieren" },
  { key: "payments", label: "Ausgaben erfassen, ändern, löschen" },
  { key: "investments", label: "Investitionen vorschlagen" },
  { key: "board", label: "Beiträge & Abstimmungen am Schwarzen Brett erstellen" },
  { key: "inventory", label: "Bestand anlegen, ändern, löschen" },
  { key: "categories", label: "Eigene Kategorien anlegen & löschen" },
  { key: "members", label: "Mitglieder anlegen & entfernen" },
];

// Admins dürfen alles. Gesperrte Profile nichts. Sonst gilt: Einstellung der Person, dann die für alle.
function canDo(data, member, key) {
  if (!member) return false;
  if (member.isAdmin) return true;
  if (member.locked) return false;
  const own = member.perms?.[key];
  if (own === true || own === false) return own;
  return data.settings?.perms?.[key] !== false;
}

function fmtDateTime(ts) {
  const d = new Date(ts);
  return (
    d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) +
    ", " +
    d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
  );
}

function dayLabel(ts) {
  const d = new Date(ts);
  const t = startOfToday();
  const diff = Math.round((t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (diff === 0) return "Heute";
  if (diff === 1) return "Gestern";
  return d.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit" });
}

// ---------------------------------------------------------------------------
// Aufgaben-Logik
// ---------------------------------------------------------------------------
function cleanChecklist(list) {
  return (list || [])
    .map((i) => ({ id: i.id || uid(), text: (i.text || "").trim().slice(0, 120) }))
    .filter((i) => i.text);
}

// Wendet Änderungen aus dem Formular auf eine bestehende Aufgabe an.
function applyTaskEdit(t, taskData, formDue) {
  const view = getTaskView(t);
  // Anderer Modus, Intervall oder andere Personen starten die Rotation neu.
  const restart =
    t.mode !== taskData.mode ||
    (t.intervalDays || null) !== (taskData.intervalDays || null) ||
    !sameMemberSet(t.rotationMemberIds, taskData.rotationMemberIds);

  let rotationOffset = restart ? 0 : t.rotationOffset || 0;
  if (!restart && taskData.mode === "rotation") {
    const ids = taskData.rotationMemberIds;
    const orderChanged = ids.some((id, i) => id !== t.rotationMemberIds[i]);
    const idx = ids.indexOf(view.assigneeId);
    if (orderChanged && idx >= 0) {
      const len = ids.length;
      rotationOffset = (((idx - (view.cycle % len)) % len) + len) % len;
    }
  }

  let dueDate = t.dueDate || null;
  const cycleState = restart ? {} : { ...(t.cycleState || {}) };
  if (restart) {
    dueDate = formDue;
  } else if (formDue !== view.due) {
    const rotatingNow =
      taskData.mode === "rotation" &&
      !!taskData.intervalDays &&
      taskData.rotationMemberIds.length > 0;
    dueDate = formDue
      ? rotatingNow
        ? addDaysISO(formDue, -view.cycle * taskData.intervalDays)
        : formDue
      : null;
    const st = { ...(cycleState[view.cycle] || {}) };
    delete st.dueDate;
    delete st.postponedFrom;
    cycleState[view.cycle] = st;
  }

  return {
    ...t,
    ...taskData,
    dueDate,
    cycleState,
    rotationOffset,
    rotationStartDate: restart ? new Date().toISOString() : t.rotationStartDate,
  };
}

// Setzt die verantwortliche Person: bei Rotation nur für die aktuelle Runde,
// bei fester Zuordnung dauerhaft.
function assignTask(task, memberId) {
  if (task.mode === "fixed") return { ...task, fixedMemberId: memberId };
  const v = getTaskView(task);
  const cs = { ...(task.cycleState || {}) };
  cs[v.cycle] = { ...(cs[v.cycle] || {}), assigneeOverride: memberId };
  return { ...task, cycleState: cs };
}

function describeTaskChanges(a, b, nameOf) {
  const out = [];
  if (a.name !== b.name) out.push(`Name („${a.name}“ → „${b.name}“)`);
  if ((a.description || "") !== (b.description || "")) out.push("Beschreibung");
  if (JSON.stringify(a.checklist || []) !== JSON.stringify(b.checklist || []))
    out.push("Checkliste");
  const va = getTaskView(a);
  const vb = getTaskView(b);
  if (va.assigneeId !== vb.assigneeId || a.mode !== b.mode ||
      !sameMemberSet(a.rotationMemberIds, b.rotationMemberIds) ||
      (a.intervalDays || null) !== (b.intervalDays || null))
    out.push(`Zuständigkeit (jetzt ${nameOf(vb.assigneeId) || "niemand"})`);
  if (va.due !== vb.due) out.push(`Fälligkeit (${vb.due ? formatShortDate(vb.due) : "keine"})`);
  return out;
}

function checklistProgress(task, view) {
  const items = task.checklist || [];
  const checked = view.state.checked || {};
  const done = items.filter((i) => checked[i.id]).length;
  return { total: items.length, done };
}

// ---------------------------------------------------------------------------
// Anfragen (Übernehmen / Zuschieben / Tauschen)
// ---------------------------------------------------------------------------
function assigneeOf(tasks, taskId) {
  const t = tasks.find((x) => x.id === taskId);
  return t ? getTaskView(t).assigneeId : null;
}

function requestValid(req, tasks) {
  if (req.status !== "open") return false;
  if (req.type === "handover") return assigneeOf(tasks, req.taskId) === req.requesterId;
  if (req.type === "takeover") return assigneeOf(tasks, req.taskId) === req.targetId;
  if (req.type === "swap")
    return (
      assigneeOf(tasks, req.taskId) === req.requesterId &&
      assigneeOf(tasks, req.otherTaskId) === req.targetId
    );
  return false;
}

function applyRequestToTasks(req, tasks) {
  return tasks.map((t) => {
    if (req.type === "handover" && t.id === req.taskId) return assignTask(t, req.targetId);
    if (req.type === "takeover" && t.id === req.taskId) return assignTask(t, req.requesterId);
    if (req.type === "swap") {
      if (t.id === req.taskId) return assignTask(t, req.targetId);
      if (t.id === req.otherTaskId) return assignTask(t, req.requesterId);
    }
    return t;
  });
}

function requestText(req, tasks, nameOf) {
  const tn = (id) => `„${tasks.find((t) => t.id === id)?.name || "?"}“`;
  if (req.type === "handover")
    return `${nameOf(req.requesterId)} möchte ${tn(req.taskId)} an ${nameOf(req.targetId)} abgeben`;
  if (req.type === "takeover")
    return `${nameOf(req.requesterId)} möchte ${tn(req.taskId)} von ${nameOf(req.targetId)} übernehmen`;
  return `${nameOf(req.requesterId)} möchte ${tn(req.taskId)} gegen ${tn(req.otherTaskId)} von ${nameOf(req.targetId)} tauschen`;
}

// ---------------------------------------------------------------------------
// Abstimmungen / Investitionen
// ---------------------------------------------------------------------------
function pollTotals(post) {
  const votes = post.votes || {};
  const counts = {};
  (post.options || []).forEach((o) => (counts[o.id] = 0));
  Object.values(votes).forEach((ids) =>
    (ids || []).forEach((id) => {
      if (counts[id] !== undefined) counts[id] += 1;
    })
  );
  const voters = Object.values(votes).filter((ids) => ids && ids.length > 0).length;
  return { counts, voters };
}

const DEFAULT_EVENT_CATS = ["Müll", "Putzen", "Gäste & Feiern", "Rechnungen", "Sonstiges"];
const DEFAULT_INV_CATS = ["Küche", "Bad", "Putzmittel", "Geräte", "Vorrat", "Sonstiges"];
const CAT_COLORS = ["#5B7C8D", "#4A6B4F", "#8B5E83", "#A6622B", "#3B4A3A", "#B14B33", "#D9A441"];
const catColor = (list, key) => {
  const i = (list || []).indexOf(key);
  return i < 0 ? "#3B4A3A" : CAT_COLORS[i % CAT_COLORS.length];
};

// Bestand: Haben/Soll
function isTracked(it) {
  return it.soll !== undefined && it.soll !== null && it.soll !== "" && it.have !== undefined && it.have !== null && it.have !== "";
}
// Status ergibt sich allein aus der Menge: unter Soll = nachkaufen
function invStatus(it) {
  if (it.kind === "device") return "have";
  if (isTracked(it)) return Number(it.have) < Number(it.soll) ? "need" : "have";
  return "have";
}

function investmentSummary(inv) {
  const votes = inv.votes || {};
  const yes = Object.keys(votes).filter((k) => votes[k] === "yes");
  const no = Object.keys(votes).filter((k) => votes[k] === "no");
  const share = yes.length > 0 ? inv.amount / yes.length : null;
  return { yes, no, share };
}

// ---------------------------------------------------------------------------
// Kleine UI-Bausteine
// ---------------------------------------------------------------------------
function Avatar({ m, size = 24 }) {
  return (
    <div
      title={m?.name}
      style={{
        width: size, height: size, borderRadius: "50%", background: m?.color || "#8a7f6e",
        color: "#FAF6EE", display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: Math.round(size * 0.42), fontWeight: 700, flexShrink: 0,
      }}
    >
      {m ? initials(m.name) : "?"}
    </div>
  );
}

const BTN_KINDS = {
  primary: { background: "#3B4A3A", color: "#FAF6EE", border: "1.5px solid #3B4A3A" },
  ghost: { background: "#FAF6EE", color: "#2B2620", border: "1.5px solid #ddd3c0" },
  danger: { background: "#B14B33", color: "#FAF6EE", border: "1.5px solid #B14B33" },
  light: { background: "rgba(250,246,238,0.92)", color: "#2B2620", border: "1.5px solid transparent" },
  link: { background: "none", color: "#8a7f6e", border: "1.5px solid transparent" },
};

function Btn({ kind = "ghost", small, children, style, ...rest }) {
  return (
    <button
      type="button"
      {...rest}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
        borderRadius: 999, fontWeight: 700, cursor: rest.disabled ? "not-allowed" : "pointer",
        fontSize: small ? 12 : 14, padding: small ? "5px 11px" : "9px 16px",
        opacity: rest.disabled ? 0.5 : 1, ...BTN_KINDS[kind], ...style,
      }}
    >
      {children}
    </button>
  );
}

function IconBtn({ label, onClick, children, color = "#a89b83" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{ background: "none", border: "none", cursor: "pointer", color, padding: 3, display: "flex" }}
    >
      {children}
    </button>
  );
}

function Field({ label, hint, children }) {
  return (
    <div>
      <label style={labelStyle}>
        {label}
        {hint && <span style={{ textTransform: "none", fontWeight: 400 }}> {hint}</span>}
      </label>
      {children}
    </div>
  );
}

function Col({ children, gap = 14, style }) {
  return <div style={{ display: "flex", flexDirection: "column", gap, ...style }}>{children}</div>;
}

function Row({ children, gap = 8, style }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap, flexWrap: "wrap", ...style }}>
      {children}
    </div>
  );
}

// Zweistufiges Löschen ohne confirm() (im Artefakt nicht erlaubt)
function ConfirmDelete({ label, onConfirm, size = 15 }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  if (armed)
    return (
      <Btn kind="danger" small onClick={onConfirm}>
        Wirklich löschen?
      </Btn>
    );
  return (
    <IconBtn label={label} onClick={() => setArmed(true)}>
      <Trash2 size={size} />
    </IconBtn>
  );
}

function enterToSubmit(fn) {
  return (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      fn();
    }
  };
}

function MemberToggles({ members, value, onChange }) {
  return (
    <Row>
      {members.map((m) => (
        <ToggleButton
          key={m.id}
          active={value.includes(m.id)}
          onClick={() =>
            onChange(value.includes(m.id) ? value.filter((x) => x !== m.id) : [...value, m.id])
          }
        >
          {m.name}
        </ToggleButton>
      ))}
    </Row>
  );
}

// ---------------------------------------------------------------------------
// Checklisten-Editor
// ---------------------------------------------------------------------------
function ChecklistEditor({ items, onChange }) {
  const [text, setText] = useState("");
  function add() {
    const t = text.trim();
    if (!t) return;
    onChange([...items, { id: uid(), text: t.slice(0, 120) }]);
    setText("");
  }
  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const c = [...items];
    [c[i], c[j]] = [c[j], c[i]];
    onChange(c);
  }
  return (
    <Col gap={6}>
      {items.map((it, i) => (
        <Row key={it.id} gap={6} style={{ flexWrap: "nowrap" }}>
          <span style={{ fontSize: 12, color: "#a89b83", width: 18, textAlign: "right" }}>{i + 1}.</span>
          <input
            value={it.text}
            maxLength={120}
            onChange={(e) =>
              onChange(items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)))
            }
            style={{ ...inputStyle, padding: "7px 10px" }}
          />
          <IconBtn label="Nach oben" onClick={() => move(i, -1)} color="#8a7f6e"><ArrowUp size={14} /></IconBtn>
          <IconBtn label="Nach unten" onClick={() => move(i, 1)} color="#8a7f6e"><ArrowDown size={14} /></IconBtn>
          <IconBtn label="Schritt entfernen" onClick={() => onChange(items.filter((x) => x.id !== it.id))}>
            <X size={15} />
          </IconBtn>
        </Row>
      ))}
      <Row gap={6} style={{ flexWrap: "nowrap" }}>
        <input
          value={text}
          maxLength={120}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={enterToSubmit(add)}
          placeholder="Neuer Schritt, z. B. „Filter reinigen“"
          style={{ ...inputStyle, padding: "7px 10px" }}
        />
        <Btn small onClick={add} aria-label="Schritt hinzufügen"><Plus size={14} /></Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Eigene Kategorien
// ---------------------------------------------------------------------------
function CategoryPicker({ cats, value, onChange, onAdd, onRemove, usedKeys, optional, canEdit = true }) {
  const [name, setName] = useState("");
  function add() {
    const n = name.trim().slice(0, 25);
    if (!n) return;
    if (!cats.includes(n)) onAdd(n);
    onChange(n);
    setName("");
  }
  return (
    <Col gap={8}>
      <Row>
        {cats.map((c) => (
          <span key={c} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
            <ToggleButton active={value === c} onClick={() => onChange(optional && value === c ? "" : c)}>{c}</ToggleButton>
            {canEdit && !usedKeys.includes(c) && cats.length > 1 && (
              <IconBtn label={`Kategorie ${c} löschen`} onClick={() => { if (value === c) onChange(""); onRemove(c); }}><X size={13} /></IconBtn>
            )}
          </span>
        ))}
      </Row>
      {canEdit && (
        <Row gap={6} style={{ flexWrap: "nowrap" }}>
          <input value={name} maxLength={25} onChange={(e) => setName(e.target.value)} onKeyDown={enterToSubmit(add)} placeholder="Neue Kategorie …" style={{ ...inputStyle, padding: "7px 10px" }} />
          <Btn small onClick={add} disabled={!name.trim()}><Plus size={13} /> Anlegen</Btn>
        </Row>
      )}
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Aufgaben-Formular
// ---------------------------------------------------------------------------
function TaskForm({ task, members, onSave, onCancel }) {
  const view = task ? getTaskView(task) : null;
  const [name, setName] = useState(task?.name || "");
  const [description, setDescription] = useState(task?.description || "");
  const [checklist, setChecklist] = useState(task?.checklist || []);
  const [mode, setMode] = useState(task?.mode || "rotation");
  const [fixed, setFixed] = useState(task?.fixedMemberId || "");
  const [rot, setRot] = useState(task?.rotationMemberIds || []);
  const [interval, setIntervalDays] = useState(task?.intervalDays ? String(task.intervalDays) : "");
  const [due, setDue] = useState(view?.due || "");

  function toggleRot(id) {
    setRot((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }
  function moveRot(i, d) {
    setRot((prev) => {
      const j = i + d;
      if (j < 0 || j >= prev.length) return prev;
      const c = [...prev];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
  }
  function submit() {
    const n = name.trim();
    if (!n) return;
    onSave(
      {
        name: n,
        description: description.trim().slice(0, 1000),
        checklist: cleanChecklist(checklist),
        mode,
        fixedMemberId: mode === "fixed" ? fixed : "",
        rotationMemberIds: mode === "rotation" ? rot : [],
        intervalDays: mode === "rotation" && interval !== "" ? Math.max(1, Number(interval)) : null,
      },
      due || null
    );
  }
  const byId = Object.fromEntries(members.map((m) => [m.id, m]));

  return (
    <Col>
      <Field label="Name der Aufgabe">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={enterToSubmit(submit)}
          placeholder="z. B. Bad putzen"
          style={inputStyle}
        />
      </Field>

      <Field label="Beschreibung" hint={`(optional, ${description.length}/1000)`}>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
          rows={3}
          placeholder="Was genau ist zu tun? Worauf muss man achten?"
          style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }}
        />
      </Field>

      <Field label="Checkliste" hint="(optional)">
        <ChecklistEditor items={checklist} onChange={setChecklist} />
      </Field>

      <Field label="Zuständigkeit">
        <Row>
          <ToggleButton active={mode === "rotation"} onClick={() => setMode("rotation")}>
            <RotateCw size={13} /> Rotation
          </ToggleButton>
          <ToggleButton active={mode === "fixed"} onClick={() => setMode("fixed")}>
            <Pin size={13} /> Feste Person
          </ToggleButton>
        </Row>
      </Field>

      {mode === "fixed" && (
        <select value={fixed} onChange={(e) => setFixed(e.target.value)} style={inputStyle}>
          <option value="">Niemand zugewiesen</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      )}

      {mode === "rotation" && (
        <>
          <Field label="Wer ist dabei?">
            <MemberToggles
              members={members}
              value={rot}
              onChange={(v) => {
                // Reihenfolge der bereits Gewählten beibehalten, neue hinten anhängen
                setRot((prev) => [...prev.filter((x) => v.includes(x)), ...v.filter((x) => !prev.includes(x))]);
              }}
            />
          </Field>
          {rot.length > 1 && (
            <Field label="Reihenfolge">
              <Col gap={6}>
                {rot.map((id, i) => (
                  <Row key={id} gap={8} style={{ flexWrap: "nowrap" }}>
                    <span style={{ width: 18, fontSize: 12, color: "#a89b83", textAlign: "right" }}>{i + 1}.</span>
                    <Avatar m={byId[id]} size={22} />
                    <span style={{ fontSize: 14, flex: 1 }}>{byId[id]?.name}</span>
                    <button type="button" aria-label="Nach oben" onClick={() => moveRot(i, -1)} style={orderBtnStyle}><ArrowUp size={14} /></button>
                    <button type="button" aria-label="Nach unten" onClick={() => moveRot(i, 1)} style={orderBtnStyle}><ArrowDown size={14} /></button>
                  </Row>
                ))}
              </Col>
            </Field>
          )}
          <Field label="Wechsel" hint="(optional, Tage)">
            <Row style={{ marginBottom: 8 }}>
              {INTERVALS.map((iv) => (
                <ToggleButton key={iv.days} active={Number(interval) === iv.days} onClick={() => setIntervalDays(String(iv.days))}>
                  {iv.label}
                </ToggleButton>
              ))}
            </Row>
            <Row>
              <input type="number" min={1} value={interval} onChange={(e) => setIntervalDays(e.target.value)} placeholder="Eigene Anzahl Tage" style={{ ...inputStyle, width: 170 }} />
              {interval !== "" && <Btn kind="link" small onClick={() => setIntervalDays("")}>Ohne Intervall</Btn>}
            </Row>
          </Field>
        </>
      )}

      <Field label="Fällig am" hint="(optional)">
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} style={inputStyle} />
      </Field>

      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" onClick={submit} disabled={!name.trim()}>
          <Check size={15} /> {task ? "Speichern" : "Anlegen"}
        </Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Verschieben / Kommentar
// ---------------------------------------------------------------------------
function PostponeForm({ task, onSave, onCancel }) {
  const view = getTaskView(task);
  const [date, setDate] = useState(view.due || toISODate(new Date()));
  const [comment, setComment] = useState(view.state.comment || "");
  return (
    <Col>
      <p style={{ margin: 0, fontSize: 14, color: "#5c5346" }}>
        <strong>{task.name}</strong> – gilt nur für die aktuelle Runde.
      </p>
      <Field label="Neues Fälligkeitsdatum">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
      </Field>
      <Field label="Kommentar" hint={`(optional, ${comment.length}/300)`}>
        <textarea
          value={comment}
          rows={3}
          onChange={(e) => setComment(e.target.value.slice(0, 300))}
          placeholder="z. B. bin am Wochenende weg"
          style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }}
        />
      </Field>
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" onClick={() => onSave(date, comment)}><Check size={15} /> Speichern</Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Anfrage stellen: Übernehmen / Zuschieben / Tauschen
// ---------------------------------------------------------------------------
function RequestForm({ kind, task, tasks, members, meId, onSend, onCancel }) {
  const view = getTaskView(task);
  const others = members.filter((m) => m.id !== meId);
  const [target, setTarget] = useState(kind === "handover" ? others[0]?.id || "" : "");
  const [otherTask, setOtherTask] = useState("");
  const [note, setNote] = useState("");

  const candidateTasks = tasks.filter((t) => {
    if (t.id === task.id) return false;
    const a = getTaskView(t).assigneeId;
    return a && a === target && getTaskView(t).status !== "done";
  });

  const title =
    kind === "handover" ? "Aufgabe zuschieben" : kind === "swap" ? "Aufgabe tauschen" : "Aufgabe übernehmen";
  const holder = members.find((m) => m.id === view.assigneeId);
  const canSend =
    kind === "takeover" ? true : kind === "handover" ? !!target : !!target && !!otherTask;

  return (
    <Col>
      <p style={{ margin: 0, fontSize: 14, color: "#5c5346" }}>
        <strong>{task.name}</strong>
        {kind === "takeover" && holder ? ` – gerade zuständig: ${holder.name}` : ""}
      </p>
      {kind === "handover" && (
        <Field label="Wem möchtest du sie zuschieben?">
          <select value={target} onChange={(e) => setTarget(e.target.value)} style={inputStyle}>
            {others.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
      )}
      {kind === "swap" && (
        <>
          <Field label="Mit wem tauschen?">
            <select value={target} onChange={(e) => { setTarget(e.target.value); setOtherTask(""); }} style={inputStyle}>
              <option value="">Auswählen …</option>
              {others.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          {target && (
            <Field label="Welche Aufgabe bekommst du dafür?">
              {candidateTasks.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "#a89b83" }}>
                  {members.find((m) => m.id === target)?.name} hat gerade keine offene Aufgabe zum Tauschen.
                </p>
              ) : (
                <select value={otherTask} onChange={(e) => setOtherTask(e.target.value)} style={inputStyle}>
                  <option value="">Auswählen …</option>
                  {candidateTasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              )}
            </Field>
          )}
        </>
      )}
      <Field label="Nachricht" hint="(optional)">
        <input value={note} maxLength={150} onChange={(e) => setNote(e.target.value)} placeholder="z. B. bin nächste Woche weg" style={inputStyle} />
      </Field>
      <p style={{ margin: 0, fontSize: 12, color: "#8a7f6e" }}>
        {kind === "takeover"
          ? "Die Anfrage geht an die zuständige Person. Erst wenn sie zustimmt, wechselt die Aufgabe."
          : "Die andere Person muss zustimmen. Erst dann wechselt die Aufgabe."}
        {" "}Bei Rotationsaufgaben gilt der Wechsel nur für die aktuelle Runde.
      </p>
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn
          kind="primary"
          disabled={!canSend}
          onClick={() =>
            onSend({
              type: kind,
              taskId: task.id,
              otherTaskId: kind === "swap" ? otherTask : null,
              targetId: kind === "takeover" ? view.assigneeId : target,
              note: note.trim(),
            })
          }
        >
          <Send size={14} /> Anfrage senden
        </Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Termin
// ---------------------------------------------------------------------------
function EventForm({ event, cats, usedCats, canCats = true, onAddCat, onRemoveCat, onSave, onCancel }) {
  const [title, setTitle] = useState(event?.title || "");
  const [mode, setMode] = useState(event?.dateMode || "single");
  const [category, setCategory] = useState(event?.category || "");
  const [dates, setDates] = useState(event?.dates || []);
  const [newDate, setNewDate] = useState("");
  const [date, setDate] = useState(event?.date || "");
  const [endDate, setEndDate] = useState(event?.endDate || "");
  const [notes, setNotes] = useState(event?.notes || "");
  const [reminder, setReminder] = useState(
    event && event.reminderDays !== null && event.reminderDays !== undefined ? String(event.reminderDays) : ""
  );
  const [recurring, setRecurring] = useState(!!event?.recurring);
  const [recInt, setRecInt] = useState(event?.recurrenceIntervalDays ? String(event.recurrenceIntervalDays) : "");

  const valid = mode === "dates" ? dates.length > 0 : !!date;
  function submit() {
    const t = title.trim();
    if (!t || !valid) return;
    const isDates = mode === "dates";
    const sortedDates = [...new Set(dates)].sort();
    const recurrenceIntervalDays = !isDates && recurring && recInt !== "" ? Math.max(1, Number(recInt)) : null;
    onSave({
      title: t,
      category,
      dateMode: mode,
      dates: isDates ? sortedDates : undefined,
      date: isDates ? sortedDates[0] : date,
      endDate: mode === "range" ? endDate || null : null,
      notes: notes.slice(0, 500),
      reminderDays: reminder === "" ? null : Math.max(0, Number(reminder)),
      recurring: !isDates && recurring && !!recurrenceIntervalDays,
      recurrenceIntervalDays,
    });
  }
  return (
    <Col>
      <Field label="Titel">
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={enterToSubmit(submit)} placeholder="z. B. WG-Abend" style={inputStyle} />
      </Field>
      <Field label="Kategorie" hint="(optional)">
        <CategoryPicker cats={cats} value={category} onChange={setCategory} onAdd={onAddCat} onRemove={onRemoveCat} usedKeys={usedCats} optional canEdit={canCats} />
      </Field>
      <Field label="Datum">
        <Row style={{ marginBottom: 8 }}>
          <ToggleButton active={mode === "single"} onClick={() => setMode("single")}>Ein Tag</ToggleButton>
          <ToggleButton active={mode === "range"} onClick={() => setMode("range")}>Zeitraum</ToggleButton>
          <ToggleButton active={mode === "dates"} onClick={() => setMode("dates")}>Mehrere feste Termine</ToggleButton>
        </Row>
        {mode !== "dates" && (
          <Row gap={8} style={{ flexWrap: "nowrap" }}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
            {mode === "range" && <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} style={inputStyle} />}
          </Row>
        )}
        {mode === "dates" && (
          <Col gap={8}>
            <p style={{ margin: 0, fontSize: 12, color: "#8a7f6e" }}>
              Ein Eintrag für alle Termine, z. B. Bioabfall. Angezeigt wird immer der nächste Termin; im Kalender stehen alle.
            </p>
            <Row gap={8} style={{ flexWrap: "nowrap" }}>
              <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} style={inputStyle} />
              <Btn small onClick={() => { if (newDate && !dates.includes(newDate)) setDates([...dates, newDate].sort()); setNewDate(""); }} disabled={!newDate}><Plus size={13} /> Hinzu</Btn>
            </Row>
            <Row gap={6}>
              {[...dates].sort().map((d) => (
                <span key={d} style={{ ...badgeStyle, padding: "4px 6px 4px 10px" }}>
                  {new Date(d + "T00:00:00").toLocaleDateString("de-DE")}
                  <button type="button" aria-label={`${d} entfernen`} onClick={() => setDates(dates.filter((x) => x !== d))} style={{ background: "none", border: "none", cursor: "pointer", padding: 0, display: "flex", color: "#8a6a1f" }}><X size={12} /></button>
                </span>
              ))}
            </Row>
          </Col>
        )}
      </Field>
      <Field label="Notiz" hint={`(${notes.length}/500)`}>
        <textarea value={notes} rows={3} maxLength={500} onChange={(e) => setNotes(e.target.value.slice(0, 500))} placeholder="Details zum Termin …" style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
      </Field>
      <Field label="Erinnerung" hint="(optional, Tage vorher)">
        <Row style={{ marginBottom: 8 }}>
          {[0, 1, 3, 7].map((d) => (
            <ToggleButton key={d} active={reminder === String(d)} onClick={() => setReminder(String(d))}>
              {d === 0 ? "Am Tag selbst" : `${d} Tag(e) vorher`}
            </ToggleButton>
          ))}
        </Row>
        <Row>
          <input type="number" min={0} value={reminder} onChange={(e) => setReminder(e.target.value)} placeholder="Eigene Anzahl Tage" style={{ ...inputStyle, width: 170 }} />
          {reminder !== "" && <Btn kind="link" small onClick={() => setReminder("")}>Keine Erinnerung</Btn>}
        </Row>
        <p style={{ margin: "6px 0 0", fontSize: 11, color: "#a89b83" }}>
          Wird als Hervorhebung in der App angezeigt (keine Push-Benachrichtigung).
        </p>
      </Field>
      {mode !== "dates" && <Field label="Wiederholung">
        <Row style={{ marginBottom: recurring ? 8 : 0 }}>
          <ToggleButton active={!recurring} onClick={() => setRecurring(false)}>Einmalig</ToggleButton>
          <ToggleButton active={recurring} onClick={() => setRecurring(true)}><RotateCw size={13} /> Wiederkehrend</ToggleButton>
        </Row>
        {recurring && (
          <>
            <Row style={{ marginBottom: 8 }}>
              {INTERVALS.map((iv) => (
                <ToggleButton key={iv.days} active={Number(recInt) === iv.days} onClick={() => setRecInt(String(iv.days))}>{iv.label}</ToggleButton>
              ))}
            </Row>
            <input type="number" min={1} value={recInt} onChange={(e) => setRecInt(e.target.value)} placeholder="Eigene Anzahl Tage" style={{ ...inputStyle, width: 170 }} />
          </>
        )}
      </Field>}
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" onClick={submit} disabled={!title.trim() || !valid}><Check size={15} /> {event ? "Speichern" : "Anlegen"}</Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Zahlung
// ---------------------------------------------------------------------------
function PaymentForm({ payment, prefill, members, meId, onSave, onCancel }) {
  const src = payment || prefill || {};
  const [description, setDescription] = useState(src.description || "");
  const [amount, setAmount] = useState(src.amount ? String(src.amount) : "");
  const [paidBy, setPaidBy] = useState(src.paidByMemberId || meId || members[0]?.id || "");
  const [parts, setParts] = useState(src.participantMemberIds || members.map((m) => m.id));
  const [date, setDate] = useState(src.date || "");
  const amt = Number(amount);
  const ok = description.trim() && amt > 0 && paidBy && parts.length > 0;
  function submit() {
    if (!ok) return;
    onSave({
      description: description.trim(),
      amount: amt,
      paidByMemberId: paidBy,
      participantMemberIds: parts,
      date: date || toISODate(new Date()),
    });
  }
  return (
    <Col>
      <Field label="Wofür?">
        <input autoFocus value={description} onChange={(e) => setDescription(e.target.value)} onKeyDown={enterToSubmit(submit)} placeholder="z. B. Wocheneinkauf" style={inputStyle} />
      </Field>
      <Field label="Betrag">
        <input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="z. B. 60" style={inputStyle} />
      </Field>
      <Field label="Wer hat bezahlt?">
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} style={inputStyle}>
          <option value="">Auswählen …</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </Field>
      <Field label="Aufteilen auf">
        <MemberToggles members={members} value={parts} onChange={setParts} />
        {amt > 0 && parts.length > 0 && (
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8a7f6e" }}>
            {formatEUR(amt / parts.length)} pro Person
          </p>
        )}
      </Field>
      <Field label="Datum" hint="(optional, sonst heute)">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
      </Field>
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" onClick={submit} disabled={!ok}><Check size={15} /> {payment ? "Speichern" : "Erfassen"}</Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Investitionsvorschlag
// ---------------------------------------------------------------------------
function InvestmentForm({ onSave, onCancel }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [link, setLink] = useState("");
  const amt = Number(amount);
  const ok = title.trim() && amt > 0;
  return (
    <Col>
      <Field label="Was soll angeschafft werden?">
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Staubsaugerroboter" style={inputStyle} />
      </Field>
      <Field label="Geschätzter Gesamtpreis">
        <input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="z. B. 240" style={inputStyle} />
      </Field>
      <Field label="Begründung" hint="(optional)">
        <textarea value={desc} rows={3} maxLength={500} onChange={(e) => setDesc(e.target.value)} placeholder="Warum lohnt sich das für die WG?" style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
      </Field>
      <Field label="Link zum Produkt" hint="(optional)">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" style={inputStyle} />
      </Field>
      <p style={{ margin: 0, fontSize: 12, color: "#8a7f6e" }}>
        Alle stimmen mit Ja oder Nein ab. Wer mit Ja stimmt, beteiligt sich – die Kosten werden unter ihnen geteilt.
      </p>
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" disabled={!ok} onClick={() => onSave({ title: title.trim(), amount: amt, description: desc.trim(), link: link.trim() })}>
          <Check size={15} /> Vorschlagen
        </Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Schwarzes Brett: Vorschlag oder Abstimmung
// ---------------------------------------------------------------------------
function PostForm({ onSave, onCancel }) {
  const [type, setType] = useState("idea");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multi, setMulti] = useState(false);
  const [deadline, setDeadline] = useState("");
  const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
  const ok = title.trim() && (type === "idea" || cleanOpts.length >= 2);
  function submit() {
    if (!ok) return;
    onSave({
      type,
      title: title.trim().slice(0, 120),
      text: text.trim().slice(0, 1000),
      options: type === "poll" ? cleanOpts.map((t) => ({ id: uid(), text: t.slice(0, 80) })) : [],
      multi: type === "poll" && multi,
      deadline: type === "poll" && deadline ? deadline : null,
    });
  }
  return (
    <Col>
      <Row>
        <ToggleButton active={type === "idea"} onClick={() => setType("idea")}><Lightbulb size={14} /> Vorschlag</ToggleButton>
        <ToggleButton active={type === "poll"} onClick={() => setType("poll")}><Vote size={14} /> Abstimmung</ToggleButton>
      </Row>
      <Field label={type === "poll" ? "Frage" : "Titel"}>
        <input autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={type === "poll" ? "z. B. Wann machen wir den WG-Abend?" : "z. B. Gemeinsamer Putztag im Monat"} style={inputStyle} />
      </Field>
      <Field label={type === "poll" ? "Zusatzinfo" : "Beschreibung"} hint="(optional)">
        <textarea value={text} rows={3} maxLength={1000} onChange={(e) => setText(e.target.value)} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />
      </Field>
      {type === "poll" && (
        <>
          <Field label="Antwortmöglichkeiten">
            <Col gap={6}>
              {options.map((o, i) => (
                <Row key={i} gap={6} style={{ flexWrap: "nowrap" }}>
                  <input value={o} maxLength={80} onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} placeholder={`Option ${i + 1}`} style={{ ...inputStyle, padding: "7px 10px" }} />
                  {options.length > 2 && (
                    <IconBtn label="Option entfernen" onClick={() => setOptions(options.filter((_, j) => j !== i))}><X size={15} /></IconBtn>
                  )}
                </Row>
              ))}
              {options.length < 8 && (
                <Btn small onClick={() => setOptions([...options, ""])}><Plus size={13} /> Option hinzufügen</Btn>
              )}
            </Col>
          </Field>
          <Row>
            <ToggleButton active={!multi} onClick={() => setMulti(false)}>Eine Antwort</ToggleButton>
            <ToggleButton active={multi} onClick={() => setMulti(true)}>Mehrere möglich</ToggleButton>
          </Row>
          <Field label="Abstimmung bis" hint="(optional)">
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} style={inputStyle} />
          </Field>
        </>
      )}
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" disabled={!ok} onClick={submit}><Check size={15} /> Aufhängen</Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Bestand
// ---------------------------------------------------------------------------
function InventoryForm({ item, cats, usedCats, members, canCats = true, onAddCat, onRemoveCat, onSave, onCancel }) {
  const [kind, setKind] = useState(item?.kind || "product");
  const [name, setName] = useState(item?.name || "");
  const [category, setCategory] = useState(item?.category || cats[0] || "");
  const [have, setHave] = useState(item && isTracked(item) ? String(item.have) : "");
  const [soll, setSoll] = useState(item && isTracked(item) ? String(item.soll) : "");
  const [unit, setUnit] = useState(item?.unit || "");
  const [count, setCount] = useState(item?.count ? String(item.count) : "");
  const [owner, setOwner] = useState(item?.owner || "");
  const [note, setNote] = useState(item?.note || "");
  const isProduct = kind === "product";
  const ok = name.trim() && (!isProduct || (have !== "" && soll !== ""));
  function submit() {
    if (!ok) return;
    onSave({
      kind,
      name: name.trim().slice(0, 80),
      category,
      note: note.trim().slice(0, 150),
      have: isProduct ? Math.max(0, Number(have)) : null,
      soll: isProduct ? Math.max(0, Number(soll)) : null,
      unit: isProduct ? unit.trim().slice(0, 15) : "",
      count: !isProduct && count !== "" ? Math.max(1, Number(count)) : null,
      owner: !isProduct ? owner : "",
    });
  }
  return (
    <Col>
      {!item && (
        <Row>
          <ToggleButton active={isProduct} onClick={() => setKind("product")}><ShoppingCart size={14} /> Verbrauchsprodukt</ToggleButton>
          <ToggleButton active={!isProduct} onClick={() => setKind("device")}><Package size={14} /> Gegenstand / Gerät</ToggleButton>
        </Row>
      )}
      <Field label={isProduct ? "Produkt" : "Gegenstand / Gerät"}>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enterToSubmit(submit)} placeholder={isProduct ? "z. B. Spülmaschinentabs" : "z. B. Staubsauger"} style={inputStyle} />
      </Field>
      <Field label="Kategorie">
        <CategoryPicker cats={cats} value={category} onChange={setCategory} onAdd={onAddCat} onRemove={onRemoveCat} usedKeys={usedCats} canEdit={canCats} />
      </Field>
      {isProduct ? (
        <Field label="Bestand">
          <Row gap={8} style={{ flexWrap: "nowrap" }}>
            <div style={{ flex: 1 }}><label style={labelStyle}>Haben (aktuell)</label><input type="number" min={0} value={have} onChange={(e) => setHave(e.target.value)} style={inputStyle} /></div>
            <div style={{ flex: 1 }}><label style={labelStyle}>Soll (Mindestbestand)</label><input type="number" min={0} value={soll} onChange={(e) => setSoll(e.target.value)} style={inputStyle} /></div>
            <div style={{ width: 90 }}><label style={labelStyle}>Einheit</label><input value={unit} maxLength={15} onChange={(e) => setUnit(e.target.value)} placeholder="Packungen" style={inputStyle} /></div>
          </Row>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8a7f6e" }}>
            Fällt „Haben“ unter „Soll“, kommt das Produkt automatisch auf die Einkaufsliste – ein Status muss nicht gesetzt werden.
          </p>
        </Field>
      ) : (
        <>
          <Field label="Anzahl" hint="(optional)">
            <input type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} placeholder="z. B. 2" style={{ ...inputStyle, width: 120 }} />
          </Field>
          <Field label="Gehört" hint="(optional)">
            <select value={owner} onChange={(e) => setOwner(e.target.value)} style={inputStyle}>
              <option value="">Gemeinsam / WG</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
        </>
      )}
      <Field label="Notiz" hint="(optional)">
        <input value={note} maxLength={150} onChange={(e) => setNote(e.target.value)} placeholder={isProduct ? "z. B. Marke, wo kaufen" : "z. B. Standort, Zustand, Modell"} style={inputStyle} />
      </Field>
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" onClick={submit} disabled={!ok}><Check size={15} /> {item ? "Speichern" : "Hinzufügen"}</Btn>
      </Row>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Mitglieder & Profil & Login
// ---------------------------------------------------------------------------
function MembersPanel({ members, meId, canManage, onAdd, onRemove }) {
  const [name, setName] = useState("");
  function add() {
    const n = name.trim();
    if (!n) return;
    onAdd(n);
    setName("");
  }
  return (
    <Col>
      <Col gap={8}>
        {members.map((m) => (
          <Row key={m.id} gap={10} style={{ flexWrap: "nowrap" }}>
            <Avatar m={m} size={28} />
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
              {m.name}
              {m.id === meId && <span style={{ color: "#8a7f6e", fontWeight: 400 }}> (du)</span>}
            </span>
            {m.isAdmin && <span style={badgeStyle}>Admin</span>}
            {m.locked && <span style={{ ...badgeStyle, background: "#F8E1DB", color: "#9A3A25" }}>gesperrt</span>}
            {m.pinHash && <span title="Mit PIN geschützt" style={{ display: "flex", color: "#8a7f6e" }}><Lock size={13} /></span>}
            {canManage && m.id !== meId && <ConfirmDelete label={`${m.name} entfernen`} onConfirm={() => onRemove(m.id)} />}
          </Row>
        ))}
      </Col>
      {canManage && <Field label="Weitere Person anlegen">
        <Row gap={8} style={{ flexWrap: "nowrap" }}>
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enterToSubmit(add)} placeholder="Name" style={inputStyle} />
          <Btn kind="primary" onClick={add} disabled={!name.trim()}>Hinzufügen</Btn>
        </Row>
      </Field>}
      {!canManage && <p style={{ margin: 0, fontSize: 12, color: "#9A3A25" }}>Mitglieder anlegen oder entfernen ist für dein Profil gesperrt.</p>}
      <p style={{ margin: 0, fontSize: 12, color: "#8a7f6e" }}>
        Beim Entfernen verschwindet die Person aus Rotationen und Ausgaben; ihre Beiträge im Verlauf bleiben stehen.
      </p>
    </Col>
  );
}

function ProfilePanel({ me, canClaimAdmin, onClaimAdmin, onSetPin, onLogout, onClose }) {
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const valid = /^\d{4,8}$/.test(pin);
  return (
    <Col>
      <Row gap={12}>
        <Avatar m={me} size={40} />
        <div>
          <div className="fb-display" style={{ fontSize: 18, fontWeight: 700 }}>{me.name}</div>
          <div style={{ fontSize: 12, color: "#8a7f6e" }}>{me.pinHash ? "PIN gesetzt" : "Kein PIN gesetzt"}</div>
        </div>
      </Row>
      <Field label="PIN festlegen oder ändern" hint="(4–8 Ziffern)">
        <Row gap={8} style={{ flexWrap: "nowrap" }}>
          <input
            type="password" inputMode="numeric" value={pin} maxLength={8}
            onChange={(e) => { setPin(e.target.value.replace(/\D/g, "")); setMsg(""); }}
            placeholder="PIN" style={inputStyle}
          />
          <Btn kind="primary" disabled={!valid} onClick={() => { onSetPin(pin); setPin(""); setMsg("PIN gespeichert."); }}>Speichern</Btn>
        </Row>
        {me.pinHash && !me.isAdmin && <Btn kind="link" small style={{ marginTop: 6 }} onClick={() => { onSetPin(""); setMsg("PIN entfernt."); }}>PIN entfernen</Btn>}
        {msg && <p style={{ margin: "6px 0 0", fontSize: 12, color: "#3B5A3F" }}>{msg}</p>}
      </Field>
      {me.isAdmin && <p style={{ margin: 0, fontSize: 13, color: "#3B5A3F", fontWeight: 700 }}><Shield size={13} style={{ verticalAlign: -2 }} /> Du bist Admin. Den Admin-Bereich findest du als Tab oben.</p>}
      {canClaimAdmin && (
        <div style={{ padding: "10px 12px", borderRadius: 8, background: "#F3E7C9" }}>
          <div style={{ fontSize: 13, color: "#5c5346", marginBottom: 8 }}>
            Noch hat niemand Admin-Rechte. Wer zuerst „Admin werden“ drückt, bekommt sie – mach das also, bevor du die App weitergibst. Dafür brauchst du eine PIN.
          </div>
          <Btn kind="primary" small disabled={!me.pinHash} onClick={onClaimAdmin}><Shield size={13} /> Admin werden</Btn>
          {!me.pinHash && <span style={{ fontSize: 12, color: "#9A3A25", marginLeft: 8 }}>Setze zuerst oben eine PIN.</span>}
        </div>
      )}
      <p style={{ margin: 0, fontSize: 12, color: "#8a7f6e" }}>
        Die PIN verhindert, dass jemand versehentlich als du auftritt. Sie ist kein echter Sicherheitsschutz – verwendet keine PIN, die ihr auch woanders nutzt.
      </p>
      <Row style={{ justifyContent: "space-between" }}>
        <Btn onClick={onLogout}><LogOut size={14} /> Abmelden</Btn>
        <Btn onClick={onClose}>Schließen</Btn>
      </Row>
    </Col>
  );
}

function LoginScreen({ members, loading, selfSignup, notice, onLogin, onCreate }) {
  const [picked, setPicked] = useState(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [newPin, setNewPin] = useState("");

  function tryLogin(m, p) {
    if (m.pinHash && hashPin(p) !== m.pinHash) {
      setErr("PIN stimmt nicht.");
      return;
    }
    onLogin(m.id);
  }
  function create() {
    const n = name.trim();
    if (!n) return;
    if ((newPin || members.length === 0) && !/^\d{4,8}$/.test(newPin)) {
      setErr(members.length === 0 ? "Das erste Konto wird Admin und braucht eine PIN (4–8 Ziffern)." : "Die PIN muss aus 4–8 Ziffern bestehen (oder leer bleiben).");
      return;
    }
    onCreate(n, newPin);
  }

  return (
    <div style={{ maxWidth: 440, margin: "6vh auto 0" }}>
      <div className="fb-card" style={{ padding: "28px 24px" }}>
        <div className="fb-pin" style={{ background: "#B14B33" }} />
        <h1 className="fb-display" style={{ margin: "0 0 4px", fontSize: 30, color: "#2B2620" }}>Aufgabenbrett</h1>
        <p style={{ margin: "0 0 20px", color: "#8a7f6e", fontSize: 14 }}>Wer bist du?</p>
        {notice && <p style={{ margin: "0 0 16px", fontSize: 13, color: "#9A3A25", fontWeight: 700 }}>{notice}</p>}

        {loading && <p style={{ color: "#8a7f6e", fontSize: 14 }}>Lädt …</p>}

        {!loading && !picked && !creating && (
          <Col gap={8}>
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={!!m.locked && !m.isAdmin}
                onClick={() => { setErr(""); setPin(""); if (m.pinHash) setPicked(m); else onLogin(m.id); }}
                style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderRadius: 10, border: "1.5px solid #ddd3c0", background: "#fff", cursor: m.locked && !m.isAdmin ? "not-allowed" : "pointer", textAlign: "left", opacity: m.locked && !m.isAdmin ? 0.5 : 1 }}
              >
                <Avatar m={m} size={32} />
                <span style={{ fontSize: 15, fontWeight: 600, color: "#2B2620", flex: 1 }}>{m.name}</span>
                {m.locked && !m.isAdmin ? <span style={{ fontSize: 12, color: "#9A3A25", fontWeight: 700 }}>gesperrt</span> : m.pinHash && <Lock size={14} color="#8a7f6e" />}
              </button>
            ))}
            {members.length === 0 && <p style={{ margin: 0, fontSize: 14, color: "#8a7f6e" }}>Noch niemand angelegt – leg das erste Konto an.</p>}
            {(selfSignup || members.length === 0) ? (
              <Btn kind="primary" style={{ marginTop: 8 }} onClick={() => { setCreating(true); setErr(""); }}>
                <UserRound size={15} /> {members.length === 0 ? "Erstes Konto anlegen" : "Neu hier? Konto anlegen"}
              </Btn>
            ) : (
              <p style={{ margin: "8px 0 0", fontSize: 12, color: "#8a7f6e" }}>Neue Konten legt ein Admin an.</p>
            )}
          </Col>
        )}

        {picked && (
          <Col>
            <Row gap={10}><Avatar m={picked} size={32} /><strong>{picked.name}</strong></Row>
            <Field label="PIN">
              <input
                autoFocus type="password" inputMode="numeric" value={pin} maxLength={8}
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, "")); setErr(""); }}
                onKeyDown={enterToSubmit(() => tryLogin(picked, pin))} style={inputStyle}
              />
            </Field>
            {err && <p style={{ margin: 0, fontSize: 13, color: "#B14B33" }}>{err}</p>}
            <Row style={{ justifyContent: "flex-end" }}>
              <Btn onClick={() => { setPicked(null); setErr(""); }}>Zurück</Btn>
              <Btn kind="primary" onClick={() => tryLogin(picked, pin)}>Anmelden</Btn>
            </Row>
          </Col>
        )}

        {creating && (
          <Col>
            <Field label="Dein Name">
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Victor" style={inputStyle} />
            </Field>
            <Field label="PIN" hint="(optional, 4–8 Ziffern)">
              <input type="password" inputMode="numeric" value={newPin} maxLength={8} onChange={(e) => { setNewPin(e.target.value.replace(/\D/g, "")); setErr(""); }} onKeyDown={enterToSubmit(create)} style={inputStyle} />
            </Field>
            {err && <p style={{ margin: 0, fontSize: 13, color: "#B14B33" }}>{err}</p>}
            <Row style={{ justifyContent: "flex-end" }}>
              <Btn onClick={() => { setCreating(false); setErr(""); }}>Zurück</Btn>
              <Btn kind="primary" disabled={!name.trim()} onClick={create}>Konto anlegen</Btn>
            </Row>
          </Col>
        )}
      </div>
      <p style={{ color: "#F0E4CE", fontSize: 12, textAlign: "center", marginTop: 14 }}>
        Die Anmeldung zeigt nur, wer was ändert – sie ist kein hoher Sicherheitsschutz.
      </p>
    </div>
  );
}
function CheckButton({ checked, onClick, label, as = "button" }) {
  const style = {
    width: 22,
    height: 22,
    borderRadius: 6,
    flexShrink: 0,
    border: checked ? "2px solid #4A6B4F" : "2px solid #c2b8a3",
    background: checked ? "#4A6B4F" : "#fff",
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    padding: 0,
    boxSizing: "border-box",
  };
  const icon = checked ? <Check size={14} strokeWidth={3} /> : null;
  if (as === "span") {
    return (
      <span aria-hidden="true" style={style}>
        {icon}
      </span>
    );
  }
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onClick}
      style={style}
    >
      {icon}
    </button>
  );
}

function Modal({ title, onClose, children, wide }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(43,38,32,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 50,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#FAF6EE",
          borderRadius: 12,
          padding: 24,
          width: "100%",
          maxWidth: wide ? 520 : 400,
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 40px rgba(0,0,0,0.3)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 16,
          }}
        >
          <h2 className="fb-display" style={{ margin: 0, fontSize: 20, color: "#2B2620" }}>
            {title}
          </h2>
          <button
            onClick={onClose}
            aria-label="Schließen"
            style={{ background: "none", border: "none", cursor: "pointer", color: "#8a7f6e" }}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function MonthCalendar({ calendarMonth, setCalendarMonth, monthEventDays }) {
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const today = new Date();
  const isCurrentMonth =
    today.getFullYear() === year && today.getMonth() === month;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0
  const weekdayLabels = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const monthLabel = calendarMonth.toLocaleDateString("de-DE", {
    month: "long",
    year: "numeric",
  });

  function changeMonth(delta) {
    const d = new Date(year, month + delta, 1);
    setCalendarMonth(d);
  }

  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(day);

  return (
    <div
      className="fb-card"
      style={{ padding: 18, marginBottom: 28 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 14,
        }}
      >
        <h3
          className="fb-display"
          style={{ margin: 0, fontSize: 18, color: "#2B2620", textTransform: "capitalize" }}
        >
          {monthLabel}
        </h3>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="Vorheriger Monat"
            style={calendarNavBtnStyle}
          >
            ‹
          </button>
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => {
                const d = new Date();
                d.setDate(1);
                d.setHours(0, 0, 0, 0);
                setCalendarMonth(d);
              }}
              style={{ ...calendarNavBtnStyle, width: "auto", padding: "0 10px", fontSize: 12 }}
            >
              Heute
            </button>
          )}
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="Nächster Monat"
            style={calendarNavBtnStyle}
          >
            ›
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {weekdayLabels.map((w) => (
          <div
            key={w}
            style={{
              textAlign: "center",
              fontSize: 11,
              fontWeight: 700,
              color: "#a89b83",
              padding: "2px 0 6px",
            }}
          >
            {w}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={`empty-${i}`} />;
          const dayEvents = monthEventDays[day] || [];
          const isToday = isCurrentMonth && today.getDate() === day;
          return (
            <div
              key={day}
              title={dayEvents.map((e) => e.title).join(", ")}
              style={{
                minHeight: 46,
                borderRadius: 6,
                padding: "4px 4px",
                background: dayEvents.length ? "#F3E7C9" : "transparent",
                border: isToday ? "2px solid #B14B33" : "1px solid #eee2cf",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  fontWeight: isToday ? 800 : 600,
                  color: "#2B2620",
                }}
              >
                {day}
              </span>
              {dayEvents.slice(0, 2).map((e, idx) => (
                <span
                  key={idx}
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    color: "#8a6a1f",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {e.title}
                </span>
              ))}
              {dayEvents.length > 2 && (
                <span style={{ fontSize: 9, color: "#a89b83" }}>
                  +{dayEvents.length - 2} mehr
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TabButton({ active, onClick, children, badge }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "9px 16px",
        borderRadius: 999,
        border: "none",
        background: active ? "#FAF6EE" : "rgba(250,246,238,0.25)",
        color: active ? "#2B2620" : "#FAF6EE",
        fontSize: 14,
        fontWeight: 700,
        cursor: "pointer",
      }}
    >
      {children}
      {badge > 0 && (
        <span style={{ background: "#B14B33", color: "#FAF6EE", borderRadius: 999, fontSize: 11, fontWeight: 700, minWidth: 18, height: 18, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>
          {badge}
        </span>
      )}
    </button>
  );
}

function ToggleButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "8px 14px",
        borderRadius: 999,
        border: active ? "1.5px solid #3B4A3A" : "1.5px solid #ddd3c0",
        background: active ? "#3B4A3A" : "#FAF6EE",
        color: active ? "#FAF6EE" : "#2B2620",
        fontSize: 13,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

const inputStyle = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: 8,
  border: "1.5px solid #ddd3c0",
  fontSize: 14,
  fontFamily: "'Inter', sans-serif",
  boxSizing: "border-box",
  background: "#fff",
  color: "#2B2620",
};

const labelStyle = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: 0.3,
  color: "#8a7f6e",
  marginBottom: 6,
};

const primaryBtnStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#3B4A3A",
  color: "#FAF6EE",
  border: "none",
  borderRadius: 8,
  padding: "10px 18px",
  fontWeight: 700,
  fontSize: 14,
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const orderBtnStyle = {
  width: 28,
  height: 28,
  borderRadius: 6,
  border: "1.5px solid #ddd3c0",
  background: "#FAF6EE",
  color: "#2B2620",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 0,
};

const badgeStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  fontSize: 11,
  fontWeight: 700,
  color: "#8a6a1f",
  background: "#F3E7C9",
  borderRadius: 999,
  padding: "3px 8px",
};

const calendarNavBtnStyle = {
  width: 28,
  height: 28,
  borderRadius: 6,
  border: "1.5px solid #ddd3c0",
  background: "#fff",
  color: "#2B2620",
  fontSize: 16,
  fontWeight: 700,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

// ---------------------------------------------------------------------------
// Persönliche Anmeldung merken (nur auf diesem Gerät / diesem Account)
// ---------------------------------------------------------------------------
async function loadMe() {
  try {
    const r = await window.storage.get(ME_KEY, false);
    if (r?.value) return JSON.parse(r.value).memberId || null;
  } catch (e) {}
  try {
    const v = window.localStorage?.getItem(ME_KEY);
    if (v) return JSON.parse(v).memberId || null;
  } catch (e) {}
  return null;
}
async function saveMe(memberId) {
  const value = JSON.stringify({ memberId });
  try { await window.storage.set(ME_KEY, value, false); } catch (e) {}
  try { window.localStorage?.setItem(ME_KEY, value); } catch (e) {}
}
async function clearMe() {
  try { await window.storage.delete?.(ME_KEY, false); } catch (e) {}
  try { await window.storage.set(ME_KEY, JSON.stringify({ memberId: null }), false); } catch (e) {}
  try { window.localStorage?.removeItem(ME_KEY); } catch (e) {}
}

export default function AufgabenBrett() {
  const [data, setData] = useState(() => normalize());
  const dataRef = useRef(data);
  const meRef = useRef(null);
  const loginRef = useRef(null);
  const queueRef = useRef(Promise.resolve());
  const [loading, setLoading] = useState(true);
  const [loginId, setLoginId] = useState(null);
  const [actAsId, setActAsId] = useState(null);
  const [tab, setTab] = useState("aufgaben");
  const [modal, setModal] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const { members } = data;
  const byId = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m])), [members]);
  const nameOf = (id) => byId[id]?.name || "";
  // loginId = wer sich angemeldet hat; actAsId = Admin handelt gerade als diese Person
  const loginMember = byId[loginId] || null;
  const blocked = !!loginMember && !!loginMember.locked && !loginMember.isAdmin;
  const realMe = blocked ? null : loginMember;
  const actMember = realMe?.isAdmin && actAsId ? byId[actAsId] || null : null;
  const me = actMember || realMe;
  const meId = me ? me.id : null;
  meRef.current = meId;
  loginRef.current = realMe ? realMe.id : null;

  // ---- Laden + Polling ------------------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      let loaded = normalize();
      try {
        const r = await window.storage.get(STORAGE_KEY, true);
        if (r?.value) loaded = normalize(JSON.parse(r.value));
      } catch (e) { /* erster Start: Key existiert noch nicht */ }
      const stored = await loadMe();
      if (!alive) return;
      dataRef.current = loaded;
      setData(loaded);
      if (stored && loaded.members.some((m) => m.id === stored)) setLoginId(stored);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    async function poll() {
      try {
        const r = await window.storage.get(STORAGE_KEY, true);
        if (!r?.value) return;
        const remote = normalize(JSON.parse(r.value));
        if ((remote.rev || 0) > (dataRef.current.rev || 0)) {
          dataRef.current = remote;
          setData(remote);
        }
      } catch (e) {}
    }
    const t = setInterval(poll, 15000);
    const onVis = () => { if (!document.hidden) poll(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  // ---- Zentrale Schreibfunktion ------------------------------------------
  // Holt vor jeder Änderung den neuesten Stand, wendet die Änderung darauf an
  // und schreibt zurück. Änderungen laufen nacheinander (Warteschlange).
  function commit(mutator, logText) {
    const run = async () => {
      setSaving(true);
      let base = dataRef.current;
      try {
        const r = await window.storage.get(STORAGE_KEY, true);
        if (r?.value) {
          const remote = normalize(JSON.parse(r.value));
          if ((remote.rev || 0) >= (base.rev || 0)) base = remote;
        }
      } catch (e) {}
      const next = mutator(base);
      if (!next) { setSaving(false); return false; }
      const text = typeof logText === "function" ? logText(base, next) : logText;
      const actor = base.members.find((m) => m.id === meRef.current);
      const via = loginRef.current && loginRef.current !== meRef.current
        ? base.members.find((m) => m.id === loginRef.current)?.name || null
        : null;
      const history = text
        ? [{ id: uid(), ts: Date.now(), by: actor?.id || null, byName: actor?.name || "Unbekannt", ...(via ? { via } : {}), text }, ...next.history].slice(0, 400)
        : next.history;
      const final = normalize({
        ...next,
        rev: (base.rev || 0) + 1,
        history,
        requests: next.requests.filter(
          (r) => r.status === "open" || Date.now() - (r.resolvedAt || 0) < 14 * 86400000
        ),
      });
      dataRef.current = final;
      setData(final);
      try {
        const res = await window.storage.set(STORAGE_KEY, JSON.stringify(final), true);
        if (!res) throw new Error("no result");
        setError(null);
      } catch (e) {
        setError("Speichern fehlgeschlagen. Die Änderung ist nur auf diesem Gerät sichtbar.");
      }
      setSaving(false);
      return true;
    };
    const p = queueRef.current.then(run, run);
    queueRef.current = p.catch(() => {});
    return p;
  }

  // ---- Rechte -------------------------------------------------------------
  function allow(key) {
    const d = dataRef.current;
    const m = d.members.find((x) => x.id === meRef.current);
    if (canDo(d, m, key)) return true;
    setError("Das ist für dein Profil gesperrt. Frag einen Admin.");
    setTimeout(() => setError(null), 4000);
    return false;
  }

  // ---- Anmeldung -------------------------------------------------------
  function login(id) { setLoginId(id); setActAsId(null); saveMe(id); setTab("aufgaben"); }
  async function logout() { setLoginId(null); setActAsId(null); setModal(null); await clearMe(); }
  async function createAccount(name, pin) {
    const cur = dataRef.current;
    if (cur.members.length > 0 && cur.settings.selfSignup === false) return;
    const id = uid();
    await commit(
      (d) => ({
        ...d,
        members: [
          ...d.members,
          { id, name, color: MEMBER_COLORS[d.members.length % MEMBER_COLORS.length], ...(pin ? { pinHash: hashPin(pin) } : {}), ...(d.members.length === 0 ? { isAdmin: true } : {}) },
        ],
      }),
      `${name} ist der WG beigetreten`
    );
    login(id);
  }
  function addMember(name) {
    if (!allow("members")) return;
    commit(
      (d) => ({
        ...d,
        members: [...d.members, { id: uid(), name, color: MEMBER_COLORS[d.members.length % MEMBER_COLORS.length] }],
      }),
      `hat ${name} als Mitglied hinzugefügt`
    );
  }
  function removeMember(id) {
    if (!allow("members")) return;
    commit(
      (d) => {
        const tasks = d.tasks
          .map((t) => ({
            ...t,
            fixedMemberId: t.fixedMemberId === id ? "" : t.fixedMemberId,
            rotationMemberIds: (t.rotationMemberIds || []).filter((x) => x !== id),
          }))
          .filter((t) => t.mode !== "rotation" || t.rotationMemberIds.length > 0);
        const payments = d.payments
          .map((p) => ({ ...p, participantMemberIds: p.participantMemberIds.filter((x) => x !== id) }))
          .filter((p) => p.participantMemberIds.length > 0);
        return {
          ...d,
          members: d.members.filter((m) => m.id !== id),
          tasks,
          payments,
          requests: d.requests.filter((r) => r.requesterId !== id && r.targetId !== id),
        };
      },
      (d) => `hat ${d.members.find((m) => m.id === id)?.name || "ein Mitglied"} entfernt`
    );
  }
  function setPin(pin) {
    commit(
      (d) => ({
        ...d,
        members: d.members.map((m) => {
          if (m.id !== meRef.current) return m;
          const c = { ...m };
          if (pin) c.pinHash = hashPin(pin);
          else delete c.pinHash;
          return c;
        }),
      }),
      pin ? "hat eine PIN gesetzt" : "hat die PIN entfernt"
    );
  }

  // ---- Aufgaben ------------------------------------------------------------
  function saveTask(existingId, taskData, formDue) {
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
      (d) =>
        updateTaskState(taskId, (st) => {
          nowDone = !st.done;
          return st.done ? { ...st, done: false, doneAt: null, doneBy: null } : { ...st, done: true, doneAt: new Date().toISOString(), doneBy: meRef.current };
        })(d),
      (d) => `hat „${d.tasks.find((t) => t.id === taskId)?.name || ""}“ ${nowDone ? "als erledigt markiert" : "wieder geöffnet"}`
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
  function refillItem(id, amount) {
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
      }),
      (d) => {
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

  // ---- Admin ------------------------------------------------------------------
  const adminIn = (d) => !!d.members.find((m) => m.id === loginRef.current)?.isAdmin;
  const permLabel = (key) => PERMS.find((x) => x.key === key)?.label || key;
  function claimAdmin() {
    commit((d) => {
      if (d.members.some((m) => m.isAdmin)) return null;
      const m = d.members.find((x) => x.id === loginRef.current);
      if (!m || !m.pinHash) return null;
      return { ...d, members: d.members.map((x) => (x.id === m.id ? { ...x, isAdmin: true } : x)) };
    }, "ist jetzt Admin");
  }
  function adminSetPerm(scope, key, value) {
    commit(
      (d) => {
        if (!adminIn(d)) return null;
        if (scope === "global") {
          const perms = { ...d.settings.perms };
          if (value === null) delete perms[key]; else perms[key] = value;
          return { ...d, settings: { ...d.settings, perms } };
        }
        return {
          ...d,
          members: d.members.map((m) => {
            if (m.id !== scope) return m;
            const perms = { ...(m.perms || {}) };
            if (value === null) delete perms[key]; else perms[key] = value;
            return { ...m, perms };
          }),
        };
      },
      (d) => scope === "global"
        ? `hat „${permLabel(key)}“ für alle ${value === false ? "gesperrt" : "freigegeben"}`
        : `hat „${permLabel(key)}“ für ${d.members.find((m) => m.id === scope)?.name || "?"} ${value === null ? "auf Standard gesetzt" : value ? "freigegeben" : "gesperrt"}`
    );
  }
  function adminSetSelfSignup(v) {
    commit((d) => (adminIn(d) ? { ...d, settings: { ...d.settings, selfSignup: v } } : null),
      v ? "hat die Selbstanmeldung neuer Konten erlaubt" : "hat die Selbstanmeldung neuer Konten gesperrt");
  }
  function adminSetLocked(id, v) {
    commit(
      (d) => {
        const t = d.members.find((m) => m.id === id);
        if (!adminIn(d) || !t || t.isAdmin) return null;
        return { ...d, members: d.members.map((m) => (m.id === id ? { ...m, locked: v } : m)) };
      },
      (d) => `hat das Profil von ${d.members.find((m) => m.id === id)?.name || "?"} ${v ? "gesperrt" : "entsperrt"}`
    );
  }
  function adminResetPin(id) {
    commit(
      (d) => {
        const t = d.members.find((m) => m.id === id);
        if (!adminIn(d) || !t || t.isAdmin) return null;
        return { ...d, members: d.members.map((m) => { if (m.id !== id) return m; const c = { ...m }; delete c.pinHash; return c; }) };
      },
      (d) => `hat die PIN von ${d.members.find((m) => m.id === id)?.name || "?"} zurückgesetzt`
    );
  }
  function adminSetAdmin(id, v) {
    commit(
      (d) => {
        const t = d.members.find((m) => m.id === id);
        if (!adminIn(d) || !t) return null;
        if (v && !t.pinHash) return null; // Admins brauchen eine PIN
        if (!v && d.members.filter((m) => m.isAdmin && m.id !== id).length === 0) return null; // mindestens ein Admin
        return { ...d, members: d.members.map((m) => (m.id === id ? { ...m, isAdmin: v, ...(v ? { locked: false } : {}) } : m)) };
      },
      (d) => `hat ${d.members.find((m) => m.id === id)?.name || "?"} ${v ? "zum Admin gemacht" : "die Admin-Rechte entzogen"}`
    );
  }
  async function adminActAs(id) {
    if (!adminIn(dataRef.current)) return;
    await commit((d) => ({ ...d }), (d) => `hat sich als ${d.members.find((m) => m.id === id)?.name || "?"} eingeloggt (Admin)`);
    setActAsId(id);
    setModal(null);
    setTab("aufgaben");
  }
  function stopActing() { setActAsId(null); setModal(null); setTab("admin"); }

  // ---- Abgeleitete Zähler (Badges) -------------------------------------------------------------
  const today = toISODate(new Date());
  const incoming = data.requests.filter((r) => r.status === "open" && r.targetId === meId && requestValid(r, data.tasks));
  const openPolls = data.posts.filter((p) => p.type === "poll" && !p.closed && !(p.deadline && p.deadline < today) && !(p.votes?.[meId]?.length));
  const openInv = data.investments.filter((i) => i.status === "open" && !i.votes?.[meId]);
  const badges = { aufgaben: incoming.length, brett: openPolls.length, zahlungen: openInv.length };

  const app = {
    data, me, meId, byId, nameOf, modal, setModal, tab,
    can: (key) => canDo(data, me, key), isAdmin: !!realMe?.isAdmin, realMe, actMember,
    claimAdmin, adminSetPerm, adminSetSelfSignup, adminSetLocked, adminResetPin, adminSetAdmin, adminActAs,
    commit, saveTask, removeTask, toggleDone, toggleCheckItem, resetChecklist, savePostpone, claimTask,
    sendRequest, respondRequest, withdrawRequest,
    saveEvent, removeEvent, importMuell,
    savePayment, removePayment, addInvestment, voteInvestment, decideInvestment, removeInvestment,
    addPost, votePoll, voteIdea, closePost, removePost, addComment,
    saveItem, setHave, refillItem, claimItem, unclaimItem, removeItem, addCat, removeCat,
    addMember, removeMember, setPin,
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "radial-gradient(circle at 20% 20%, #C4986B 0%, #B8916A 45%, #A97F58 100%)",
        fontFamily: "'Inter', 'Segoe UI', sans-serif",
        padding: "clamp(16px, 4vw, 40px)",
        boxSizing: "border-box",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Inter:wght@400;500;600;700&family=Caveat:wght@600;700&display=swap');
        .fb-display { font-family: 'Fraunces', serif; }
        .fb-hand { font-family: 'Caveat', cursive; }
        .fb-card { background: #FAF6EE; border-radius: 4px; box-shadow: 0 10px 20px -8px rgba(43,38,32,0.35), 0 2px 4px rgba(43,38,32,0.15); position: relative; }
        .fb-pin { width: 14px; height: 14px; border-radius: 50%; position: absolute; top: -7px; left: 50%; transform: translateX(-50%); box-shadow: 0 3px 4px rgba(0,0,0,0.35), inset 0 -2px 2px rgba(0,0,0,0.2); }
        button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 3px solid #D9A441; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
      `}</style>

      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        {!me ? (
          <LoginScreen
            members={members} loading={loading} selfSignup={data.settings.selfSignup !== false}
            notice={blocked ? "Dein Profil ist gesperrt. Frag einen Admin." : null}
            onLogin={login} onCreate={createAccount}
          />
        ) : (
          <>
            <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, marginBottom: 24 }}>
              <div>
                <h1 className="fb-display" style={{ fontSize: "clamp(28px, 5vw, 42px)", color: "#FAF6EE", margin: 0, fontWeight: 700, textShadow: "0 2px 6px rgba(0,0,0,0.25)" }}>
                  Aufgabenbrett
                </h1>
                <p style={{ color: "#F0E4CE", margin: "4px 0 0", fontSize: 14, fontWeight: 500 }}>
                  {saving ? "Speichert …" : "Wer macht was — für alle sichtbar"}
                </p>
              </div>
              <Row gap={8}>
                <Btn kind="light" onClick={() => setModal({ type: "members" })}><Users size={15} /> Mitglieder</Btn>
                <Btn kind="primary" onClick={() => setModal({ type: "profile" })} aria-label="Mein Profil">
                  <Avatar m={me} size={22} /> {me.name}
                </Btn>
              </Row>
            </header>

            {actMember && (
              <div style={{ background: "#D9A441", color: "#2B2620", padding: "10px 16px", borderRadius: 8, marginBottom: 20, fontSize: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <Shield size={16} />
                <span>Du handelst als <strong>{actMember.name}</strong>. Alles, was du tust, steht im Verlauf mit deinem Admin-Namen.</span>
                <Btn small kind="primary" style={{ marginLeft: "auto" }} onClick={stopActing}>Zurück zu {realMe.name}</Btn>
              </div>
            )}

            <Row gap={8} style={{ marginBottom: 24 }}>
              {[
                ["aufgaben", ClipboardList, "Aufgaben"],
                ["termine", CalendarDays, "Termine"],
                ["zahlungen", Wallet, "Zahlungen"],
                ["brett", Megaphone, "Schwarzes Brett"],
                ["bestand", Package, "Bestand"],
                ["verlauf", History, "Verlauf"],
                ...(realMe?.isAdmin && !actMember ? [["admin", Shield, "Admin"]] : []),
              ].map(([key, Icon, label]) => (
                <TabButton key={key} active={tab === key} onClick={() => setTab(key)} badge={badges[key]}>
                  <Icon size={15} /> {label}
                </TabButton>
              ))}
            </Row>

            {error && (
              <div style={{ background: "#B14B33", color: "#FAF6EE", padding: "10px 16px", borderRadius: 8, marginBottom: 20, fontSize: 14 }}>
                {error}
              </div>
            )}

            {tab === "aufgaben" && <TasksTab app={app} />}
            {tab === "termine" && <EventsTab app={app} />}
            {tab === "zahlungen" && <PaymentsTab app={app} />}
            {tab === "brett" && <BoardTab app={app} />}
            {tab === "bestand" && <InventoryTab app={app} />}
            {tab === "verlauf" && <HistoryTab app={app} />}
            {tab === "admin" && app.isAdmin && !actMember && <AdminTab app={app} />}
          </>
        )}
      </div>

      {me && <Modals app={app} logout={logout} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modale
// ---------------------------------------------------------------------------
function Modals({ app, logout }) {
  const { data, modal, setModal, me } = app;
  if (!modal) return null;
  const close = () => setModal(null);

  if (modal.type === "members")
    return (
      <Modal title="Mitglieder" onClose={close}>
        <MembersPanel members={data.members} meId={me.id} canManage={app.can("members")} onAdd={app.addMember} onRemove={app.removeMember} />
      </Modal>
    );
  if (modal.type === "profile")
    return (
      <Modal title="Mein Profil" onClose={close}>
        <ProfilePanel me={me} canClaimAdmin={!data.members.some((m) => m.isAdmin)} onClaimAdmin={app.claimAdmin} onSetPin={app.setPin} onLogout={logout} onClose={close} />
      </Modal>
    );
  if (modal.type === "taskForm") {
    const task = modal.id ? data.tasks.find((t) => t.id === modal.id) : null;
    return (
      <Modal title={task ? "Aufgabe bearbeiten" : "Neue Aufgabe"} onClose={close} wide>
        <TaskForm task={task} members={data.members} onCancel={close} onSave={(td, due) => app.saveTask(task?.id || null, td, due)} />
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
        <RequestForm kind={modal.kind} task={task} tasks={data.tasks} members={data.members} meId={me.id} onCancel={close} onSend={app.sendRequest} />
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
          payment={p} prefill={modal.prefill} members={data.members} meId={me.id} onCancel={close}
          onSave={(v) => app.savePayment(p?.id || null, v, modal.investmentId || null)}
        />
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

// ---------------------------------------------------------------------------
// Aufgaben
// ---------------------------------------------------------------------------
function TaskStatusLine({ view }) {
  const st = STATUS_STYLE[view.status];
  if (!statusLabel(view)) return null;
  return (
    <p style={{ margin: "8px 0 0", fontSize: 12, fontWeight: 700, color: st.text }}>
      {statusLabel(view)}
      {view.state.postponedFrom ? ` · verschoben von ${formatShortDate(view.state.postponedFrom)}` : ""}
    </p>
  );
}

function RequestsPanel({ app }) {
  const { data, me, nameOf } = app;
  const mine = data.requests.filter((r) => r.requesterId === me.id || r.targetId === me.id);
  const open = mine.filter((r) => r.status === "open" && requestValid(r, data.tasks));
  const recent = mine
    .filter((r) => r.status !== "open" && r.requesterId === me.id && Date.now() - (r.resolvedAt || 0) < 3 * 86400000)
    .slice(0, 3);
  if (open.length === 0 && recent.length === 0) return null;
  const statusText = { accepted: "angenommen", declined: "abgelehnt", expired: "nicht mehr gültig", withdrawn: "zurückgezogen" };
  return (
    <div className="fb-card" style={{ padding: "16px 18px", marginBottom: 24 }}>
      <div className="fb-display" style={{ fontSize: 17, fontWeight: 700, marginBottom: 10, color: "#2B2620" }}>
        <Inbox size={16} style={{ verticalAlign: -2, marginRight: 6 }} />Anfragen
      </div>
      <Col gap={10}>
        {open.map((r) => {
          const incomingReq = r.targetId === me.id;
          return (
            <div key={r.id} style={{ padding: "10px 12px", borderRadius: 8, background: incomingReq ? "#F3E7C9" : "#fff", border: "1.5px solid #ddd3c0" }}>
              <div style={{ fontSize: 14, color: "#2B2620" }}>{requestText(r, data.tasks, nameOf)}</div>
              {r.note && <div style={{ fontSize: 12, color: "#5c5346", marginTop: 2 }}>„{r.note}“</div>}
              <Row style={{ marginTop: 8 }}>
                {incomingReq ? (
                  <>
                    <Btn kind="primary" small onClick={() => app.respondRequest(r.id, true)}><Check size={13} /> Annehmen</Btn>
                    <Btn small onClick={() => app.respondRequest(r.id, false)}>Ablehnen</Btn>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: 12, color: "#8a7f6e" }}>Wartet auf {nameOf(r.targetId)}</span>
                    <Btn small kind="link" onClick={() => app.withdrawRequest(r.id)}>Zurückziehen</Btn>
                  </>
                )}
              </Row>
            </div>
          );
        })}
        {recent.map((r) => (
          <div key={r.id} style={{ fontSize: 13, color: "#8a7f6e" }}>
            Deine Anfrage an {nameOf(r.targetId)} wurde {statusText[r.status] || r.status}: {requestText(r, data.tasks, nameOf)}
          </div>
        ))}
      </Col>
    </div>
  );
}

function TaskCard({ app, task, index }) {
  const { byId, setModal } = app;
  const [showList, setShowList] = useState(false);
  const view = getTaskView(task);
  const st = STATUS_STYLE[view.status];
  const assignee = byId[view.assigneeId];
  const nextDate = task.mode === "rotation" ? nextRotationDate(task) : null;
  const prog = checklistProgress(task, view);
  const rot = (index % 5) - 2;
  return (
    <div
      className="fb-card"
      style={{
        transform: `rotate(${rot}deg)`, padding: "22px 18px 16px", background: st.bg,
        borderTop: `4px solid ${view.status === "neutral" ? "transparent" : st.border}`,
      }}
    >
      <div className="fb-pin" style={{ background: assignee?.color || "#8a7f6e" }} />
      <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}>
        {app.can("tasks") && (<IconBtn label={`${task.name} bearbeiten`} onClick={() => setModal({ type: "taskForm", id: task.id })} color="#c2b8a3"><Pencil size={14} /></IconBtn>)}
      </div>

      <div style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: task.mode === "rotation" ? "#8a6a1f" : "#5B7C8D", marginBottom: 8 }}>
        {task.mode === "rotation" ? <><RotateCw size={12} /> Rotation</> : <><Pin size={12} /> Fest</>}
      </div>

      <h3
        className="fb-display"
        onClick={() => setModal({ type: "taskDetail", id: task.id })}
        style={{ margin: "0 0 10px", fontSize: 19, color: "#2B2620", lineHeight: 1.2, cursor: "pointer", textDecoration: view.status === "done" ? "line-through" : "none" }}
      >
        {task.name}
      </h3>

      {task.description && (
        <p style={{ margin: "0 0 10px", fontSize: 12, color: "#5c5346", lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {task.description}
        </p>
      )}

      {assignee ? (
        <Row gap={8} style={{ marginBottom: 6, flexWrap: "nowrap" }}>
          <Avatar m={assignee} size={24} />
          <span className="fb-hand" style={{ fontSize: 22, color: "#2B2620", fontWeight: 700 }}>{assignee.name}</span>
          {view.state.assigneeOverride && task.mode === "rotation" && (
            <span style={badgeStyle} title="Für diese Runde getauscht/übernommen">getauscht</span>
          )}
        </Row>
      ) : (
        <span style={{ fontSize: 13, color: "#a89b83" }}>Niemand zugewiesen</span>
      )}

      {prog.total > 0 && (
        <div style={{ margin: "8px 0 0" }}>
          <button
            type="button"
            onClick={() => setShowList(!showList)}
            aria-expanded={showList}
            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 12, fontWeight: 700, color: prog.done === prog.total ? "#3B5A3F" : "#5B7C8D", display: "flex", alignItems: "center", gap: 5 }}
          >
            <ListChecks size={13} /> Checkliste {prog.done}/{prog.total} {showList ? "▴" : "▾"}
          </button>
          {showList && (
            <Col gap={6} style={{ marginTop: 8 }}>
              {task.checklist.map((it) => {
                const on = !!(view.state.checked || {})[it.id];
                return (
                  <Row key={it.id} gap={8} style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                    <CheckButton checked={on} onClick={() => app.toggleCheckItem(task.id, it.id)} label={it.text} />
                    <span style={{ fontSize: 13, color: "#2B2620", textDecoration: on ? "line-through" : "none", opacity: on ? 0.6 : 1 }}>{it.text}</span>
                  </Row>
                );
              })}
            </Col>
          )}
        </div>
      )}
      {task.mode === "rotation" && nextDate && (
        <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8a7f6e" }}>
          Wechsel am {nextDate.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
        </p>
      )}
      {task.mode === "rotation" && !task.intervalDays && (
        <p style={{ margin: "6px 0 0", fontSize: 12, color: "#c2b8a3" }}>Kein Intervall — nur manuell wechseln</p>
      )}
      <TaskStatusLine view={view} />
      {view.state.comment && (
        <p style={{ margin: "6px 0 0", fontSize: 12, color: "#5c5346", lineHeight: 1.4, display: "flex", gap: 6, alignItems: "flex-start" }}>
          <MessageSquare size={12} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{view.state.comment}</span>
        </p>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, paddingTop: 10, borderTop: "1px dashed #ddd3c0" }}>
        <button
          type="button"
          onClick={() => app.toggleDone(task.id)}
          style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", padding: 0, fontSize: 13, fontWeight: 700, color: view.status === "done" ? "#3B5A3F" : "#2B2620" }}
        >
          <CheckButton checked={view.status === "done"} as="span" label={`${task.name} abhaken`} />
          {view.status === "done" ? "Erledigt" : "Abhaken"}
        </button>
        <button
          type="button"
          onClick={() => setModal({ type: "taskDetail", id: task.id })}
          style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 5, background: "none", border: "none", cursor: "pointer", padding: 0, fontSize: 12, fontWeight: 700, color: "#5B7C8D" }}
        >
          Details
        </button>
      </div>
    </div>
  );
}

function TaskDetail({ app, task }) {
  const { me, byId, nameOf, data, setModal } = app;
  const view = getTaskView(task);
  const st = STATUS_STYLE[view.status];
  const assignee = byId[view.assigneeId];
  const prog = checklistProgress(task, view);
  const checked = view.state.checked || {};
  const mineTask = view.assigneeId === me.id;
  const pending = data.requests.filter((r) => r.status === "open" && (r.taskId === task.id || r.otherTaskId === task.id) && requestValid(r, data.tasks));
  const hasOthers = data.members.length > 1;

  return (
    <Col gap={16}>
      <Row gap={10} style={{ justifyContent: "space-between" }}>
        <Row gap={8}>
          {assignee ? <Avatar m={assignee} size={28} /> : null}
          <span className="fb-hand" style={{ fontSize: 24, fontWeight: 700 }}>{assignee ? assignee.name : "Niemand zugewiesen"}</span>
        </Row>
        <span style={badgeStyle}>{task.mode === "rotation" ? "Rotation" : "Feste Person"}</span>
      </Row>

      {statusLabel(view) && (
        <div style={{ padding: "8px 12px", borderRadius: 8, background: st.bg, borderLeft: `4px solid ${view.status === "neutral" ? "#e6dcc8" : st.border}`, fontSize: 13, fontWeight: 700, color: st.text }}>
          {statusLabel(view)}
          {view.state.postponedFrom ? ` · verschoben von ${formatShortDate(view.state.postponedFrom)}` : ""}
          {view.state.doneBy ? ` · von ${nameOf(view.state.doneBy) || "?"}` : ""}
        </div>
      )}
      {view.state.comment && (
        <div style={{ fontSize: 13, color: "#5c5346", display: "flex", gap: 6 }}>
          <MessageSquare size={14} style={{ flexShrink: 0, marginTop: 2 }} /> {view.state.comment}
        </div>
      )}

      {task.description ? (
        <div>
          <div style={labelStyle}>Beschreibung</div>
          <p style={{ margin: 0, fontSize: 14, color: "#2B2620", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{task.description}</p>
        </div>
      ) : null}

      {task.checklist.length > 0 && (
        <div>
          <Row style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <div style={{ ...labelStyle, marginBottom: 0 }}>Checkliste · {prog.done}/{prog.total}</div>
            {prog.done > 0 && <Btn kind="link" small onClick={() => app.resetChecklist(task.id)}>Zurücksetzen</Btn>}
          </Row>
          <div style={{ height: 6, borderRadius: 3, background: "#e6dcc8", marginBottom: 10, overflow: "hidden" }}>
            <div style={{ width: `${(prog.done / prog.total) * 100}%`, height: "100%", background: "#4A6B4F", transition: "width .2s" }} />
          </div>
          <Col gap={8}>
            {task.checklist.map((it) => (
              <Row key={it.id} gap={10} style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                <CheckButton checked={!!checked[it.id]} onClick={() => app.toggleCheckItem(task.id, it.id)} label={it.text} />
                <span style={{ fontSize: 14, color: "#2B2620", textDecoration: checked[it.id] ? "line-through" : "none", opacity: checked[it.id] ? 0.6 : 1, paddingTop: 1 }}>{it.text}</span>
              </Row>
            ))}
          </Col>
          <p style={{ margin: "8px 0 0", fontSize: 11, color: "#a89b83" }}>
            Die Haken gelten für die aktuelle Runde und starten bei der nächsten neu.
          </p>
        </div>
      )}

      {pending.length > 0 && (
        <div style={{ fontSize: 13, color: "#8a6a1f", background: "#F3E7C9", borderRadius: 8, padding: "8px 12px" }}>
          {pending.map((r) => <div key={r.id}>Offene Anfrage: {requestText(r, data.tasks, nameOf)}</div>)}
        </div>
      )}

      <Row>
        <Btn kind="primary" onClick={() => app.toggleDone(task.id)}>
          <Check size={15} /> {view.status === "done" ? "Wieder öffnen" : "Als erledigt markieren"}
        </Btn>
        <Btn onClick={() => setModal({ type: "postpone", id: task.id })}><CalendarDays size={14} /> Verschieben</Btn>
      </Row>

      {hasOthers && (
        <div>
          <div style={labelStyle}>Zuständigkeit ändern</div>
          <Row>
            {!view.assigneeId && <Btn onClick={() => app.claimTask(task.id)}><HandHelping size={14} /> Ich übernehme</Btn>}
            {view.assigneeId && !mineTask && (
              <Btn onClick={() => setModal({ type: "request", kind: "takeover", id: task.id })}><HandHelping size={14} /> Übernehmen</Btn>
            )}
            {mineTask && (
              <>
                <Btn onClick={() => setModal({ type: "request", kind: "handover", id: task.id })}><Send size={14} /> Zuschieben</Btn>
                <Btn onClick={() => setModal({ type: "request", kind: "swap", id: task.id })}><Repeat size={14} /> Tauschen</Btn>
              </>
            )}
          </Row>
        </div>
      )}

      <Row style={{ justifyContent: "space-between", borderTop: "1px dashed #ddd3c0", paddingTop: 12 }}>
        {app.can("tasks") && (<Btn small onClick={() => setModal({ type: "taskForm", id: task.id })}><Pencil size={13} /> Bearbeiten</Btn>)}
        {app.can("tasksDelete") && (<ConfirmDelete label="Aufgabe löschen" onConfirm={() => app.removeTask(task.id)} />)}
      </Row>
    </Col>
  );
}

function TasksTab({ app }) {
  const { data, me, byId, setModal } = app;
  const [viewMode, setViewMode] = useState("board");
  const { tasks, members } = data;

  const rank = { overdue: 0, "due-today": 0, neutral: 1, done: 2 };
  const sortRows = (list) =>
    [...list].sort((a, b) => {
      const r = rank[a.view.status] - rank[b.view.status];
      if (r !== 0) return r;
      return (a.view.due || "9999") < (b.view.due || "9999") ? -1 : 1;
    });
  const rows = tasks.map((t) => ({ task: t, view: getTaskView(t) }));
  const mineOpen = rows.filter((r) => r.view.assigneeId === me.id && r.view.status !== "done").length;

  return (
    <>
      <RequestsPanel app={app} />
      <Row gap={8} style={{ marginBottom: 20 }}>
        <ToggleButton active={viewMode === "board"} onClick={() => setViewMode("board")}><ClipboardList size={14} /> Brett</ToggleButton>
        <ToggleButton active={viewMode === "mine"} onClick={() => setViewMode("mine")}><UserRound size={14} /> Meine ({mineOpen})</ToggleButton>
        <ToggleButton active={viewMode === "person"} onClick={() => setViewMode("person")}><Users size={14} /> Pro Person</ToggleButton>
        {app.can("tasks") && (<Btn kind="light" style={{ marginLeft: "auto" }} onClick={() => setModal({ type: "taskForm", id: null })}><Plus size={15} /> Aufgabe hinzufügen</Btn>)}
      </Row>

      {viewMode === "board" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 28, paddingTop: 8 }}>
          {tasks.map((t, i) => <TaskCard key={t.id} app={app} task={t} index={i} />)}
          {tasks.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Noch keine Aufgaben — leg die erste an.</span>}
        </div>
      )}

      {(viewMode === "person" || viewMode === "mine") && (() => {
        const groups = (viewMode === "mine" ? members.filter((m) => m.id === me.id) : members).map((m) => ({
          key: m.id, title: m.name, member: m, rows: sortRows(rows.filter((r) => r.view.assigneeId === m.id)),
        }));
        const unassigned = sortRows(rows.filter((r) => !byId[r.view.assigneeId]));
        if (unassigned.length > 0 && viewMode === "person")
          groups.push({ key: "none", title: "Nicht zugewiesen", member: null, rows: unassigned });
        return (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 20 }}>
            {groups.map((g) => {
              const open = g.rows.filter((r) => r.view.status !== "done").length;
              return (
                <div key={g.key} className="fb-card" style={{ padding: 16 }}>
                  <Row gap={10} style={{ marginBottom: 12, flexWrap: "nowrap" }}>
                    <Avatar m={g.member} size={30} />
                    <div>
                      <div className="fb-display" style={{ fontSize: 17, fontWeight: 700, color: "#2B2620" }}>{g.title}</div>
                      <div style={{ fontSize: 12, color: "#8a7f6e" }}>{open} offen · {g.rows.length - open} erledigt</div>
                    </div>
                  </Row>
                  {g.rows.length === 0 && <p style={{ margin: 0, fontSize: 13, color: "#a89b83" }}>Keine Aufgaben</p>}
                  <Col gap={8}>
                    {g.rows.map(({ task, view }) => {
                      const st = STATUS_STYLE[view.status];
                      const prog = checklistProgress(task, view);
                      return (
                        <div key={task.id} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "8px 10px", borderRadius: 8, background: st.bg, borderLeft: `4px solid ${view.status === "neutral" ? "#e6dcc8" : st.border}` }}>
                          <CheckButton checked={view.status === "done"} onClick={() => app.toggleDone(task.id)} label={`${task.name} abhaken`} />
                          <div style={{ minWidth: 0, flex: 1, cursor: "pointer" }} onClick={() => setModal({ type: "taskDetail", id: task.id })}>
                            <div style={{ fontSize: 14, fontWeight: 600, color: "#2B2620", textDecoration: view.status === "done" ? "line-through" : "none" }}>{task.name}</div>
                            {statusLabel(view) && <div style={{ fontSize: 12, fontWeight: 600, color: st.text }}>{statusLabel(view)}{view.state.postponedFrom ? ` · verschoben von ${formatShortDate(view.state.postponedFrom)}` : ""}</div>}
                            {prog.total > 0 && <div style={{ fontSize: 12, color: "#8a7f6e" }}>Checkliste {prog.done}/{prog.total}</div>}
                            {view.state.comment && <div style={{ fontSize: 12, color: "#5c5346", marginTop: 2 }}>„{view.state.comment}“</div>}
                          </div>
                        </div>
                      );
                    })}
                  </Col>
                </div>
              );
            })}
          </div>
        );
      })()}
    </>
  );
}

// ---------------------------------------------------------------------------
// Termine
// ---------------------------------------------------------------------------
function EventsTab({ app }) {
  const { data, setModal } = app;
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [catFilter, setCatFilter] = useState("all");
  const { events } = data;
  const usedCats = data.eventCats.filter((c) => events.some((e) => e.category === c));
  const shownEvents = events.filter((e) => catFilter === "all" || e.category === catFilter);
  return (
    <>
      <Row style={{ justifyContent: "space-between", marginBottom: 14 }}>
        {app.can("events") && (<Btn kind="primary" onClick={() => setModal({ type: "event", id: null })}><Plus size={16} /> Termin hinzufügen</Btn>)}
        {app.can("events") && (<Btn kind="light" small onClick={app.importMuell}><CalendarDays size={14} /> Müllkalender importieren (Untertürkheim)</Btn>)}
      </Row>
      <MonthCalendar
        calendarMonth={calendarMonth}
        setCalendarMonth={setCalendarMonth}
        monthEventDays={getMonthEventDays(shownEvents, calendarMonth.getFullYear(), calendarMonth.getMonth())}
      />
      {usedCats.length > 0 && (
        <Row style={{ margin: "4px 0 16px" }}>
          <ToggleButton active={catFilter === "all"} onClick={() => setCatFilter("all")}>Alle</ToggleButton>
          {usedCats.map((c) => <ToggleButton key={c} active={catFilter === c} onClick={() => setCatFilter(c)}>{c}</ToggleButton>)}
        </Row>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 24, paddingTop: 8 }}>
        {[...shownEvents]
          .map((ev) => ({ ev, occ: eventOccurrence(ev) }))
          .sort((a, b) => (a.occ.past ? 1 : 0) - (b.occ.past ? 1 : 0) || a.occ.date - b.occ.date)
          .map(({ ev, occ }) => {
            const due = daysUntil(occ.date);
            const active = isReminderActive(ev, occ);
            const monthLabel = occ.date.toLocaleDateString("de-DE", { month: "short" }).replace(".", "").toUpperCase();
            return (
              <div key={ev.id} className="fb-card" style={{ padding: "0 0 14px", overflow: "hidden", border: active ? "2px solid #B14B33" : "none" }}>
                <div style={{ background: active ? "#B14B33" : catColor(data.eventCats, ev.category), color: "#FAF6EE", padding: "10px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div className="fb-display" style={{ fontSize: 26, fontWeight: 700, lineHeight: 1 }}>{occ.date.getDate()}.</div>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>{monthLabel}</div>
                  </div>
                  <Row gap={4}>
                    {app.can("events") && (<IconBtn label={`${ev.title} bearbeiten`} onClick={() => setModal({ type: "event", id: ev.id })} color="#FAF6EE"><Pencil size={14} /></IconBtn>)}
                    {app.can("events") && (<span style={{ color: "#FAF6EE" }}><ConfirmDelete label={`${ev.title} löschen`} onConfirm={() => app.removeEvent(ev.id)} /></span>)}
                  </Row>
                </div>
                <div style={{ padding: "12px 16px 0" }}>
                  {ev.category && <span style={{ ...badgeStyle, color: "#FAF6EE", background: catColor(data.eventCats, ev.category), marginBottom: 6 }}>{ev.category}</span>}
                  <h3 className="fb-display" style={{ margin: "0 0 6px", fontSize: 18, color: "#2B2620" }}>{ev.title}</h3>
                  {occ.endDate && (
                    <div style={{ fontSize: 12, color: "#8a7f6e" }}>bis {occ.endDate.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}</div>
                  )}
                  <div style={{ fontSize: 12, fontWeight: 700, color: active ? "#B14B33" : "#8a7f6e", marginTop: 4 }}>
                    {occ.past ? "Alle Termine vorbei" : due === 0 ? "Heute" : due === 1 ? "Morgen" : due < 0 ? "Läuft" : `in ${due} Tagen`}
                  </div>
                  {occ.upcoming?.length > 0 && (
                    <div style={{ fontSize: 12, color: "#8a7f6e", marginTop: 2 }}>
                      Danach: {occ.upcoming.map(formatShortDate).join(", ")}{ev.dates.length > 4 ? " …" : ""}
                    </div>
                  )}
                  {ev.notes && <p style={{ margin: "8px 0 0", fontSize: 13, color: "#5c5346", lineHeight: 1.4, whiteSpace: "pre-wrap" }}>{ev.notes}</p>}
                  <Row gap={6} style={{ marginTop: 8 }}>
                    {ev.recurring && <span style={badgeStyle}><RotateCw size={11} /> alle {ev.recurrenceIntervalDays} Tage</span>}
                    {ev.reminderDays !== null && ev.reminderDays !== undefined && (
                      <span style={badgeStyle}>Erinnerung {ev.reminderDays === 0 ? "am Tag" : `${ev.reminderDays} T. vorher`}</span>
                    )}
                  </Row>
                </div>
              </div>
            );
          })}
        {events.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Noch keine Termine.</span>}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Zahlungen + Investitionen
// ---------------------------------------------------------------------------
function InvestmentCard({ app, inv }) {
  const { me, byId, nameOf, setModal } = app;
  const sum = investmentSummary(inv);
  const myVote = inv.votes?.[me.id];
  const statusText = { open: "Offen", accepted: "Beschlossen", rejected: "Abgelehnt", bought: "Gekauft" };
  const statusColor = { open: "#8a6a1f", accepted: "#3B5A3F", rejected: "#9A3A25", bought: "#3B5A3F" };
  const proposer = byId[inv.proposerId];
  return (
    <div className="fb-card" style={{ padding: "14px 16px" }}>
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "nowrap" }}>
        <div style={{ minWidth: 0 }}>
          <div className="fb-display" style={{ fontSize: 18, fontWeight: 700, color: "#2B2620" }}>{inv.title}</div>
          <div style={{ fontSize: 12, color: "#8a7f6e" }}>
            Vorschlag von {proposer?.name || "?"} · {fmtDateTime(inv.ts)}
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div className="fb-display" style={{ fontSize: 18, fontWeight: 700 }}>{formatEUR(inv.amount)}</div>
          <span style={{ ...badgeStyle, color: statusColor[inv.status], background: "#F3EEE2" }}>{statusText[inv.status]}</span>
        </div>
      </Row>
      {inv.description && <p style={{ margin: "8px 0 0", fontSize: 13, color: "#5c5346", whiteSpace: "pre-wrap" }}>{inv.description}</p>}
      {inv.link && /^https?:\/\//i.test(inv.link) && (
        <a href={inv.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: "#5B7C8D", display: "inline-block", marginTop: 6, wordBreak: "break-all" }}>{inv.link}</a>
      )}
      <div style={{ margin: "10px 0 0", fontSize: 13, color: "#2B2620" }}>
        <strong>{sum.yes.length}</strong> Ja · <strong>{sum.no.length}</strong> Nein
        {sum.share !== null && <> · <strong>{formatEUR(sum.share)}</strong> pro Person bei {sum.yes.length} Beteiligten</>}
      </div>
      {(sum.yes.length > 0 || sum.no.length > 0) && (
        <div style={{ fontSize: 12, color: "#8a7f6e", marginTop: 4 }}>
          {sum.yes.length > 0 && <>Dabei: {sum.yes.map(nameOf).join(", ")}</>}
          {sum.yes.length > 0 && sum.no.length > 0 && " · "}
          {sum.no.length > 0 && <>Nicht dabei: {sum.no.map(nameOf).join(", ")}</>}
        </div>
      )}
      <Row style={{ marginTop: 10 }}>
        {inv.status === "open" && (
          <>
            <Btn small kind={myVote === "yes" ? "primary" : "ghost"} onClick={() => app.voteInvestment(inv.id, "yes")}><ThumbsUp size={13} /> Bin dabei</Btn>
            <Btn small kind={myVote === "no" ? "danger" : "ghost"} onClick={() => app.voteInvestment(inv.id, "no")}><ThumbsDown size={13} /> Nein</Btn>
            <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "accepted")}>Beschließen</Btn>
            <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "rejected")}>Ablehnen</Btn>
          </>
        )}
        {inv.status === "accepted" && (
          <>
            <Btn small kind="primary" onClick={() => setModal({
              type: "payment", investmentId: inv.id,
              prefill: { description: inv.title, amount: inv.amount, paidByMemberId: me.id, participantMemberIds: sum.yes.filter((id) => byId[id]) },
            })}><ShoppingCart size={13} /> Gekauft – Ausgabe erfassen</Btn>
            <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "open")}>Wieder öffnen</Btn>
          </>
        )}
        {inv.status === "rejected" && <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "open")}>Wieder öffnen</Btn>}
        {(inv.proposerId === me.id) && <span style={{ marginLeft: "auto" }}><ConfirmDelete label="Vorschlag löschen" onConfirm={() => app.removeInvestment(inv.id)} /></span>}
      </Row>
    </div>
  );
}

function PaymentsTab({ app }) {
  const { data, byId, setModal } = app;
  const { members, payments, investments } = data;
  const balances = computeBalances(members, payments);
  const debts = computePairwiseDebts(members, payments);
  const openInv = investments.filter((i) => i.status === "open" || i.status === "accepted");
  const closedInv = investments.filter((i) => i.status === "rejected" || i.status === "bought");
  const [showClosed, setShowClosed] = useState(false);

  return (
    <>
      <Row style={{ marginBottom: 20 }}>
        {app.can("payments") && (<Btn kind="primary" onClick={() => setModal({ type: "payment", id: null })} disabled={members.length === 0}><Plus size={16} /> Ausgabe erfassen</Btn>)}
        {app.can("investments") && (<Btn kind="light" onClick={() => setModal({ type: "investment" })}><Lightbulb size={15} /> Investition vorschlagen</Btn>)}
      </Row>

      {openInv.length > 0 && (
        <div style={{ marginBottom: 28 }}>
          <h2 className="fb-display" style={{ color: "#FAF6EE", fontSize: 20, margin: "0 0 12px" }}>Investitionsvorschläge</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 16 }}>
            {openInv.map((inv) => <InvestmentCard key={inv.id} app={app} inv={inv} />)}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20, marginBottom: 28 }}>
        <div className="fb-card" style={{ padding: 16 }}>
          <div className="fb-display" style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>Kontostand</div>
          <Col gap={8}>
            {balances.map((b) => (
              <Row key={b.id} gap={10} style={{ flexWrap: "nowrap" }}>
                <Avatar m={byId[b.id]} size={24} />
                <span style={{ flex: 1, fontSize: 14 }}>{b.name}</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: b.amount > 0.004 ? "#3B5A3F" : b.amount < -0.004 ? "#9A3A25" : "#8a7f6e" }}>
                  {b.amount > 0.004 ? "+" : ""}{formatEUR(Math.abs(b.amount) < 0.005 ? 0 : b.amount)}
                </span>
              </Row>
            ))}
            {balances.length === 0 && <span style={{ fontSize: 13, color: "#a89b83" }}>Keine Mitglieder.</span>}
          </Col>
        </div>
        <div className="fb-card" style={{ padding: 16 }}>
          <div className="fb-display" style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>Wer schuldet wem?</div>
          <Col gap={8}>
            {debts.map((d, i) => (
              <Row key={i} gap={8} style={{ flexWrap: "nowrap", fontSize: 14 }}>
                <Avatar m={d.from} size={22} />
                <span><strong>{d.from.name}</strong> → <strong>{d.to.name}</strong></span>
                <span style={{ marginLeft: "auto", fontWeight: 700 }}>{formatEUR(d.amount)}</span>
              </Row>
            ))}
            {debts.length === 0 && <span style={{ fontSize: 13, color: "#a89b83" }}>Alles ausgeglichen.</span>}
          </Col>
        </div>
      </div>

      <h2 className="fb-display" style={{ color: "#FAF6EE", fontSize: 20, margin: "0 0 12px" }}>Ausgaben</h2>
      <Col gap={10}>
        {payments.map((p) => {
          const payer = byId[p.paidByMemberId];
          const parts = p.participantMemberIds.filter((id) => byId[id]);
          return (
            <div key={p.id} className="fb-card" style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#2B2620" }}>{p.description}</div>
                <div style={{ fontSize: 12, color: "#8a7f6e" }}>
                  {payer?.name || "?"} hat bezahlt · {new Date(p.date + "T00:00:00").toLocaleDateString("de-DE")} · geteilt auf {parts.map((id) => byId[id].name).join(", ")} ({formatEUR(p.amount / Math.max(1, parts.length))} p. P.)
                </div>
              </div>
              <div className="fb-display" style={{ fontSize: 18, fontWeight: 700 }}>{formatEUR(p.amount)}</div>
              <Row gap={4}>
                {app.can("payments") && (<IconBtn label={`${p.description} bearbeiten`} onClick={() => setModal({ type: "payment", id: p.id })}><Pencil size={15} /></IconBtn>)}
                {app.can("payments") && (<ConfirmDelete label={`${p.description} löschen`} onConfirm={() => app.removePayment(p.id)} />)}
              </Row>
            </div>
          );
        })}
        {payments.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Noch keine Ausgaben.</span>}
      </Col>

      {closedInv.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <Btn kind="light" small onClick={() => setShowClosed(!showClosed)}>
            {showClosed ? "Abgeschlossene Vorschläge ausblenden" : `Abgeschlossene Vorschläge (${closedInv.length})`}
          </Btn>
          {showClosed && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 16, marginTop: 14 }}>
              {closedInv.map((inv) => <InvestmentCard key={inv.id} app={app} inv={inv} />)}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Schwarzes Brett
// ---------------------------------------------------------------------------
function PostCard({ app, post, index }) {
  const { me, byId, nameOf } = app;
  const [comment, setComment] = useState("");
  const [showComments, setShowComments] = useState(false);
  const author = byId[post.authorId];
  const today = toISODate(new Date());
  const isPoll = post.type === "poll";
  const closed = post.closed || (isPoll && post.deadline && post.deadline < today);
  const { counts, voters } = isPoll ? pollTotals(post) : { counts: {}, voters: 0 };
  const myVotes = isPoll ? post.votes?.[me.id] || [] : [];
  const idea = !isPoll ? investmentSummary({ votes: post.votes, amount: 0 }) : null;
  const myIdeaVote = post.votes?.[me.id];
  const maxCount = Math.max(1, ...Object.values(counts));
  const rot = ((index % 3) - 1) * 0.8;

  return (
    <div className="fb-card" style={{ padding: "22px 18px 16px", transform: `rotate(${rot}deg)`, background: closed ? "#EFE9DA" : "#FAF6EE" }}>
      <div className="fb-pin" style={{ background: isPoll ? "#5B7C8D" : "#D9A441" }} />
      <Row style={{ justifyContent: "space-between", marginBottom: 6, flexWrap: "nowrap" }}>
        <span style={{ ...badgeStyle, color: isPoll ? "#3d5a68" : "#8a6a1f", background: isPoll ? "#DCE8EE" : "#F3E7C9" }}>
          {isPoll ? <><Vote size={11} /> Abstimmung</> : <><Lightbulb size={11} /> Vorschlag</>}
        </span>
        {closed && <span style={{ fontSize: 11, fontWeight: 700, color: "#8a7f6e" }}>ABGESCHLOSSEN</span>}
      </Row>
      <h3 className="fb-display" style={{ margin: "0 0 4px", fontSize: 18, color: "#2B2620", lineHeight: 1.25 }}>{post.title}</h3>
      <div style={{ fontSize: 12, color: "#8a7f6e", marginBottom: 8 }}>
        {author?.name || "Ehemaliges Mitglied"} · {fmtDateTime(post.ts)}
        {isPoll && post.deadline ? ` · bis ${formatShortDate(post.deadline)}` : ""}
      </div>
      {post.text && <p style={{ margin: "0 0 10px", fontSize: 13, color: "#5c5346", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>{post.text}</p>}

      {isPoll && (
        <Col gap={6}>
          {post.options.map((o) => {
            const mine = myVotes.includes(o.id);
            const n = counts[o.id] || 0;
            return (
              <button
                key={o.id}
                type="button"
                disabled={closed}
                onClick={() => app.votePoll(post.id, o.id)}
                style={{ position: "relative", textAlign: "left", padding: "8px 10px", borderRadius: 8, border: mine ? "2px solid #3B4A3A" : "1.5px solid #ddd3c0", background: "#fff", cursor: closed ? "default" : "pointer", overflow: "hidden" }}
              >
                <span style={{ position: "absolute", inset: 0, width: `${(n / maxCount) * 100}%`, background: mine ? "#DDE8D6" : "#EFE9DA", transition: "width .2s" }} />
                <span style={{ position: "relative", display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, color: "#2B2620" }}>
                  <span>{mine ? "✓ " : ""}{o.text}</span>
                  <strong>{n}</strong>
                </span>
              </button>
            );
          })}
          <div style={{ fontSize: 12, color: "#8a7f6e" }}>
            {voters} von {app.data.members.length} haben abgestimmt{post.multi ? " · Mehrfachauswahl" : ""}
            {voters > 0 && (
              <details style={{ marginTop: 4 }}>
                <summary style={{ cursor: "pointer" }}>Wer hat wie gestimmt?</summary>
                {post.options.map((o) => {
                  const who = Object.entries(post.votes || {}).filter(([, ids]) => ids?.includes(o.id)).map(([id]) => nameOf(id) || "?");
                  return who.length ? <div key={o.id}>{o.text}: {who.join(", ")}</div> : null;
                })}
              </details>
            )}
          </div>
        </Col>
      )}

      {!isPoll && (
        <Row>
          <Btn small kind={myIdeaVote === "yes" ? "primary" : "ghost"} onClick={() => app.voteIdea(post.id, "yes")}><ThumbsUp size={13} /> Dafür · {idea.yes.length}</Btn>
          <Btn small kind={myIdeaVote === "no" ? "danger" : "ghost"} onClick={() => app.voteIdea(post.id, "no")}><ThumbsDown size={13} /> Dagegen · {idea.no.length}</Btn>
        </Row>
      )}

      <Row style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed #ddd3c0", justifyContent: "space-between" }}>
        <Btn small kind="link" onClick={() => setShowComments(!showComments)}>
          <MessageSquare size={13} /> {post.comments?.length || 0} Kommentar{post.comments?.length === 1 ? "" : "e"}
        </Btn>
        {post.authorId === me.id && (
          <Row gap={6}>
            <Btn small kind="link" onClick={() => app.closePost(post.id, !post.closed)}>{post.closed ? "Wieder öffnen" : "Abschließen"}</Btn>
            <ConfirmDelete label="Vom Brett nehmen" onConfirm={() => app.removePost(post.id)} />
          </Row>
        )}
      </Row>

      {showComments && (
        <Col gap={8} style={{ marginTop: 8 }}>
          {(post.comments || []).map((c) => (
            <div key={c.id} style={{ fontSize: 13, color: "#2B2620" }}>
              <strong>{nameOf(c.by) || "?"}</strong> <span style={{ color: "#a89b83", fontSize: 11 }}>{fmtDateTime(c.ts)}</span>
              <div style={{ whiteSpace: "pre-wrap" }}>{c.text}</div>
            </div>
          ))}
          <Row gap={6} style={{ flexWrap: "nowrap" }}>
            <input
              value={comment} maxLength={300} placeholder="Kommentar schreiben …"
              onChange={(e) => setComment(e.target.value)}
              onKeyDown={enterToSubmit(() => { app.addComment(post.id, comment); setComment(""); })}
              style={{ ...inputStyle, padding: "7px 10px" }}
            />
            <Btn small kind="primary" disabled={!comment.trim()} onClick={() => { app.addComment(post.id, comment); setComment(""); }} aria-label="Kommentar senden"><Send size={13} /></Btn>
          </Row>
        </Col>
      )}
    </div>
  );
}

function BoardTab({ app }) {
  const { data, setModal } = app;
  const today = toISODate(new Date());
  const active = data.posts.filter((p) => !p.closed && !(p.deadline && p.deadline < today));
  const done = data.posts.filter((p) => !active.includes(p));
  const [showDone, setShowDone] = useState(false);
  return (
    <>
      <Row style={{ marginBottom: 20 }}>
        {app.can("board") && (<Btn kind="primary" onClick={() => setModal({ type: "post" })}><Plus size={16} /> Ans Brett hängen</Btn>)}
      </Row>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: 28, paddingTop: 8 }}>
        {active.map((p, i) => <PostCard key={p.id} app={app} post={p} index={i} />)}
        {active.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Das Brett ist leer — macht einen Vorschlag oder startet eine Abstimmung.</span>}
      </div>
      {done.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <Btn kind="light" small onClick={() => setShowDone(!showDone)}>
            {showDone ? "Abgeschlossene ausblenden" : `Abgeschlossene (${done.length})`}
          </Btn>
          {showDone && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: 28, marginTop: 20 }}>
              {done.map((p, i) => <PostCard key={p.id} app={app} post={p} index={i} />)}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Bestand
// ---------------------------------------------------------------------------
function InventoryItem({ app, it }) {
  const { me, byId, setModal } = app;
  const [mode, setMode] = useState(null); // null | "claim" | "buy"
  const [claimDate, setClaimDate] = useState("");
  const [bought, setBought] = useState("");
  const claimer = byId[it.claimedBy];
  const st = invStatus(it);
  const missing = Math.max(0, Number(it.soll) - Number(it.have));
  const unit = it.unit || "Stück";
  const today = toISODate(new Date());
  const late = it.claimDate && it.claimDate < today && st === "need";

  if (it.kind === "device") {
    const owner = byId[it.owner];
    return (
      <div className="fb-card" style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 150 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#2B2620" }}>
            {it.name}{it.count > 1 && <span style={{ fontWeight: 500, color: "#8a7f6e" }}> · {it.count}×</span>}
          </div>
          <div style={{ fontSize: 12, color: "#8a7f6e" }}>
            {it.category} · {owner ? `gehört ${owner.name}` : "gemeinsam"}{it.note ? ` · ${it.note}` : ""}
          </div>
        </div>
        <Row gap={4}>
          {app.can("inventory") && (<IconBtn label={`${it.name} bearbeiten`} onClick={() => setModal({ type: "item", id: it.id })}><Pencil size={14} /></IconBtn>)}
          {app.can("inventory") && (<ConfirmDelete label={`${it.name} entfernen`} onConfirm={() => app.removeItem(it.id)} size={14} />)}
        </Row>
      </div>
    );
  }

  return (
    <div className="fb-card" style={{ padding: "10px 14px" }}>
      <Row gap={12} style={{ alignItems: "center" }}>
        <div style={{ flex: 1, minWidth: 150 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#2B2620" }}>{it.name}</div>
          <div style={{ fontSize: 12, color: "#8a7f6e" }}>{it.category}{it.note ? ` · ${it.note}` : ""}</div>
          <div style={{ fontSize: 13, marginTop: 4, color: st === "need" ? "#9A3A25" : "#3B5A3F", fontWeight: 700 }}>
            Haben {it.have} / Soll {it.soll}{it.unit ? ` ${it.unit}` : ""}
            {st === "need" ? ` · nachkaufen: ${missing} ${unit}` : ""}
          </div>
          {claimer && (
            <span style={{ ...badgeStyle, marginTop: 4, background: late ? "#F8E1DB" : "#DDE8D6", color: late ? "#9A3A25" : "#3B5A3F" }}>
              {claimer.name} besorgt das{it.claimDate ? ` bis ${formatShortDate(it.claimDate)}` : ""}{late ? " – überfällig" : ""}
            </span>
          )}
        </div>
        <Row gap={6}>
          <button type="button" aria-label={`${it.name} weniger`} onClick={() => app.setHave(it.id, Number(it.have) - 1)} style={orderBtnStyle}>−</button>
          <button type="button" aria-label={`${it.name} mehr`} onClick={() => app.setHave(it.id, Number(it.have) + 1)} style={orderBtnStyle}>+</button>
          <Btn small kind="primary" onClick={() => { setMode(mode === "buy" ? null : "buy"); setBought(st === "need" ? String(missing) : ""); }}><ShoppingCart size={13} /> Gekauft</Btn>
          {st === "need" && (it.claimedBy === me.id
            ? <Btn small onClick={() => app.unclaimItem(it.id)}>Doch nicht ich</Btn>
            : <Btn small onClick={() => setMode(mode === "claim" ? null : "claim")}>{claimer ? "Ich übernehme" : "Ich besorge"}</Btn>)}
          {app.can("inventory") && (<IconBtn label={`${it.name} bearbeiten`} onClick={() => setModal({ type: "item", id: it.id })}><Pencil size={14} /></IconBtn>)}
          {app.can("inventory") && (<ConfirmDelete label={`${it.name} entfernen`} onConfirm={() => app.removeItem(it.id)} size={14} />)}
        </Row>
      </Row>

      {mode === "buy" && (
        <Row gap={8} style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #ddd3c0" }}>
          <span style={{ fontSize: 13 }}>Wie viele {unit} hast du gekauft?</span>
          <input
            autoFocus type="number" min={1} value={bought} aria-label="Gekaufte Menge"
            onChange={(e) => setBought(e.target.value)}
            onKeyDown={enterToSubmit(() => { app.refillItem(it.id, bought); setMode(null); })}
            style={{ ...inputStyle, width: 90, padding: "6px 10px" }}
          />
          <Btn small kind="primary" disabled={!(Number(bought) > 0)} onClick={() => { app.refillItem(it.id, bought); setMode(null); }}>Eintragen</Btn>
          <Btn small kind="link" onClick={() => setMode(null)}>Abbrechen</Btn>
        </Row>
      )}
      {mode === "claim" && (
        <Row gap={8} style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #ddd3c0" }}>
          <span style={{ fontSize: 13 }}>Bis wann besorgst du es?</span>
          <input type="date" value={claimDate} aria-label="Datum" onChange={(e) => setClaimDate(e.target.value)} style={{ ...inputStyle, width: 160, padding: "6px 10px" }} />
          <Btn small kind="primary" onClick={() => { app.claimItem(it.id, claimDate); setMode(null); }}>Bestätigen</Btn>
          <Btn small kind="link" onClick={() => setMode(null)}>Abbrechen</Btn>
        </Row>
      )}
    </div>
  );
}

function InventoryTab({ app }) {
  const { data, setModal } = app;
  const [cat, setCat] = useState("all");
  const [view, setView] = useState("products");
  const inCat = (i) => cat === "all" || i.category === cat;
  const products = data.inventory.filter((i) => i.kind !== "device" && inCat(i));
  const devices = data.inventory.filter((i) => i.kind === "device" && inCat(i));
  const need = products.filter((i) => invStatus(i) === "need");
  const have = products.filter((i) => invStatus(i) === "have");
  const usedCats = data.invCats.filter((c) => data.inventory.some((i) => i.category === c));

  return (
    <>
      <Row style={{ marginBottom: 14 }}>
        {app.can("inventory") && (<Btn kind="primary" onClick={() => setModal({ type: "item", id: null })}><Plus size={16} /> Hinzufügen</Btn>)}
        <ToggleButton active={view === "products"} onClick={() => setView("products")}><ShoppingCart size={14} /> Produkte</ToggleButton>
        <ToggleButton active={view === "devices"} onClick={() => setView("devices")}><Package size={14} /> Gegenstände & Geräte</ToggleButton>
      </Row>
      <Row style={{ marginBottom: 20 }}>
        <ToggleButton active={cat === "all"} onClick={() => setCat("all")}>Alle</ToggleButton>
        {usedCats.map((c) => <ToggleButton key={c} active={cat === c} onClick={() => setCat(c)}>{c}</ToggleButton>)}
      </Row>

      {view === "products" && (
        <>
          <h2 className="fb-display" style={{ color: "#FAF6EE", fontSize: 20, margin: "0 0 12px" }}>
            <ShoppingCart size={18} style={{ verticalAlign: -2, marginRight: 6 }} />Wird benötigt ({need.length})
          </h2>
          <Col gap={10} style={{ marginBottom: 28 }}>
            {need.map((it) => <InventoryItem key={it.id} app={app} it={it} />)}
            {need.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Nichts nachzukaufen – alles über Soll.</span>}
          </Col>
          <h2 className="fb-display" style={{ color: "#FAF6EE", fontSize: 20, margin: "0 0 12px" }}>
            <Package size={18} style={{ verticalAlign: -2, marginRight: 6 }} />Ist da ({have.length})
          </h2>
          <Col gap={10}>
            {have.map((it) => <InventoryItem key={it.id} app={app} it={it} />)}
            {have.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Noch nichts eingetragen.</span>}
          </Col>
        </>
      )}

      {view === "devices" && (
        <>
          <h2 className="fb-display" style={{ color: "#FAF6EE", fontSize: 20, margin: "0 0 12px" }}>
            Gegenstände & Geräte ({devices.length})
          </h2>
          <Col gap={10}>
            {devices.map((it) => <InventoryItem key={it.id} app={app} it={it} />)}
            {devices.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Noch keine Geräte eingetragen – über „Hinzufügen“ → „Gegenstand / Gerät“.</span>}
          </Col>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
function Switch({ on, onChange, label }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      style={{ width: 44, height: 26, borderRadius: 999, border: "none", padding: 3, cursor: "pointer", background: on ? "#4A6B4F" : "#c2b8a3", display: "flex", justifyContent: on ? "flex-end" : "flex-start", flexShrink: 0 }}
    >
      <span style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", display: "block" }} />
    </button>
  );
}

function ArmButton({ children, armedLabel, onConfirm, kind = "ghost" }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return armed
    ? <Btn small kind="danger" onClick={() => { setArmed(false); onConfirm(); }}>{armedLabel}</Btn>
    : <Btn small kind={kind} onClick={() => setArmed(true)}>{children}</Btn>;
}

function AdminTab({ app }) {
  const { data, me } = app;
  const [open, setOpen] = useState(null);
  const { settings, members } = data;
  const globalAllowed = (key) => settings.perms[key] !== false;
  const admins = members.filter((m) => m.isAdmin).length;

  return (
    <Col gap={24}>
      <div className="fb-card" style={{ padding: "18px 20px" }}>
        <h2 className="fb-display" style={{ margin: "0 0 4px", fontSize: 20, color: "#2B2620" }}>Rechte für alle</h2>
        <p style={{ margin: "0 0 14px", fontSize: 13, color: "#8a7f6e" }}>
          Gilt für alle Nicht-Admins. Abhaken, Abstimmen, Kommentieren, Anfragen und „Gekauft“ im Bestand bleiben immer erlaubt. Pro Person kannst du das weiter unten abweichend einstellen.
        </p>
        <Col gap={12}>
          {PERMS.map((p) => (
            <Row key={p.key} gap={12} style={{ flexWrap: "nowrap", justifyContent: "space-between" }}>
              <span style={{ fontSize: 14, color: "#2B2620" }}>{p.label}</span>
              <Switch on={globalAllowed(p.key)} label={p.label} onChange={(v) => app.adminSetPerm("global", p.key, v)} />
            </Row>
          ))}
          <Row gap={12} style={{ flexWrap: "nowrap", justifyContent: "space-between", borderTop: "1px dashed #ddd3c0", paddingTop: 12 }}>
            <span style={{ fontSize: 14, color: "#2B2620" }}>Neue Konten dürfen sich selbst anlegen</span>
            <Switch on={settings.selfSignup !== false} label="Selbstanmeldung" onChange={app.adminSetSelfSignup} />
          </Row>
        </Col>
      </div>

      <div className="fb-card" style={{ padding: "18px 20px" }}>
        <h2 className="fb-display" style={{ margin: "0 0 14px", fontSize: 20, color: "#2B2620" }}>Personen</h2>
        <Col gap={14}>
          {members.map((m) => {
            const self = m.id === me.id;
            return (
              <div key={m.id} style={{ paddingBottom: 14, borderBottom: "1px dashed #ddd3c0" }}>
                <Row gap={10} style={{ marginBottom: 8 }}>
                  <Avatar m={m} size={30} />
                  <strong style={{ fontSize: 15 }}>{m.name}</strong>
                  {m.isAdmin && <span style={badgeStyle}>Admin</span>}
                  {m.locked && <span style={{ ...badgeStyle, background: "#F8E1DB", color: "#9A3A25" }}>gesperrt</span>}
                  <span style={{ fontSize: 12, color: "#8a7f6e" }}>{m.pinHash ? "mit PIN" : "ohne PIN"}</span>
                </Row>
                <Row>
                  {!self && <Btn small kind="primary" onClick={() => app.adminActAs(m.id)}><LogIn size={13} /> Einloggen als {m.name}</Btn>}
                  {!m.isAdmin && (
                    m.locked
                      ? <Btn small onClick={() => app.adminSetLocked(m.id, false)}>Entsperren</Btn>
                      : <ArmButton armedLabel="Wirklich sperren?" onConfirm={() => app.adminSetLocked(m.id, true)}><Lock size={12} /> Profil sperren</ArmButton>
                  )}
                  {!m.isAdmin && m.pinHash && <ArmButton armedLabel="PIN wirklich löschen?" onConfirm={() => app.adminResetPin(m.id)}><KeyRound size={12} /> PIN zurücksetzen</ArmButton>}
                  {!m.isAdmin && <Btn small disabled={!m.pinHash} title={m.pinHash ? "" : "Die Person braucht zuerst eine PIN"} onClick={() => app.adminSetAdmin(m.id, true)}><Shield size={12} /> Zum Admin machen</Btn>}
                  {m.isAdmin && <Btn small disabled={admins < 2} title={admins < 2 ? "Es muss mindestens ein Admin bleiben" : ""} onClick={() => app.adminSetAdmin(m.id, false)}>Admin entziehen</Btn>}
                  {!m.isAdmin && <Btn small kind="link" onClick={() => setOpen(open === m.id ? null : m.id)}>Rechte {open === m.id ? "▴" : "▾"}</Btn>}
                </Row>
                {open === m.id && !m.isAdmin && (
                  <Col gap={8} style={{ marginTop: 12, padding: "12px 14px", background: "#F3EEE2", borderRadius: 8 }}>
                    {PERMS.map((p) => {
                      const v = m.perms?.[p.key];
                      return (
                        <Row key={p.key} gap={10} style={{ flexWrap: "nowrap", justifyContent: "space-between" }}>
                          <span style={{ fontSize: 13, color: "#2B2620" }}>{p.label}</span>
                          <select
                            aria-label={`${p.label} für ${m.name}`}
                            value={v === true ? "yes" : v === false ? "no" : "def"}
                            onChange={(e) => app.adminSetPerm(m.id, p.key, e.target.value === "def" ? null : e.target.value === "yes")}
                            style={{ ...inputStyle, width: 190, padding: "6px 8px", fontSize: 13 }}
                          >
                            <option value="def">Standard ({globalAllowed(p.key) ? "erlaubt" : "gesperrt"})</option>
                            <option value="yes">Erlaubt</option>
                            <option value="no">Gesperrt</option>
                          </select>
                        </Row>
                      );
                    })}
                  </Col>
                )}
              </div>
            );
          })}
        </Col>
      </div>

      <p style={{ margin: 0, fontSize: 12, color: "#F0E4CE" }}>
        Alle Admin-Aktionen stehen im Verlauf. Die Sperren gelten innerhalb der App; sie sind kein technischer Schutz gegen Leute, die gezielt an den Daten herumbasteln.
      </p>
    </Col>
  );
}

// ---------------------------------------------------------------------------
// Verlauf
// ---------------------------------------------------------------------------
function HistoryTab({ app }) {
  const { data } = app;
  const [who, setWho] = useState("all");
  const [limit, setLimit] = useState(60);
  const list = data.history.filter((h) => who === "all" || h.by === who);
  const shown = list.slice(0, limit);
  const groups = [];
  shown.forEach((h) => {
    const label = dayLabel(h.ts);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(h);
    else groups.push({ label, items: [h] });
  });
  return (
    <>
      <Row style={{ marginBottom: 20 }}>
        <ToggleButton active={who === "all"} onClick={() => setWho("all")}>Alle</ToggleButton>
        {data.members.map((m) => <ToggleButton key={m.id} active={who === m.id} onClick={() => setWho(m.id)}>{m.name}</ToggleButton>)}
      </Row>
      {groups.map((g) => (
        <div key={g.label} style={{ marginBottom: 20 }}>
          <div style={{ color: "#F0E4CE", fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 8 }}>{g.label}</div>
          <div className="fb-card" style={{ padding: "6px 14px" }}>
            {g.items.map((h, i) => {
              const m = app.byId[h.by];
              return (
                <Row key={h.id} gap={10} style={{ flexWrap: "nowrap", padding: "9px 0", borderTop: i ? "1px dashed #ddd3c0" : "none", alignItems: "flex-start" }}>
                  <Avatar m={m || { name: h.byName, color: "#8a7f6e" }} size={26} />
                  <div style={{ flex: 1, fontSize: 14, color: "#2B2620", lineHeight: 1.4 }}>
                    <strong>{m?.name || h.byName}</strong> {h.text}
                    {h.via && <span style={{ color: "#8a7f6e", fontSize: 12 }}> (durch Admin {h.via})</span>}
                  </div>
                  <span style={{ fontSize: 11, color: "#a89b83", flexShrink: 0 }}>{new Date(h.ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span>
                </Row>
              );
            })}
          </div>
        </div>
      ))}
      {list.length === 0 && <span style={{ color: "#F0E4CE", fontSize: 14 }}>Noch keine Einträge.</span>}
      {list.length > limit && <Btn kind="light" onClick={() => setLimit(limit + 60)}>Ältere anzeigen</Btn>}
      <p style={{ color: "#F0E4CE", fontSize: 12, marginTop: 16 }}>
        Der Verlauf zeigt die letzten {data.history.length} Änderungen. Einzelne Haken auf Checklisten werden nicht protokolliert.
      </p>
    </>
  );
}
