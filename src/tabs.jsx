import React, { useState } from "react";
import { Plus, Pin, RotateCw, Users, Check, Pencil, CalendarDays, ClipboardList, MessageSquare, ListChecks, Package, UserRound, Repeat, HandHelping, Send, ThumbsUp, ThumbsDown, ShoppingCart, Vote, Lightbulb, Inbox, Flame, Star, PiggyBank, Receipt, Undo2 } from "lucide-react";
import { formatEUR, computeBalances, computePairwiseDebts, toISODate, formatShortDate, getTaskView, STATUS_STYLE, statusLabel, nextRotationDate, eventOccurrence, daysUntil, isReminderActive, getMonthEventDays, fmtDateTime, dayLabel, isKasse, checklistProgress, requestValid, requestText, pollTotals, catColor, invStatus, investmentSummary } from "./logic.js";
import { Avatar, Btn, IconBtn, Col, Row, ConfirmDelete, enterToSubmit, CheckButton, ToggleButton, inputStyle, labelStyle, orderBtnStyle, badgeStyle, calendarNavBtnStyle, Section, ValuePicker } from "./ui.jsx";
import { toScale, valueText, votersOf, pointsOf } from "./points.js";

export function MonthCalendar({ calendarMonth, setCalendarMonth, monthEventDays }) {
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

// Aufgaben
export function TaskStatusLine({ view }) {
  const st = STATUS_STYLE[view.status];
  if (!statusLabel(view)) return null;
  return (
    <p style={{ margin: "8px 0 0", fontSize: 12, fontWeight: 700, color: st.text }}>
      {statusLabel(view)}
      {view.state.postponedFrom ? ` · verschoben von ${formatShortDate(view.state.postponedFrom)}` : ""}
    </p>
  );
}

export function RequestsPanel({ app }) {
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

export function TaskBadges({ app, task }) {
  const waiting = !!task.votes;
  return (
    <Row gap={6} style={{ marginBottom: 8, paddingRight: 28 }}>
      {(task.value || waiting) && (
        <span style={{ ...badgeStyle, background: waiting ? "#F3E7C9" : "#DDE8D6", color: waiting ? "#7a5c17" : "#33502f" }}>
          <Star size={11} /> {task.value ? `Wert ${valueText(task.value, app.scale)}` : "Wert offen"}
        </span>
      )}
      {task.urgency && (
        <span style={{ ...badgeStyle, ...(pointsOf(task.urgency) >= 7 ? { background: "#F8E1DB", color: "#8f3420" } : {}) }}>
          <Flame size={11} /> Dringend {valueText(task.urgency, app.scale)}
        </span>
      )}
      {task.mode === "rotation" && <span style={badgeStyle}><RotateCw size={11} /> Wechselt</span>}
      {task.mode === "fixed" && <span style={badgeStyle}><Pin size={11} /> Fest</span>}
    </Row>
  );
}

// Abstimmung über den Wert: gilt erst, wenn alle denselben Wert gewählt haben.
export function ValueVote({ app, task }) {
  const { scale, me } = app;
  const [open, setOpen] = useState(false);
  const voters = votersOf(app.data.members);
  const votes = task.votes || {};
  const given = voters.filter((m) => votes[m.id]);
  const mine = task.votes ? toScale(votes[me.id], scale) : toScale(task.value, scale);
  const picking = !app.readOnly && (open || (task.votes && !app.isAdmin) || (!task.value && app.isAdmin));
  return (
    <div>
      <div style={labelStyle}>Wert</div>
      {task.value
        ? <p style={{ margin: "0 0 8px", fontSize: 14 }}><strong>{valueText(task.value, scale)}</strong>, bestätigt{task.votes ? ". Es wird gerade neu abgestimmt." : ""}</p>
        : <p style={{ margin: "0 0 8px", fontSize: 14 }}>Noch nicht bestätigt. {app.isAdmin ? "Als Admin kannst du ihn direkt festlegen." : "Er gilt, sobald alle denselben Wert gewählt haben."}</p>}
      {task.votes && (
        <Row gap={6} style={{ marginBottom: 10 }}>
          {voters.map((m) => (
            <span key={m.id} style={{ ...badgeStyle, gap: 6, background: votes[m.id] ? "#DDE8D6" : "#EDE4D2" }}><Avatar m={m} size={18} /> {m.name}: {votes[m.id] ? valueText(votes[m.id], scale) : "fehlt noch"}</span>
          ))}
        </Row>
      )}
      {task.votes && given.length === voters.length && <p style={{ margin: "0 0 8px", fontSize: 13, color: "#8f3420", fontWeight: 600 }}>Alle haben gewählt, aber nicht denselben Wert. Einigt euch und wählt noch einmal.</p>}
      {picking && <ValuePicker scale={scale} value={mine} label="Wert" onChange={(v) => { if (v) app.voteValue(task.id, v); setOpen(false); }} />}
      {!picking && !app.readOnly && <Btn small onClick={() => setOpen(true)}><Star size={13} /> {app.isAdmin ? "Wert ändern" : "Anderen Wert vorschlagen"}</Btn>}
    </div>
  );
}

export function TaskCard({ app, task, index }) {
  const { byId, setModal } = app;
  const [showList, setShowList] = useState(false);
  const view = getTaskView(task);
  const st = STATUS_STYLE[view.status];
  const assignee = byId[view.assigneeId];
  const nextDate = nextRotationDate(task);
  const prog = checklistProgress(task, view);
  const rot = (index % 5) - 2;
  return (
    <div
      className="fb-card wl-tilt"
      style={{
        "--rot": `${rot}deg`, padding: "22px 18px 16px", background: st.bg,
        borderTop: `4px solid ${view.status === "neutral" ? "transparent" : st.border}`,
      }}
    >
      <div className="fb-pin" style={{ background: assignee?.color || "#8a7f6e" }} />
      <div style={{ position: "absolute", top: 8, right: 8, display: "flex", gap: 4 }}>
        {app.can("tasks") && (<IconBtn label={`${task.name} bearbeiten`} onClick={() => setModal({ type: "taskForm", id: task.id })} color="#c2b8a3"><Pencil size={14} /></IconBtn>)}
      </div>

      <TaskBadges app={app} task={task} />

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
        <span style={{ fontSize: 13, color: "#75695a" }}>Noch niemand zugewiesen</span>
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
                    <CheckButton checked={on} disabled={app.readOnly} onClick={() => app.toggleCheckItem(task.id, it.id)} label={it.text} />
                    <span style={{ fontSize: 13, color: "#2B2620", textDecoration: on ? "line-through" : "none", opacity: on ? 0.6 : 1 }}>{it.text}</span>
                  </Row>
                );
              })}
            </Col>
          )}
        </div>
      )}
      {nextDate && (
        <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8a7f6e" }}>
          {task.mode === "rotation" ? "Wechsel" : "Neue Runde"} am {nextDate.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}
        </p>
      )}
      <TaskStatusLine view={view} />
      {view.status === "done" && app.nameOf(view.state.doneBy) && <p className="wl-muted" style={{ margin: "2px 0 0" }}>von {app.nameOf(view.state.doneBy)}</p>}
      {view.state.comment && (
        <p style={{ margin: "6px 0 0", fontSize: 12, color: "#5c5346", lineHeight: 1.4, display: "flex", gap: 6, alignItems: "flex-start" }}>
          <MessageSquare size={12} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{view.state.comment}</span>
        </p>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, paddingTop: 10, borderTop: "1px dashed #ddd3c0" }}>
        <button
          type="button"
          disabled={app.readOnly}
          onClick={() => app.toggleDone(task.id)}
          style={{ minHeight: 40, display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", padding: 0, fontSize: 13, fontWeight: 700, color: view.status === "done" ? "#3B5A3F" : "#2B2620" }}
        >
          <CheckButton checked={view.status === "done"} as="span" label={`${task.name} abhaken`} />
          {view.status === "done" ? "Erledigt" : "Abhaken"}
        </button>
        <button
          type="button"
          onClick={() => setModal({ type: "taskDetail", id: task.id })}
          style={{ minHeight: 40, marginLeft: "auto", display: "flex", alignItems: "center", gap: 5, background: "none", border: "none", cursor: "pointer", padding: 0, fontSize: 12, fontWeight: 700, color: "#5B7C8D" }}
        >
          Details
        </button>
      </div>
    </div>
  );
}

