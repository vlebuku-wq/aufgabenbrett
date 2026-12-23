// Werte (Aufwand, Dringlichkeit) werden immer mit ihrem Punktesystem gespeichert:
// { v: 8, s: "ten" } oder { v: 2, s: "grade" }. So bleibt beim Umstellen alles erhalten.
export const SCALES = {
  ten: { label: "1 bis 10", values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], hint: "10 = am meisten" },
  grade: { label: "Schulnoten 1 bis 6", values: [1, 2, 3, 4, 5, 6], hint: "1 = am meisten" },
};
const GRADE_TO_TEN = [null, 10, 8, 6, 5, 3, 1];

export function toScale(val, scale) {
  if (!val) return null;
  if (val.s === scale) return val.v;
  return scale === "ten" ? GRADE_TO_TEN[val.v] : 7 - Math.ceil((val.v * 6) / 10);
}
export const pointsOf = (val) => toScale(val, "ten") || 0;
export const valueText = (val, scale) => {
  if (!val) return "";
  const v = toScale(val, scale);
  return scale === "ten" ? `${v}/10` : `Note ${v}`;
};

export const votersOf = (members) => members.filter((m) => m.role !== "visitor" && !m.locked);

// Bestätigt Werte, sobald alle für denselben gestimmt haben, und trägt bestätigte
// Werte bei bereits erledigten Aufgaben nach.
export function settleVotes(doc, members, scale) {
  const voters = votersOf(members);
  let changed = false;
  const tasks = doc.tasks.map((t) => {
    if (!t.votes || !voters.length) return t;
    const given = voters.map((m) => toScale(t.votes[m.id], scale));
    if (given.some((v) => v === null) || new Set(given).size !== 1) return t;
    changed = true;
    const { votes, ...rest } = t;
    return { ...rest, value: { v: given[0], s: scale } };
  });
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const completions = doc.completions.map((c) => {
    if (c.value || !byId[c.taskId]?.value) return c;
    changed = true;
    return { ...c, value: byId[c.taskId].value };
  });
  return changed ? { ...doc, tasks, completions } : doc;
}

// Auswertung für Profil und Scoreboard. days = null zählt alles.
export function scoreboard(members, completions, days, now = Date.now()) {
  const since = days ? now - days * 86400000 : 0;
  return votersOf(members)
    .map((m) => {
      const own = completions.filter((c) => c.by === m.id && c.ts >= since);
      return { member: m, count: own.length, points: own.reduce((s, c) => s + pointsOf(c.value), 0), open: own.filter((c) => !c.value).length };
    })
    .sort((a, b) => b.points - a.points || b.count - a.count);
}
export function topTasks(completions, memberId) {
  const n = {};
  completions.filter((c) => c.by === memberId).forEach((c) => { n[c.name] = (n[c.name] || 0) + 1; });
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5);
}
