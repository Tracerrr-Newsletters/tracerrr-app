// ============================================================================
// crm/components.tsx — router, avatars, collapsible sections, inline-editable
// properties, slide-in create panel, activity composer, toast.
// ============================================================================
import { useState, type ReactNode } from "react";
import { initials } from "./api";
import { navigate } from "./lib";

export function Link({ to, children }: { to: string; children: ReactNode }) {
  return <a href={to} onClick={e => { e.preventDefault(); e.stopPropagation(); navigate(to); }}>{children}</a>;
}

// ---------- avatar ----------
const PALETTE = ["#00a4bd", "#ff8f59", "#6a78d1", "#00bda5", "#f2547d", "#516f90", "#7fd1de", "#f5c26b"];
export function Avatar({ name, size = 32, company = false }: { name: string | null | undefined; size?: number; company?: boolean }) {
  const n = name ?? "?";
  let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span className={`av${company ? " av-co" : ""}`}
      style={{ width: size, height: size, fontSize: size * 0.38, background: PALETTE[h % PALETTE.length] }}>
      {initials(n)}
    </span>
  );
}

export function Pill({ children, color = "#516f90", bg = "#eaf0f6" }: { children: ReactNode; color?: string; bg?: string }) {
  return <span className="pill" style={{ color, background: bg }}>{children}</span>;
}

// ---------- collapsible section ----------
export function Section({ title, right, children, defaultOpen = true }:
  { title: ReactNode; right?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="sec">
      <div className="sec-head" onClick={() => setOpen(o => !o)}>
        <span><span className="caret">{open ? "▼" : "▶"}</span>{title}</span>
        <span onClick={e => e.stopPropagation()}>{right}</span>
      </div>
      {open && <div className="sec-body">{children}</div>}
    </div>
  );
}

// ---------- inline-editable property ----------
export type PropType = "text" | "number" | "date" | "textarea" | "select" | "url" | "email";
export function Prop({ label, value, type = "text", options, onSave, render }: {
  label: string;
  value: string | number | null | undefined;
  type?: PropType;
  options?: { value: string; label: string }[];
  onSave?: (v: string | null) => Promise<void> | void;
  render?: (v: string | number) => ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string>(value == null ? "" : String(value));

  const commit = async () => {
    setEditing(false);
    const next = draft.trim() === "" ? null : draft.trim();
    if ((next ?? "") !== (value == null ? "" : String(value))) await onSave?.(next);
  };
  const empty = value == null || value === "";
  const shown = empty ? "—"
    : render ? render(value as string | number)
    : type === "select" ? (options?.find(o => o.value === value)?.label ?? String(value))
    : type === "url" ? <a href={String(value).startsWith("http") ? String(value) : `https://${value}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{String(value).replace(/^https?:\/\/(www\.)?/, "")}</a>
    : type === "email" ? <a href={`mailto:${value}`} onClick={e => e.stopPropagation()}>{String(value)}</a>
    : type === "date" ? new Date(String(value)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : String(value);

  return (
    <div className="prop">
      <label>{label}</label>
      {editing && onSave ? (
        type === "select" ? (
          <select autoFocus value={draft} onChange={e => setDraft(e.target.value)} onBlur={commit}>
            <option value="">—</option>
            {options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : type === "textarea" ? (
          <textarea autoFocus rows={4} value={draft} onChange={e => setDraft(e.target.value)} onBlur={commit} />
        ) : (
          <input autoFocus type={type === "number" ? "number" : type === "date" ? "date" : "text"}
            value={type === "date" ? draft.slice(0, 10) : draft}
            onChange={e => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={e => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }} />
        )
      ) : (
        <div className={`val${empty ? " empty" : ""}`} onClick={() => { if (!onSave) return; setDraft(value == null ? "" : String(value)); setEditing(true); }}>{shown}</div>
      )}
    </div>
  );
}

// ---------- slide-in create panel ----------
export interface FieldDef {
  key: string; label: string; type?: PropType; required?: boolean;
  options?: { value: string; label: string }[]; placeholder?: string;
}
export function CreatePanel({ title, fields, initial = {}, onClose, onSubmit }: {
  title: string; fields: FieldDef[]; initial?: Record<string, string>;
  onClose: () => void; onSubmit: (v: Record<string, string | null>, another: boolean) => Promise<void>;
}) {
  const [vals, setVals] = useState<Record<string, string>>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const missing = fields.some(f => f.required && !vals[f.key]?.trim());

  const submit = async (another: boolean) => {
    setBusy(true); setErr(null);
    try {
      const out: Record<string, string | null> = {};
      for (const f of fields) out[f.key] = vals[f.key]?.trim() ? vals[f.key].trim() : null;
      await onSubmit(out, another);
      if (another) setVals(initial); else onClose();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel" onClick={e => e.stopPropagation()}>
        <div className="panel-head"><span>{title}</span><button onClick={onClose}>×</button></div>
        <div className="panel-body">
          {err && <div className="err">{err}</div>}
          {fields.map(f => (
            <div className="field" key={f.key}>
              <label>{f.label}{f.required && <span style={{ color: "#d94c53" }}> *</span>}</label>
              {f.type === "select" ? (
                <select value={vals[f.key] ?? ""} onChange={e => setVals(v => ({ ...v, [f.key]: e.target.value }))}>
                  <option value="">—</option>
                  {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : f.type === "textarea" ? (
                <textarea rows={4} value={vals[f.key] ?? ""} placeholder={f.placeholder}
                  onChange={e => setVals(v => ({ ...v, [f.key]: e.target.value }))} />
              ) : (
                <input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                  value={vals[f.key] ?? ""} placeholder={f.placeholder}
                  onChange={e => setVals(v => ({ ...v, [f.key]: e.target.value }))} />
              )}
            </div>
          ))}
        </div>
        <div className="panel-foot">
          <button className="btn btn-primary" disabled={busy || missing} onClick={() => submit(false)}>Create</button>
          <button className="btn" disabled={busy || missing} onClick={() => submit(true)}>Create and add another</button>
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

