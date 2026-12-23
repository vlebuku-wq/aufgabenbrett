import React, { useState } from "react";
import { Plus, Pin, RotateCw, UserRound, X, Check, ArrowUp, ArrowDown, Package, Send, ShoppingCart, Vote, Lightbulb } from "lucide-react";
import { INTERVALS, formatEUR, uid, toISODate, getTaskView, cleanChecklist, isTracked } from "./logic.js";
import { Avatar, Btn, IconBtn, Field, Col, Row, enterToSubmit, MemberToggles, ToggleButton, ValuePicker, Switch, inputStyle, labelStyle, orderBtnStyle, badgeStyle } from "./ui.jsx";
import { toScale } from "./points.js";

// Checklisten-Editor
export function ChecklistEditor({ items, onChange }) {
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

// Eigene Kategorien
export function CategoryPicker({ cats, value, onChange, onAdd, onRemove, usedKeys, optional, canEdit = true }) {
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

// Aufgaben-Formular
export function TaskForm({ task, members, scale, isAdmin, onSave, onCancel }) {
  const view = task ? getTaskView(task) : null;
  const [name, setName] = useState(task?.name || "");
  const [description, setDescription] = useState(task?.description || "");
  const [checklist, setChecklist] = useState(task?.checklist || []);
  const [mode, setMode] = useState(task?.mode || "open");
  const [fixed, setFixed] = useState(task?.fixedMemberId || "");
  const [rot, setRot] = useState(task?.rotationMemberIds || []);
  const [interval, setIntervalDays] = useState(task?.intervalDays ? String(task.intervalDays) : "");
  const [due, setDue] = useState(view?.due || "");
  const [value, setValue] = useState(null);
  const [urgency, setUrgency] = useState(toScale(task?.urgency, scale));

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
        urgency: urgency ? { v: urgency, s: scale } : null,
        intervalDays: interval !== "" ? Math.max(1, Number(interval)) : null,
      },
      due || null,
      value ? { v: value, s: scale } : null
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

      {!task && (
        <Field label="Wert" hint="(wie viel Arbeit ist das?)">
          <ValuePicker scale={scale} value={value} onChange={setValue} label="Wert" />
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#8a7f6e" }}>
            {isAdmin ? "Als Admin gilt dein Wert sofort." : "Das ist dein Vorschlag. Er gilt, sobald alle für denselben Wert gestimmt haben."}
          </p>
        </Field>
      )}

      <Field label="Dringlichkeit" hint="(optional)">
        <ValuePicker scale={scale} value={urgency} onChange={setUrgency} label="Dringlichkeit" />
      </Field>

      <Field label="Wer macht es?">
        <Row>
          <ToggleButton active={mode === "open"} onClick={() => setMode("open")}>
            <UserRound size={13} /> Noch offen
          </ToggleButton>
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
        </>
      )}

      <Field label="Wiederholung" hint="(optional, in Tagen)">
            <Row style={{ marginBottom: 8 }}>
              {INTERVALS.map((iv) => (
                <ToggleButton key={iv.days} active={Number(interval) === iv.days} onClick={() => setIntervalDays(String(iv.days))}>
                  {iv.label}
                </ToggleButton>
              ))}
            </Row>
            <Row>
              <input type="number" min={1} value={interval} onChange={(e) => setIntervalDays(e.target.value)} placeholder="Eigene Anzahl Tage" style={{ ...inputStyle, width: 170 }} />
              {interval !== "" && <Btn kind="link" small onClick={() => setIntervalDays("")}>Einmalig</Btn>}
            </Row>
      </Field>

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