export function TaskDetail({ app, task }) {
  const { me, byId, nameOf, data, setModal } = app;
  const view = getTaskView(task);
  const st = STATUS_STYLE[view.status];
  const assignee = byId[view.assigneeId];
  const prog = checklistProgress(task, view);
  const checked = view.state.checked || {};
  const mineTask = view.assigneeId === me.id;
  const pending = data.requests.filter((r) => r.status === "open" && (r.taskId === task.id || r.otherTaskId === task.id) && requestValid(r, data.tasks));
  const hasOthers = votersOf(data.members).length > 1;

  return (
    <Col gap={16}>
      <Row gap={10} style={{ justifyContent: "space-between" }}>
        <Row gap={8}>
          {assignee ? <Avatar m={assignee} size={28} /> : null}
          <span className="fb-hand" style={{ fontSize: 24, fontWeight: 700 }}>{assignee ? assignee.name : "Niemand zugewiesen"}</span>
        </Row>
        <span style={badgeStyle}>{task.mode === "rotation" ? "Wechselt" : task.mode === "fixed" ? "Feste Person" : "Offen für alle"}</span>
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
            {prog.done > 0 && !app.readOnly && <Btn kind="link" small onClick={() => app.resetChecklist(task.id)}>Zurücksetzen</Btn>}
          </Row>
          <div style={{ height: 6, borderRadius: 3, background: "#e6dcc8", marginBottom: 10, overflow: "hidden" }}>
            <div style={{ width: `${(prog.done / prog.total) * 100}%`, height: "100%", background: "#4A6B4F", transition: "width .2s" }} />
          </div>
          <Col gap={8}>
            {task.checklist.map((it) => (
              <Row key={it.id} gap={10} style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                <CheckButton checked={!!checked[it.id]} disabled={app.readOnly} onClick={() => app.toggleCheckItem(task.id, it.id)} label={it.text} />
                <span style={{ fontSize: 14, color: "#2B2620", textDecoration: checked[it.id] ? "line-through" : "none", opacity: checked[it.id] ? 0.6 : 1, paddingTop: 1 }}>{it.text}</span>
              </Row>
            ))}
          </Col>
          <p style={{ margin: "8px 0 0", fontSize: 11, color: "#a89b83" }}>
            Die Haken gelten für diese Runde und starten bei der nächsten neu.
          </p>
        </div>
      )}

      <ValueVote app={app} task={task} />
      {task.urgency && <div><div style={labelStyle}>Dringlichkeit</div><strong style={{ fontSize: 14 }}>{valueText(task.urgency, app.scale)}</strong></div>}

      {pending.length > 0 && (
        <div style={{ fontSize: 13, color: "#8a6a1f", background: "#F3E7C9", borderRadius: 8, padding: "8px 12px" }}>
          {pending.map((r) => <div key={r.id}>Offene Anfrage: {requestText(r, data.tasks, nameOf)}</div>)}
        </div>
      )}

      {!app.readOnly && <Row>
        <Btn kind="primary" onClick={() => app.toggleDone(task.id)}>
          <Check size={15} /> {view.status === "done" ? "Wieder öffnen" : "Als erledigt markieren"}
        </Btn>
        <Btn onClick={() => setModal({ type: "postpone", id: task.id })}><CalendarDays size={14} /> Verschieben</Btn>
        {view.status === "done" && !task.intervalDays && <Btn onClick={() => app.newRound(task.id)}><Undo2 size={14} /> Neue Runde</Btn>}
      </Row>}

      {hasOthers && !app.readOnly && (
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

export function TasksTab({ app }) {
  const { data, me, byId, setModal } = app;
  const [viewMode, setViewMode] = useState("board");
  const { tasks, members } = data;

  const rank = { overdue: 0, "due-today": 0, neutral: 1, done: 2 };
  const sortRows = (list) =>
    [...list].sort((a, b) => {
      const r = rank[a.view.status] - rank[b.view.status];
      if (r !== 0) return r;
      const u = pointsOf(b.task.urgency) - pointsOf(a.task.urgency);
      if (u !== 0) return u;
      return (a.view.due || "9999") < (b.view.due || "9999") ? -1 : 1;
    });
  const rows = tasks.map((t) => ({ task: t, view: getTaskView(t) }));
  const mineOpen = rows.filter((r) => r.view.assigneeId === me.id && r.view.status !== "done").length;

  return (
    <>
      <RequestsPanel app={app} />
      <Row gap={8} style={{ marginBottom: 20 }}>
        <ToggleButton active={viewMode === "board"} onClick={() => setViewMode("board")}><ClipboardList size={14} /> Brett</ToggleButton>
        {!app.readOnly && <ToggleButton active={viewMode === "mine"} onClick={() => setViewMode("mine")}><UserRound size={14} /> Meine ({mineOpen})</ToggleButton>}
        <ToggleButton active={viewMode === "person"} onClick={() => setViewMode("person")}><Users size={14} /> Pro Person</ToggleButton>
        {app.can("tasks") && (<Btn kind="light" style={{ marginLeft: "auto" }} onClick={() => setModal({ type: "taskForm", id: null })}><Plus size={15} /> Aufgabe hinzufügen</Btn>)}
      </Row>

      {viewMode === "board" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(230px, 100%), 1fr))", gap: 28, paddingTop: 8 }}>
          {sortRows(rows).map(({ task }, i) => <TaskCard key={task.id} app={app} task={task} index={i} />)}
          {tasks.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Noch keine Aufgaben. Leg die erste an.</span>}
        </div>
      )}

      {(viewMode === "person" || viewMode === "mine") && (() => {
        const groups = (viewMode === "mine" ? members.filter((m) => m.id === me.id) : votersOf(members)).map((m) => ({
          key: m.id, title: m.name, member: m, rows: sortRows(rows.filter((r) => r.view.assigneeId === m.id)),
        }));
        const unassigned = sortRows(rows.filter((r) => !byId[r.view.assigneeId]));
        if (unassigned.length > 0 && viewMode === "person")
          groups.push({ key: "none", title: "Nicht zugewiesen", member: null, rows: unassigned });
        return (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(260px, 100%), 1fr))", gap: 20 }}>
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
                          <CheckButton checked={view.status === "done"} disabled={app.readOnly} onClick={() => app.toggleDone(task.id)} label={`${task.name} abhaken`} />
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

// Termine
export function EventsTab({ app }) {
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
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(230px, 100%), 1fr))", gap: 24, paddingTop: 8 }}>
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
        {events.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Noch keine Termine.</span>}
      </div>
    </>
  );
}

