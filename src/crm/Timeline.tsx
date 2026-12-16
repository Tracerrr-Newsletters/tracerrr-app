// ============================================================================
// crm/Timeline.tsx — record activity: action buttons, floating composer for
// notes / emails / calls / meetings / LinkedIn / tasks, and grouped timeline.
// ============================================================================
import { useEffect, useMemo, useState } from "react";
import { ACTION_BUTTONS, KIND_META, type ComposerKind } from "./timelineMeta";
import {
  type Activity, type ActivityKind, type Contact, type Task, type TaskKind,
  createTask, deleteActivity, fmtDate, fmtDateTime, listActivities, listTasks, logActivity, setTaskDone,
} from "./api";

export function ActionBar({ onAction }: { onAction: (k: ComposerKind) => void }) {
  return (
    <div className="rec-actions">
      {ACTION_BUTTONS.map(a => (
        <button key={a.kind} className="rec-action" onClick={() => onAction(a.kind)}>
          <span className="ic">{a.icon}</span>{a.label}
        </button>
      ))}
    </div>
  );
}

// ---------- composer ----------
export function Composer({ kind, scope, contacts, defaultContactId, onClose, onSaved }: {
  kind: ComposerKind;
  scope: { company_id?: string | null; contact_id?: string | null; opportunity_id?: string | null };
  contacts: Contact[];
  defaultContactId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [contactId, setContactId] = useState<string>(defaultContactId ?? scope.contact_id ?? "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [when, setWhen] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  const [due, setDue] = useState(() => new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10));
  const [taskKind, setTaskKind] = useState<TaskKind>("todo");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const contact = contacts.find(c => c.id === contactId);
  const title = kind === "task" ? "Create task" : kind === "note" ? "Create note" : `Log ${KIND_META[kind].label.toLowerCase()}`;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const base = { ...scope, contact_id: contactId || scope.contact_id || null };
      if (kind === "task") {
        await createTask({ ...base, title: subject || "Follow up", kind: taskKind, due_date: due || null });
      } else {
        await logActivity({ ...base, kind, subject: subject || null, body: body || null, occurred_at: new Date(when).toISOString() });
      }
      onSaved(); onClose();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  const gmailUrl = contact?.email
    ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(contact.email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : null;

  return (
    <div className="composer">
      <div className="composer-head"><span>{title}</span><button onClick={onClose}>×</button></div>
      <div className="composer-body">
        {err && <div className="err">{err}</div>}
        {contacts.length > 0 && (
          <div className="composer-row">
            <span>{kind === "email_out" ? "To" : "Contact"}</span>
            <select value={contactId} onChange={e => setContactId(e.target.value)}>
              <option value="">— none —</option>
              {contacts.map(c => <option key={c.id} value={c.id}>{c.full_name}{c.email ? ` <${c.email}>` : ""}</option>)}
            </select>
          </div>
        )}
        <div className="composer-row">
          <span>{kind === "task" ? "Title" : kind === "email_out" ? "Subject" : "Summary"}</span>
          <input value={subject} onChange={e => setSubject(e.target.value)}
            placeholder={kind === "task" ? "e.g. Chase Callaway on proposal" : ""} autoFocus />
        </div>
        {kind === "task" ? (
          <>
            <div className="composer-row"><span>Type</span>
              <select value={taskKind} onChange={e => setTaskKind(e.target.value as TaskKind)}>
                <option value="todo">To-do</option><option value="email">Email</option>
                <option value="call">Call</option><option value="linkedin">LinkedIn</option>
              </select>
            </div>
            <div className="composer-row"><span>Due</span><input type="date" value={due} onChange={e => setDue(e.target.value)} /></div>
          </>
        ) : (
          <>
            {kind !== "note" && (
              <div className="composer-row"><span>When</span><input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></div>
            )}
            <textarea value={body} onChange={e => setBody(e.target.value)}
              placeholder={kind === "note" ? "Start typing to leave a note…" : kind === "email_out" ? "Write or paste the email…" : "Describe what happened…"} />
          </>
        )}
      </div>
      <div className="composer-foot">
        <div>
          {kind === "email_out" && gmailUrl && (
            <a href={gmailUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>Open in Gmail ↗</a>
          )}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={save}>
            {kind === "task" ? "Create" : kind === "note" ? "Save note" : "Log activity"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- timeline ----------
const FILTERS: { id: string; label: string; kinds: ActivityKind[] | null }[] = [
  { id: "all", label: "Activity", kinds: null },
  { id: "notes", label: "Notes", kinds: ["note"] },
  { id: "emails", label: "Emails", kinds: ["email_out", "email_in"] },
  { id: "calls", label: "Calls", kinds: ["call"] },
  { id: "meetings", label: "Meetings", kinds: ["meeting"] },
  { id: "linkedin", label: "LinkedIn", kinds: ["linkedin"] },
];

export function Timeline({ filter, refreshKey }: {
  filter: { companyId?: string; contactId?: string; dealId?: string }; refreshKey: number;
}) {
  const [items, setItems] = useState<Activity[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [f, setF] = useState("all");
  const [tick, setTick] = useState(0);
  const key = JSON.stringify(filter);

  useEffect(() => {
    listActivities(filter).then(setItems).catch(() => setItems([]));
    listTasks({ ...filter, open: true }).then(setTasks).catch(() => setTasks([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, refreshKey, tick]);

  const kinds = FILTERS.find(x => x.id === f)?.kinds;
  const shown = items.filter(a => !kinds || kinds.includes(a.kind));
  const groups = useMemo(() => {
    const m = new Map<string, Activity[]>();
    for (const a of shown) {
      const k = new Date(a.occurred_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return [...m.entries()];
  }, [shown]);

  return (
    <div>
      {tasks.length > 0 && (
        <div className="card">
          <div className="card-head">Upcoming tasks</div>
          <div className="card-body" style={{ padding: "8px 18px" }}>
            {tasks.map(t => (
              <div key={t.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: "1px solid #dfe3eb" }}>
                <input type="checkbox" onChange={async () => { await setTaskDone(t, true); setTick(x => x + 1); }} />
                <span style={{ flex: 1 }}>{t.title}</span>
                <span className="muted" style={{ fontSize: 12 }}>{t.kind !== "todo" ? `${t.kind} · ` : ""}Due {fmtDate(t.due_date)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="tl-filter">
        {FILTERS.map(x => (
          <button key={x.id} className={f === x.id ? "active" : ""} onClick={() => setF(x.id)}>{x.label}</button>
        ))}
      </div>
      {groups.length === 0 && <div className="empty-state">No activity yet. Log a note, email or call to start the timeline.</div>}
      {groups.map(([month, list]) => (
        <div key={month}>
          <div className="tl-month">{month}</div>
          {list.map(a => {
            const m = KIND_META[a.kind];
            return (
              <div key={a.id} className="tl-item">
                <div className="tl-top">
                  <div className="tl-kind">
                    <span style={{ width: 26, height: 26, borderRadius: "50%", background: m.color, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12 }}>{m.icon}</span>
                    <span>{m.label}{a.contact?.full_name ? <span className="muted"> · {a.contact.full_name}</span> : null}</span>
                  </div>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <span className="tl-when">{fmtDateTime(a.occurred_at)}</span>
                    {a.kind !== "stage_change" && (
                      <button className="btn-link" style={{ fontSize: 12, color: "#7c98b6" }}
                        onClick={async () => { if (confirm("Delete this activity?")) { await deleteActivity(a.id); setTick(x => x + 1); } }}>Delete</button>
                    )}
                  </div>
                </div>
                {a.subject && <div style={{ fontWeight: 500, marginTop: 8 }}>{a.subject}</div>}
                {a.body && <div className="tl-body">{a.body}</div>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
