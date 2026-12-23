import React from "react";

export const MEMBER_COLORS = [
  "#B14B33", "#3B4A3A", "#D9A441", "#5B7C8D", "#8B5E83", "#4A6B4F", "#A6622B",
];

export const INTERVALS = [
  { label: "Wöchentlich", days: 7 },
  { label: "Alle 2 Wochen", days: 14 },
  { label: "Monatlich", days: 30 },
];

// Abfuhrtermine Augsburger Str. 431, Untertürkheim, Stuttgart
// Zeitraum: 29.07.2026 – 29.01.2027 (Quelle: Abfallwirtschaft Stuttgart PDF)
export const MUELL_TERMINE = {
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

export function parseGermanDate(str) {
  const [d, m, y] = str.split(".");
  return `${y}-${m}-${d}`;
}

export function formatEUR(amount) {
  return amount.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

// Net balance per member: positive = bekommt Geld, negative = schuldet Geld.
export const isKasse = (p) => p.cat === "kasse";

// WG-Kasse zählt hier nicht mit: Dort wird nur gezeigt, wer wie viel eingezahlt hat.
export function computeBalances(members, allPayments) {
  const payments = allPayments.filter((p) => !isKasse(p));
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
export function computePairwiseDebts(members, allPayments) {
  const payments = allPayments.filter((p) => !isKasse(p));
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

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysISO(iso, n) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function formatShortDate(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
  });
}

// Number of completed rotation periods since the rotation started (0 if the
// task has no rotation interval).
export function taskCycle(task) {
  if (!task.intervalDays) return 0;
  const start = new Date(task.rotationStartDate).getTime();
  const elapsedDays = Math.max(0, Math.floor((Date.now() - start) / 86400000));
  return Math.floor(elapsedDays / task.intervalDays);
}

export function currentAssigneeId(task) {
  if (task.mode === "fixed") return task.fixedMemberId || "";
  const ids = task.rotationMemberIds || [];
  if (!ids.length) return "";
  return ids[(taskCycle(task) + (task.rotationOffset || 0)) % ids.length];
}

// Everything the UI needs to know about a task *right now*: who is responsible,
// the due date of the current round, and its status (done / overdue / due-today
// / neutral). Done state, postponement and comment are stored per rotation
// round in task.cycleState, so a new round starts fresh automatically.
export function getTaskView(task) {
  const rotating = !!task.intervalDays;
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

export const STATUS_STYLE = {
  done: { bg: "#E4EFDC", border: "#4A6B4F", text: "#3B5A3F" },
  overdue: { bg: "#F8E1DB", border: "#B14B33", text: "#9A3A25" },
  "due-today": { bg: "#F8E1DB", border: "#B14B33", text: "#9A3A25" },
  neutral: { bg: "#FAF6EE", border: "transparent", text: "#8a7f6e" },
};

export function statusLabel(view) {
  if (view.status === "done") return "Erledigt";
  if (view.status === "due-today") return "Heute fällig";
  if (view.status === "overdue") return `Überfällig seit ${formatShortDate(view.due)}`;
  if (view.due) return `Fällig am ${formatShortDate(view.due)}`;
  return "";
}

export function nextRotationDate(task) {
  if (!task.intervalDays) return null;
  const start = new Date(task.rotationStartDate).getTime();
  const now = Date.now();
  const elapsedDays = Math.max(0, Math.floor((now - start) / 86400000));
  const cycles = Math.floor(elapsedDays / task.intervalDays);
  const nextChangeDay = (cycles + 1) * task.intervalDays;
  const nextDate = new Date(start + nextChangeDay * 86400000);
  return nextDate;
}

export function sameMemberSet(a = [], b = []) {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// Returns the next relevant occurrence {date, endDate} for a (possibly recurring) event.
export function eventOccurrence(event) {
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

export function daysUntil(date) {
  return Math.round((date.getTime() - startOfToday().getTime()) / 86400000);
}

export function isReminderActive(event, occurrence) {
  if (event.reminderDays === null || event.reminderDays === undefined) return false;
  const now = startOfToday();
  const reminderStart = new Date(
    occurrence.date.getTime() - event.reminderDays * 86400000
  );
  return now >= reminderStart && now <= occurrence.date;
}

// Returns { [dayOfMonth]: [event, ...] } for every occurrence (incl. recurring
// and multi-day ranges) that falls within the given month.
export function getMonthEventDays(events, year, month) {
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

// Datenmodell
export const LIST_KEYS = [
  "members", "tasks", "events", "payments", "history",
  "requests", "posts", "investments", "inventory", "eventCats", "invCats", "completions", "recurring",
];

export function normalize(p) {
  const out = { rev: 0, ...(p || {}) };
  out.settings = { perms: { ...(out.settings?.perms || {}) }, memberPerms: { ...(out.settings?.memberPerms || {}) } };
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
    // Rotation ohne Personen heißt: niemand ist zugewiesen
    mode: t.mode === "rotation" && !(t.rotationMemberIds || []).length ? "open" : t.mode,
    checklist: Array.isArray(t.checklist) ? t.checklist : [],
  }));
  return out;
}

// Rechte (Admin)
export const PERMS = [
  { key: "tasks", label: "Aufgaben anlegen & bearbeiten" },
  { key: "tasksDelete", label: "Aufgaben löschen" },
  { key: "events", label: "Termine anlegen, ändern, löschen & Müllkalender importieren" },
  { key: "payments", label: "Ausgaben erfassen, ändern, löschen" },
  { key: "investments", label: "Investitionen vorschlagen" },
  { key: "board", label: "Beiträge & Abstimmungen am Schwarzen Brett erstellen" },
  { key: "inventory", label: "Bestand anlegen, ändern, löschen" },
  { key: "categories", label: "Eigene Kategorien anlegen & löschen" },
];

// Admins dürfen alles. Gesperrte Profile nichts. Sonst gilt: Einstellung der Person, dann die für alle.
export function canDo(data, member, key) {
  if (!member) return false;
  if (member.isAdmin) return true;
  if (member.locked || member.role === "visitor") return false;
  const own = data.settings?.memberPerms?.[member.id]?.[key];
  if (own === true || own === false) return own;
  return data.settings?.perms?.[key] !== false;
}

export function fmtDateTime(ts) {
  const d = new Date(ts);
  return (
    d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) +
    ", " +
    d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
  );
}

export function dayLabel(ts) {
  const d = new Date(ts);
  const t = startOfToday();
  const diff = Math.round((t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (diff === 0) return "Heute";
  if (diff === 1) return "Gestern";
  return d.toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit" });
}

// Aufgaben-Logik
export function cleanChecklist(list) {
  return (list || [])
    .map((i) => ({ id: i.id || uid(), text: (i.text || "").trim().slice(0, 120) }))
    .filter((i) => i.text);
}

// Wendet Änderungen aus dem Formular auf eine bestehende Aufgabe an.
export function applyTaskEdit(t, taskData, formDue) {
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
      !!taskData.intervalDays;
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
export function assignTask(task, memberId) {
  if (task.mode === "fixed") return { ...task, fixedMemberId: memberId };
  const v = getTaskView(task);
  const cs = { ...(task.cycleState || {}) };
  cs[v.cycle] = { ...(cs[v.cycle] || {}), assigneeOverride: memberId };
  return { ...task, cycleState: cs };
}

export function describeTaskChanges(a, b, nameOf) {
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

export function checklistProgress(task, view) {
  const items = task.checklist || [];
  const checked = view.state.checked || {};
  const done = items.filter((i) => checked[i.id]).length;
  return { total: items.length, done };
}

// Anfragen (Übernehmen / Zuschieben / Tauschen)
export function assigneeOf(tasks, taskId) {
  const t = tasks.find((x) => x.id === taskId);
  return t ? getTaskView(t).assigneeId : null;
}

export function requestValid(req, tasks) {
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

export function applyRequestToTasks(req, tasks) {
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

export function requestText(req, tasks, nameOf) {
  const tn = (id) => `„${tasks.find((t) => t.id === id)?.name || "?"}“`;
  if (req.type === "handover")
    return `${nameOf(req.requesterId)} möchte ${tn(req.taskId)} an ${nameOf(req.targetId)} abgeben`;
  if (req.type === "takeover")
    return `${nameOf(req.requesterId)} möchte ${tn(req.taskId)} von ${nameOf(req.targetId)} übernehmen`;
  return `${nameOf(req.requesterId)} möchte ${tn(req.taskId)} gegen ${tn(req.otherTaskId)} von ${nameOf(req.targetId)} tauschen`;
}

// Abstimmungen / Investitionen
export function pollTotals(post) {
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

export const DEFAULT_EVENT_CATS = ["Müll", "Putzen", "Gäste & Feiern", "Rechnungen", "Sonstiges"];

export const DEFAULT_INV_CATS = ["Küche", "Bad", "Putzmittel", "Geräte", "Vorrat", "Sonstiges"];

export const CAT_COLORS = ["#5B7C8D", "#4A6B4F", "#8B5E83", "#A6622B", "#3B4A3A", "#B14B33", "#D9A441"];

export const catColor = (list, key) => {
  const i = (list || []).indexOf(key);
  return i < 0 ? "#3B4A3A" : CAT_COLORS[i % CAT_COLORS.length];
};

// Bestand: Haben/Soll
export function isTracked(it) {
  return it.soll !== undefined && it.soll !== null && it.soll !== "" && it.have !== undefined && it.have !== null && it.have !== "";
}

// Status ergibt sich allein aus der Menge: unter Soll = nachkaufen
export function invStatus(it) {
  if (it.kind === "device") return "have";
  if (isTracked(it)) return Number(it.have) < Number(it.soll) ? "need" : "have";
  return "have";
}

export function investmentSummary(inv) {
  const votes = inv.votes || {};
  const yes = Object.keys(votes).filter((k) => votes[k] === "yes");
  const no = Object.keys(votes).filter((k) => votes[k] === "no");
  const share = yes.length > 0 ? inv.amount / yes.length : null;
  return { yes, no, share };
}