// Zahlungen + Investitionen
export function InvestmentCard({ app, inv }) {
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
        {inv.status === "open" && !app.readOnly && (
          <>
            <Btn small kind={myVote === "yes" ? "primary" : "ghost"} onClick={() => app.voteInvestment(inv.id, "yes")}><ThumbsUp size={13} /> Bin dabei</Btn>
            <Btn small kind={myVote === "no" ? "danger" : "ghost"} onClick={() => app.voteInvestment(inv.id, "no")}><ThumbsDown size={13} /> Nein</Btn>
            <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "accepted")}>Beschließen</Btn>
            <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "rejected")}>Ablehnen</Btn>
          </>
        )}
        {inv.status === "accepted" && !app.readOnly && (
          <>
            <Btn small kind="primary" onClick={() => setModal({
              type: "payment", investmentId: inv.id,
              prefill: { description: inv.title, amount: inv.amount, paidByMemberId: me.id, participantMemberIds: sum.yes.filter((id) => byId[id]) },
            })}><ShoppingCart size={13} /> Gekauft – Ausgabe erfassen</Btn>
            <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "open")}>Wieder öffnen</Btn>
          </>
        )}
        {inv.status === "rejected" && !app.readOnly && <Btn small kind="link" onClick={() => app.decideInvestment(inv.id, "open")}>Wieder öffnen</Btn>}
        {(inv.proposerId === me.id) && <span style={{ marginLeft: "auto" }}><ConfirmDelete label="Vorschlag löschen" onConfirm={() => app.removeInvestment(inv.id)} /></span>}
      </Row>
    </div>
  );
}