// Verschieben / Kommentar
export function PostponeForm({ task, onSave, onCancel }) {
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

// Anfrage stellen: Übernehmen / Zuschieben / Tauschen
export function RequestForm({ kind, task, tasks, members, meId, onSend, onCancel }) {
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

// Termin
export function EventForm({ event, cats, usedCats, canCats = true, onAddCat, onRemoveCat, onSave, onCancel }) {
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

// Zahlung
export function PaymentForm({ payment, prefill, members, meId, onSave, onCancel }) {
  const src = payment || prefill || {};
  const [description, setDescription] = useState(src.description || "");
  const [amount, setAmount] = useState(src.amount ? String(src.amount) : "");
  const [paidBy, setPaidBy] = useState(src.paidByMemberId || meId || members[0]?.id || "");
  const [parts, setParts] = useState(src.participantMemberIds || members.map((m) => m.id));
  const [date, setDate] = useState(src.date || "");
  const kasse = src.cat === "kasse";
  const amt = Number(String(amount).replace(",", "."));
  const ok = description.trim() && amt > 0 && paidBy && (kasse || parts.length > 0);
  function submit() {
    if (!ok) return;
    onSave({
      description: description.trim(),
      amount: amt,
      paidByMemberId: paidBy,
      participantMemberIds: kasse ? [] : parts,
      ...(kasse ? { cat: "kasse" } : {}),
      date: date || toISODate(new Date()),
    });
  }
  return (
    <Col>
      <Field label="Wofür?">
        <input autoFocus value={description} onChange={(e) => setDescription(e.target.value)} onKeyDown={enterToSubmit(submit)} placeholder="z. B. Wocheneinkauf" style={inputStyle} />
      </Field>
      <Field label="Betrag">
        <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="z. B. 60" style={inputStyle} />
      </Field>
      <Field label="Wer hat bezahlt?">
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} style={inputStyle}>
          <option value="">Auswählen …</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </Field>
      {kasse ? <p style={{ margin: 0, fontSize: 13, color: "#5c5346" }}>Kommt in die WG-Kasse und wird nicht aufgeteilt.</p> : <Field label="Aufteilen auf">
        <MemberToggles members={members} value={parts} onChange={setParts} />
        {amt > 0 && parts.length > 0 && (
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8a7f6e" }}>
            {formatEUR(amt / parts.length)} pro Person
          </p>
        )}
      </Field>}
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

// Investitionsvorschlag
export function InvestmentForm({ onSave, onCancel }) {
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
        <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="z. B. 240" style={inputStyle} />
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

// Schwarzes Brett: Vorschlag oder Abstimmung
export function PostForm({ onSave, onCancel }) {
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

// Bestand
export function InventoryForm({ item, cats, usedCats, members, canCats = true, onAddCat, onRemoveCat, onSave, onCancel }) {
  const [kind, setKind] = useState(item?.kind || "product");
  const [name, setName] = useState(item?.name || "");
  const [category, setCategory] = useState(item?.category || cats[0] || "");
  const [have, setHave] = useState(item && isTracked(item) ? String(item.have) : "");
  const [soll, setSoll] = useState(item && isTracked(item) ? String(item.soll) : "");
  const [unit, setUnit] = useState(item?.unit || "");
  const [count, setCount] = useState(item?.count ? String(item.count) : "");
  const [owner, setOwner] = useState(item?.owner || "");
  const [note, setNote] = useState(item?.note || "");
  const [toKasse, setToKasse] = useState(item?.toKasse !== false);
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
      ...(isProduct ? { toKasse } : {}),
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
            Fällt „Haben“ unter „Soll“, kommt das Produkt automatisch auf die Einkaufsliste.
          </p>
          <Row gap={12} style={{ flexWrap: "nowrap", marginTop: 12, justifyContent: "space-between" }}>
            <span style={{ fontSize: 14 }}>Einkäufe automatisch in die WG-Kasse eintragen</span>
            <Switch on={toKasse} onChange={setToKasse} label="Einkäufe in die WG-Kasse eintragen" />
          </Row>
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

// Wiederkehrende Zahlung: wird an jedem Fälligkeitstag automatisch als Ausgabe eingetragen
export function RecurringForm({ item, members, meId, onSave, onCancel }) {
  const [description, setDescription] = useState(item?.description || "");
  const [amount, setAmount] = useState(item?.amount ? String(item.amount) : "");
  const [paidBy, setPaidBy] = useState(item?.paidByMemberId || meId);
  const [parts, setParts] = useState(item?.participantMemberIds || members.map((m) => m.id));
  const [months, setMonths] = useState(item?.months || 1);
  const [nextDate, setNextDate] = useState(item?.nextDate || toISODate(new Date()));
  const amt = Number(amount);
  const ok = description.trim() && amt > 0 && paidBy && parts.length > 0 && nextDate;
  function submit() {
    if (!ok) return;
    onSave({
      description: description.trim().slice(0, 80), amount: amt, paidByMemberId: paidBy, participantMemberIds: parts, months, nextDate,
      day: item && item.nextDate === nextDate && item.day ? item.day : Number(nextDate.slice(8)),
    });
  }
  return (
    <Col>
      <Field label="Wofür?">
        <Row style={{ marginBottom: 8 }}>
          {["Strom", "Wasser", "WLAN"].map((n) => <ToggleButton key={n} active={description === n} onClick={() => setDescription(n)}>{n}</ToggleButton>)}
        </Row>
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="z. B. Strom" style={inputStyle} />
      </Field>
      <Field label="Betrag"><input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="z. B. 45" style={inputStyle} /></Field>
      <Field label="Wie oft?">
        <Row>
          {[[1, "Jeden Monat"], [3, "Alle 3 Monate"], [12, "Jedes Jahr"]].map(([n, l]) => <ToggleButton key={n} active={months === n} onClick={() => setMonths(n)}>{l}</ToggleButton>)}
        </Row>
      </Field>
      <Field label="Nächste Zahlung am"><input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} style={inputStyle} /></Field>
      <Field label="Wer bezahlt?">
        <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} style={inputStyle}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
      </Field>
      <Field label="Aufteilen auf">
        <MemberToggles members={members} value={parts} onChange={setParts} />
        {amt > 0 && parts.length > 0 && <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8a7f6e" }}>{formatEUR(amt / parts.length)} pro Person</p>}
      </Field>
      <p style={{ margin: 0, fontSize: 12, color: "#8a7f6e" }}>Am Fälligkeitstag erscheint die Zahlung automatisch bei den Ausgaben.</p>
      <Row style={{ justifyContent: "flex-end" }}>
        <Btn onClick={onCancel}>Abbrechen</Btn>
        <Btn kind="primary" onClick={submit} disabled={!ok}><Check size={15} /> Speichern</Btn>
      </Row>
    </Col>
  );
}
