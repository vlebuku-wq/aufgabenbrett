import React, { useState, useEffect } from "react";
import { Trash2, X, Check, ChevronDown, ChevronRight } from "lucide-react";
import { SCALES } from "./points.js";
import { initials } from "./logic.js";

// Kleine UI-Bausteine
export function Avatar({ m, size = 24 }) {
  if (m?.photo) return <img src={m.photo} alt={m.name} title={m.name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0, display: "block" }} />;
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

export const BTN_KINDS = {
  primary: { background: "#3B4A3A", color: "#FAF6EE", border: "1.5px solid #3B4A3A" },
  ghost: { background: "#FAF6EE", color: "#2B2620", border: "1.5px solid #ddd3c0" },
  danger: { background: "#B14B33", color: "#FAF6EE", border: "1.5px solid #B14B33" },
  light: { background: "rgba(250,246,238,0.92)", color: "#2B2620", border: "1.5px solid transparent" },
  link: { background: "none", color: "#8a7f6e", border: "1.5px solid transparent" },
};

export function Btn({ kind = "ghost", small, children, style, ...rest }) {
  return (
    <button
      type="button"
      {...rest}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
        borderRadius: 999, fontWeight: 700, cursor: rest.disabled ? "not-allowed" : "pointer",
        fontSize: small ? 13 : 14, padding: small ? "7px 12px" : "10px 16px", minHeight: small ? 36 : 42,
        opacity: rest.disabled ? 0.5 : 1, ...BTN_KINDS[kind], ...style,
      }}
    >
      {children}
    </button>
  );
}

export function IconBtn({ label, onClick, children, color = "#75695a" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{ background: "none", border: "none", cursor: "pointer", color, padding: 8, margin: -5, display: "flex" }}
    >
      {children}
    </button>
  );
}

export function Field({ label, hint, children }) {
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

export function Col({ children, gap = 14, style }) {
  return <div style={{ display: "flex", flexDirection: "column", gap, ...style }}>{children}</div>;
}

export function Row({ children, gap = 8, style }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap, flexWrap: "wrap", ...style }}>
      {children}
    </div>
  );
}

// Zweistufiges Löschen ohne confirm() (im Artefakt nicht erlaubt)
export function ConfirmDelete({ label, onConfirm, size = 15 }) {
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

export function enterToSubmit(fn) {
  return (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      fn();
    }
  };
}

export function MemberToggles({ members, value, onChange }) {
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

export function CheckButton({ checked, onClick, label, disabled, as = "button" }) {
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
      disabled={disabled}
      onClick={onClick}
      className="wl-check"
      style={style}
    >
      {icon}
    </button>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = ""; };
  }, []);
  return (
    <div className="wl-overlay" onClick={onClose}>
      <div className="wl-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} style={{ maxWidth: wide ? 520 : 420 }}>
        <div className="wl-sheet-head">
          <h2 className="fb-display" style={{ margin: 0, fontSize: 20, color: "#2B2620" }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Schließen" style={{ background: "none", border: "none", cursor: "pointer", color: "#8a7f6e", padding: 8, margin: -8 }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ToggleButton({ active, onClick, children }) {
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

export const inputStyle = {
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

export const labelStyle = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: 0.3,
  color: "#8a7f6e",
  marginBottom: 6,
};

export const orderBtnStyle = {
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

export const badgeStyle = {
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

export const calendarNavBtnStyle = {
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

// Admin
export function Switch({ on, onChange, label }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      style={{ width: 44, height: 26, borderRadius: 999, border: "none", padding: 3, cursor: "pointer", background: on ? "#4A6B4F" : "#c2b8a3", display: "flex", justifyContent: on ? "flex-end" : "flex-start", flexShrink: 0 }}
    >
      <span style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", display: "block" }} />
    </button>
  );
}

export function ArmButton({ children, armedLabel, onConfirm, kind = "ghost" }) {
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

// Einklappbarer Abschnitt. Merkt sich pro Gerät, ob er offen ist.
export function Section({ id, title, icon, count, children, defaultOpen = true }) {
  const key = `wgl-auf-${id}`;
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem(key); return v === null ? defaultOpen : v === "1"; } catch (e) { return defaultOpen; } });
  function toggle() { setOpen(!open); try { localStorage.setItem(key, open ? "0" : "1"); } catch (e) {} }
  return (
    <section style={{ marginBottom: 22 }}>
      <button type="button" className="wl-section fb-display" aria-expanded={open} onClick={toggle}>
        {open ? <ChevronDown size={20} /> : <ChevronRight size={20} />}{icon}<span>{title}</span>
        {count !== undefined && <span className="wl-count">{count}</span>}
      </button>
      {open && children}
    </section>
  );
}

// Auswahl für Aufwand oder Dringlichkeit im gewählten Punktesystem
export function ValuePicker({ scale, value, onChange, label }) {
  const s = SCALES[scale];
  return (
    <div>
      <div role="radiogroup" aria-label={label} className="wl-values" style={{ gridTemplateColumns: `repeat(${scale === "ten" ? 5 : 6}, 1fr)` }}>
        {s.values.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => onChange(value === v ? null : v)}>{v}</button>
        ))}
      </div>
      <p style={{ margin: "6px 0 0", fontSize: 12, color: "#8a7f6e" }}>{s.hint}</p>
    </div>
  );
}