export function PaymentsTab({ app }) {
  const { data, setModal } = app;
  const [view, setView] = useState("ausgaben");
  return (
    <>
      <div className="wl-seg" role="group" aria-label="Bereich">
        {[["ausgaben", "Ausgaben"], ["monatlich", "Monatlich"], ["kasse", "WG-Kasse"]].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={view === k} className={view === k ? "on" : ""} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>
      {view === "ausgaben" && <Expenses app={app} />}
      {view === "monatlich" && <Recurring app={app} />}
      {view === "kasse" && <Kasse app={app} />}
    </>
  );
}

const dateText = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("de-DE");
const EVERY = { 1: "jeden Monat", 3: "alle 3 Monate", 12: "jedes Jahr" };

export function PaymentRow({ app, p, children }) {
  return (
    <div className="fb-card" style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 10 }}>
      <Avatar m={app.byId[p.paidByMemberId]} size={30} />
      <div className="wl-grow">
        <div style={{ fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" }}>{p.description}</div>
        <div className="wl-muted">{children}</div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div className="fb-display" style={{ fontSize: 17, fontWeight: 700 }}>{isKasse(p) && !p.amount ? <span style={{ fontSize: 14, color: "#9A3A25" }}>Preis fehlt</span> : formatEUR(p.amount)}</div>
        {app.can("payments") && (
          <Row gap={8} style={{ justifyContent: "flex-end", marginTop: 4 }}>
            <IconBtn label={`${p.description} bearbeiten`} onClick={() => app.setModal({ type: "payment", id: p.id })}><Pencil size={16} /></IconBtn>
            <ConfirmDelete label={`${p.description} löschen`} onConfirm={() => app.removePayment(p.id)} size={16} />
          </Row>
        )}
      </div>
    </div>
  );
}

function Expenses({ app }) {
  const { data, byId, setModal } = app;
  const { investments } = data;
  const members = data.members.filter((m) => m.role !== "visitor");
  const payments = data.payments.filter((p) => !isKasse(p));
  const balances = computeBalances(members, payments);
  const debts = computePairwiseDebts(members, payments);
  const openInv = investments.filter((i) => i.status === "open" || i.status === "accepted");
  const closedInv = investments.filter((i) => i.status === "rejected" || i.status === "bought");
  const [limit, setLimit] = useState(30);
  return (
    <>
      <Row style={{ marginBottom: 20 }}>
        {app.can("payments") && <Btn kind="primary" onClick={() => setModal({ type: "payment", id: null })}><Plus size={16} /> Ausgabe erfassen</Btn>}
        {app.can("investments") && <Btn kind="light" onClick={() => setModal({ type: "investment" })}><Lightbulb size={15} /> Investition vorschlagen</Btn>}
      </Row>
      {openInv.length > 0 && (
        <Section id="inv" title="Investitionsvorschläge" count={openInv.length}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(290px, 100%), 1fr))", gap: 16 }}>
            {openInv.map((inv) => <InvestmentCard key={inv.id} app={app} inv={inv} />)}
          </div>
        </Section>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 16, marginBottom: 20 }}>
        <div className="fb-card" style={{ padding: 16 }}>
          <h2 className="fb-display wl-card-title">Kontostand</h2>
          <Col gap={8}>
            {balances.map((b) => (
              <Row key={b.id} gap={10} style={{ flexWrap: "nowrap" }}>
                <Avatar m={byId[b.id]} size={26} />
                <span className="wl-grow" style={{ fontSize: 14 }}>{b.name}</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: b.amount > 0.004 ? "#3B5A3F" : b.amount < -0.004 ? "#9A3A25" : "#75695a" }}>
                  {b.amount > 0.004 ? "+" : ""}{formatEUR(Math.abs(b.amount) < 0.005 ? 0 : b.amount)}
                </span>
              </Row>
            ))}
          </Col>
        </div>
        <div className="fb-card" style={{ padding: 16 }}>
          <h2 className="fb-display wl-card-title">Wer schuldet wem?</h2>
          <Col gap={8}>
            {debts.map((d, i) => (
              <Row key={i} gap={8} style={{ flexWrap: "nowrap", fontSize: 14 }}>
                <Avatar m={d.from} size={26} />
                <span className="wl-grow"><strong>{d.from.name}</strong> an <strong>{d.to.name}</strong></span>
                <span style={{ fontWeight: 700 }}>{formatEUR(d.amount)}</span>
              </Row>
            ))}
            {debts.length === 0 && <span className="wl-muted">Alles ausgeglichen.</span>}
          </Col>
        </div>
      </div>
      <Section id="ausgaben" title="Ausgaben" count={payments.length}>
        <Col gap={10}>
          {payments.slice(0, limit).map((p) => {
            const parts = p.participantMemberIds.filter((id) => byId[id]);
            return (
              <PaymentRow key={p.id} app={app} p={p}>
                {byId[p.paidByMemberId]?.name || "?"} hat bezahlt, {dateText(p.date)}{p.recurringId ? ", regelmäßig" : ""}<br />
                Geteilt auf {parts.map((id) => byId[id].name).join(", ")} ({formatEUR(p.amount / Math.max(1, parts.length))} pro Person)
              </PaymentRow>
            );
          })}
          {payments.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Noch keine Ausgaben.</span>}
          {payments.length > limit && <Btn kind="light" onClick={() => setLimit(limit + 30)}>Ältere anzeigen</Btn>}
        </Col>
      </Section>
      {closedInv.length > 0 && (
        <Section id="inv-alt" title="Abgeschlossene Vorschläge" count={closedInv.length} defaultOpen={false}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(290px, 100%), 1fr))", gap: 16 }}>
            {closedInv.map((inv) => <InvestmentCard key={inv.id} app={app} inv={inv} />)}
          </div>
        </Section>
      )}
    </>
  );
}

