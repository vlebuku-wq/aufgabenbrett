// Wiederkehrende Zahlungen (Strom, Wasser, WLAN …): bucht fällige Monate automatisch.
// Die Kennung enthält das Datum, deshalb wird nichts doppelt eingetragen.
export function addMonths(iso, n, day) {
  const [y, m, d] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day || d, last));
  return first.toISOString().slice(0, 10);
}

export function applyRecurring(doc, today) {
  const added = [];
  const recurring = doc.recurring.map((r) => {
    if (r.paused || !r.nextDate) return r;
    let next = r.nextDate;
    for (let i = 0; next <= today && i < 36; i++) {
      const id = `rec-${r.id}-${next}`;
      if (!doc.payments.some((p) => p.id === id))
        added.unshift({
          id, createdAt: Date.now(), description: r.description, amount: r.amount, paidByMemberId: r.paidByMemberId,
          participantMemberIds: r.participantMemberIds, date: next, recurringId: r.id,
        });
      next = addMonths(next, r.months || 1, r.day);
    }
    return next === r.nextDate ? r : { ...r, nextDate: next };
  });
  if (!recurring.some((r, i) => r !== doc.recurring[i])) return doc;
  const history = added.map((p) => ({ id: `h-${p.id}`, ts: Date.now(), by: null, byName: "WG-Life", text: `hat die monatliche Zahlung „${p.description}“ eingetragen` }));
  return { ...doc, recurring, payments: [...added, ...doc.payments], history: [...history, ...doc.history] };
}
export const hasDueRecurring = (doc, today) => doc.recurring.some((r) => !r.paused && r.nextDate && r.nextDate <= today);