function Recurring({ app }) {
  const { data, byId, setModal } = app;
  const list = [...data.recurring].sort((a, b) => (a.nextDate < b.nextDate ? -1 : 1));
  const perMonth = list.reduce((s, r) => s + r.amount / (r.months || 1), 0);
  return (
    <>
      {app.can("payments") && <Btn kind="primary" style={{ marginBottom: 16 }} onClick={() => setModal({ type: "recurring", id: null })}><Plus size={16} /> Regelmäßige Zahlung anlegen</Btn>}
      {list.length === 0 ? (
        <div className="fb-card" style={{ padding: 18 }}>
          <strong>Noch keine regelmäßigen Zahlungen</strong>
          <p className="wl-muted" style={{ margin: "6px 0 0" }}>Trag hier Strom, Wasser oder WLAN ein. Am Fälligkeitstag erscheint die Zahlung dann von selbst bei den Ausgaben.</p>
        </div>
      ) : (
        <>
          <div className="fb-card" style={{ padding: "12px 16px", marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 14 }}>Zusammen im Monat</span><strong className="fb-display" style={{ fontSize: 20 }}>{formatEUR(perMonth)}</strong>
          </div>
          <Col gap={10}>
            {list.map((r) => (
              <div key={r.id} className="fb-card" style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 10 }}>
                <Avatar m={byId[r.paidByMemberId]} size={30} />
                <div className="wl-grow">
                  <div style={{ fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" }}>{r.description}</div>
                  <div className="wl-muted">{byId[r.paidByMemberId]?.name || "?"} bezahlt {EVERY[r.months] || ""}<br />Nächste Zahlung am {dateText(r.nextDate)}</div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div className="fb-display" style={{ fontSize: 17, fontWeight: 700 }}>{formatEUR(r.amount)}</div>
                  {app.can("payments") && (
                    <Row gap={8} style={{ justifyContent: "flex-end", marginTop: 4 }}>
                      <IconBtn label={`${r.description} bearbeiten`} onClick={() => setModal({ type: "recurring", id: r.id })}><Pencil size={16} /></IconBtn>
                      <ConfirmDelete label={`${r.description} beenden`} onConfirm={() => app.removeRecurring(r.id)} size={16} />
                    </Row>
                  )}
                </div>
              </div>
            ))}
          </Col>
        </>
      )}
    </>
  );
}

// WG-Kasse: zeigt nur, wer wie viel eingezahlt hat. Hier wird nichts verrechnet.
function Kasse({ app }) {
  const { data, byId } = app;
  const [limit, setLimit] = useState(30);
  const list = data.payments.filter(isKasse);
  const total = list.reduce((s, p) => s + p.amount, 0);
  const rows = data.members.filter((m) => m.role !== "visitor" || list.some((p) => p.paidByMemberId === m.id))
    .map((m) => ({ m, sum: list.filter((p) => p.paidByMemberId === m.id).reduce((s, p) => s + p.amount, 0) }))
    .sort((a, b) => b.sum - a.sum);
  const max = Math.max(0.01, ...rows.map((r) => r.sum));
  return (
    <>
      <div className="fb-card" style={{ padding: 16, marginBottom: 20 }}>
        <Row style={{ justifyContent: "space-between", marginBottom: 6 }}>
          <h2 className="fb-display wl-card-title" style={{ margin: 0 }}><PiggyBank size={18} style={{ verticalAlign: -3, marginRight: 6 }} />Eingezahlt</h2>
          <strong className="fb-display" style={{ fontSize: 20 }}>{formatEUR(total)}</strong>
        </Row>
        {rows.map(({ m, sum }) => (
          <div key={m.id} className="wl-line">
            <Avatar m={m} size={30} />
            <div className="wl-grow">
              <Row style={{ justifyContent: "space-between", flexWrap: "nowrap" }}><strong>{m.name}</strong><strong>{formatEUR(sum)}</strong></Row>
              <div className="wl-bar"><i style={{ width: `${(sum / max) * 100}%` }} /></div>
            </div>
          </div>
        ))}
        <p className="wl-muted" style={{ margin: "10px 0 0" }}>Einkäufe aus dem Bestand landen automatisch hier. Schulden werden daraus nicht berechnet.</p>
      </div>
      <Section id="kasse" title="Einkäufe" icon={<Receipt size={18} />} count={list.length}>
        <Col gap={10}>
          {list.slice(0, limit).map((p) => <PaymentRow key={p.id} app={app} p={p}>{byId[p.paidByMemberId]?.name || "?"}, {dateText(p.date)}</PaymentRow>)}
          {!list.length && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Noch nichts eingekauft.</span>}
          {list.length > limit && <Btn kind="light" onClick={() => setLimit(limit + 30)}>Ältere anzeigen</Btn>}
        </Col>
      </Section>
    </>
  );
}

// Schwarzes Brett
export function PostCard({ app, post, index }) {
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
    <div className="fb-card wl-tilt" style={{ padding: "22px 18px 16px", "--rot": `${rot}deg`, background: closed ? "#EFE9DA" : "#FAF6EE" }}>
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
                disabled={closed || app.readOnly}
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
            {voters} von {votersOf(app.data.members).length} haben abgestimmt{post.multi ? " · Mehrfachauswahl" : ""}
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
          <Btn small disabled={app.readOnly} kind={myIdeaVote === "yes" ? "primary" : "ghost"} onClick={() => app.voteIdea(post.id, "yes")}><ThumbsUp size={13} /> Dafür · {idea.yes.length}</Btn>
          <Btn small disabled={app.readOnly} kind={myIdeaVote === "no" ? "danger" : "ghost"} onClick={() => app.voteIdea(post.id, "no")}><ThumbsDown size={13} /> Dagegen · {idea.no.length}</Btn>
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
          {!app.readOnly && <Row gap={6} style={{ flexWrap: "nowrap" }}>
            <input
              value={comment} maxLength={300} placeholder="Kommentar schreiben …"
              onChange={(e) => setComment(e.target.value)}
              onKeyDown={enterToSubmit(() => { app.addComment(post.id, comment); setComment(""); })}
              style={{ ...inputStyle, padding: "7px 10px" }}
            />
            <Btn small kind="primary" disabled={!comment.trim()} onClick={() => { app.addComment(post.id, comment); setComment(""); }} aria-label="Kommentar senden"><Send size={13} /></Btn>
          </Row>}
        </Col>
      )}
    </div>
  );
}

export function BoardTab({ app }) {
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
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(270px, 100%), 1fr))", gap: 28, paddingTop: 8 }}>
        {active.map((p, i) => <PostCard key={p.id} app={app} post={p} index={i} />)}
        {active.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Das Brett ist leer. Macht einen Vorschlag oder startet eine Abstimmung.</span>}
      </div>
      {done.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <Btn kind="light" small onClick={() => setShowDone(!showDone)}>
            {showDone ? "Abgeschlossene ausblenden" : `Abgeschlossene (${done.length})`}
          </Btn>
          {showDone && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(270px, 100%), 1fr))", gap: 28, marginTop: 20 }}>
              {done.map((p, i) => <PostCard key={p.id} app={app} post={p} index={i} />)}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// Bestand
export function InventoryItem({ app, it }) {
  const { me, byId, setModal } = app;
  const [mode, setMode] = useState(null); // null | "claim" | "buy"
  const [claimDate, setClaimDate] = useState("");
  const [bought, setBought] = useState("");
  const [price, setPrice] = useState("");
  const toKasse = it.toKasse !== false;
  function buy() {
    if (!(Number(bought) > 0)) return;
    app.refillItem(it.id, bought, price);
    setMode(null);
    setPrice("");
  }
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
        {!app.readOnly && <Row gap={6}>
          <button type="button" aria-label={`${it.name} weniger`} onClick={() => app.setHave(it.id, Number(it.have) - 1)} style={orderBtnStyle}>−</button>
          <button type="button" aria-label={`${it.name} mehr`} onClick={() => app.setHave(it.id, Number(it.have) + 1)} style={orderBtnStyle}>+</button>
          <Btn small kind="primary" onClick={() => { setMode(mode === "buy" ? null : "buy"); setBought(st === "need" ? String(missing) : ""); }}><ShoppingCart size={13} /> Gekauft</Btn>
          {st === "need" && (it.claimedBy === me.id
            ? <Btn small onClick={() => app.unclaimItem(it.id)}>Doch nicht ich</Btn>
            : <Btn small onClick={() => setMode(mode === "claim" ? null : "claim")}>{claimer ? "Ich übernehme" : "Ich besorge"}</Btn>)}
          {app.can("inventory") && (<IconBtn label={`${it.name} bearbeiten`} onClick={() => setModal({ type: "item", id: it.id })}><Pencil size={14} /></IconBtn>)}
          {app.can("inventory") && (<ConfirmDelete label={`${it.name} entfernen`} onConfirm={() => app.removeItem(it.id)} size={14} />)}
        </Row>}
      </Row>

      {mode === "buy" && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #ddd3c0" }}>
          <Row gap={10} style={{ alignItems: "flex-end" }}>
            <label style={{ fontSize: 13, flex: 1, minWidth: 90 }}>Menge ({unit})
              <input autoFocus type="number" inputMode="decimal" min={1} value={bought} aria-label="Gekaufte Menge" onChange={(e) => setBought(e.target.value)} onKeyDown={enterToSubmit(buy)} style={{ ...inputStyle, marginTop: 4 }} />
            </label>
            {toKasse && (
              <label style={{ fontSize: 13, flex: 1, minWidth: 110 }}>Preis zusammen (€)
                <input type="number" inputMode="decimal" min={0} step="0.01" value={price} placeholder="z. B. 3,50" aria-label="Preis" onChange={(e) => setPrice(e.target.value)} onKeyDown={enterToSubmit(buy)} style={{ ...inputStyle, marginTop: 4 }} />
              </label>
            )}
          </Row>
          {toKasse && <p className="wl-muted" style={{ margin: "8px 0 0" }}>Wird mit deinem Namen in die WG-Kasse eingetragen.</p>}
          <Row style={{ marginTop: 10 }}>
            <Btn kind="primary" disabled={!(Number(bought) > 0)} onClick={buy}><Check size={15} /> Eintragen</Btn>
            <Btn kind="link" onClick={() => setMode(null)}>Abbrechen</Btn>
          </Row>
        </div>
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

export function InventoryTab({ app }) {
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
          <Section id="need" title="Wird benötigt" icon={<ShoppingCart size={18} />} count={need.length}>
            <Col gap={10}>
              {need.map((it) => <InventoryItem key={it.id} app={app} it={it} />)}
              {need.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Es fehlt gerade nichts.</span>}
            </Col>
          </Section>
          <Section id="have" title="Ist da" icon={<Package size={18} />} count={have.length}>
            <Col gap={10}>
              {have.map((it) => <InventoryItem key={it.id} app={app} it={it} />)}
              {have.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Noch nichts eingetragen.</span>}
            </Col>
          </Section>
        </>
      )}

      {view === "devices" && (
        <Section id="devices" title="Gegenstände & Geräte" icon={<Package size={18} />} count={devices.length}>
          <Col gap={10}>
            {devices.map((it) => <InventoryItem key={it.id} app={app} it={it} />)}
            {devices.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Noch keine Geräte eingetragen.</span>}
          </Col>
        </Section>
      )}
    </>
  );
}

// Verlauf
export function HistoryTab({ app }) {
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
          <div style={{ color: "#FAF6EE", fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 8 }}>{g.label}</div>
          <div className="fb-card" style={{ padding: "6px 14px" }}>
            {g.items.map((h, i) => {
              const m = app.byId[h.by];
              return (
                <Row key={h.id} gap={10} style={{ flexWrap: "nowrap", padding: "9px 0", borderTop: i ? "1px dashed #ddd3c0" : "none", alignItems: "flex-start" }}>
                  <Avatar m={m || { name: h.byName, color: "#8a7f6e" }} size={26} />
                  <div style={{ flex: 1, fontSize: 14, color: "#2B2620", lineHeight: 1.4 }}>
                    <strong>{m?.name || h.byName}</strong> {h.text}
                    {h.via && <span style={{ color: "#8a7f6e", fontSize: 12 }}> (über den Watcher: {h.via})</span>}
                  </div>
                  <span style={{ fontSize: 11, color: "#a89b83", flexShrink: 0 }}>{new Date(h.ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</span>
                </Row>
              );
            })}
          </div>
        </div>
      ))}
      {list.length === 0 && <span style={{ color: "#FAF6EE", fontSize: 14 }}>Noch keine Einträge.</span>}
      {list.length > limit && <Btn kind="light" onClick={() => setLimit(limit + 60)}>Ältere anzeigen</Btn>}
      <p style={{ color: "#FAF6EE", fontSize: 12, marginTop: 16 }}>
        Der Verlauf zeigt die letzten {data.history.length} Änderungen. Einzelne Haken auf Checklisten werden nicht protokolliert.
      </p>
    </>
  );
}
