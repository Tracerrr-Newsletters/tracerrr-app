// ============================================================================
// crm/Sequences.tsx — sequences list, sequence editor (Steps / Enrolled /
// Settings), enroll panel, and the global Sending card.
// ============================================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import { fmtDate, fmtDateTime, listContacts, type Contact } from "./api";
import { Avatar, Link, Pill } from "./components";
import { navigate, useToast } from "./lib";
import {
  STEP_META, TOKENS, createSequence, enrollContacts, getSendSettings, getSequence, listEnrollments,
  listSequences, listStepRuns, listSteps, preview, removeEnrollments, runNow, runTest, saveSteps,
  setEnrollmentStatus, updateSendSettings, updateSequence,
  type Enrollment, type EnrollStatus, type SendSettings, type Sequence, type Step, type StepKind, type StepRun,
} from "./seqApi";

const SEQ_STATUS: Record<string, [string, string, string]> = {
  draft: ["Draft", "#516f90", "#eaf0f6"], active: ["Active", "#00754a", "#e5f8f0"],
  paused: ["Paused", "#8a6d1f", "#fef6e4"], archived: ["Archived", "#7c98b6", "#eaf0f6"],
};
const ENR_STATUS: Record<EnrollStatus, [string, string, string]> = {
  active: ["Active", "#00754a", "#e5f8f0"], paused: ["Paused", "#8a6d1f", "#fef6e4"],
  replied: ["Replied", "#0a66c2", "#e5f0fb"], finished: ["Finished", "#516f90", "#eaf0f6"],
  failed: ["Failed", "#d94c53", "#fde8e9"], stopped: ["Stopped", "#7c98b6", "#eaf0f6"],
};
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ======================= Sequences index =======================
export function SequencesIndex() {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listSequences>>>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { listSequences().then(setRows).catch(e => setErr(e.message)).finally(() => setLoading(false)); }, []);

  const create = async () => {
    const name = prompt("Sequence name", "Golf brands – creator spend");
    if (!name) return;
    const s = await createSequence(name);
    navigate(`/crm/sequences/${s.id}`);
  };

  return (
    <div className="crm-page">
      <div className="crm-page-head">
        <h1 className="crm-h1">Sequences <small>{rows.length} sequence{rows.length === 1 ? "" : "s"}</small></h1>
        <button className="btn btn-primary" onClick={create}>Create sequence</button>
      </div>
      <SendingCard compact />
      {err && <div className="err">{err}</div>}
      <div className="crm-table-wrap" style={{ borderTop: "1px solid #cbd6e2", borderRadius: 3 }}>
        <table className="crm-table">
          <thead><tr><th>Name</th><th>Status</th><th>Steps</th><th>Enrolled</th><th>Active</th><th>Replied</th><th>Finished</th><th>Paused / failed</th><th>Created</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={9} className="muted" style={{ textAlign: "center", padding: 40 }}>Loading…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: "center", padding: 40 }}>No sequences yet. Create one to start.</td></tr>}
            {rows.map(r => {
              const [l, c, b] = SEQ_STATUS[r.status];
              const replyRate = r.counts.total ? Math.round(100 * (r.counts.replied ?? 0) / r.counts.total) : 0;
              return (
                <tr key={r.id} style={{ cursor: "pointer" }} onClick={() => navigate(`/crm/sequences/${r.id}`)}>
                  <td><Link to={`/crm/sequences/${r.id}`}>{r.name}</Link></td>
                  <td><Pill color={c} bg={b}>{l}</Pill></td>
                  <td>{r.step_count}</td>
                  <td>{r.counts.total}</td>
                  <td>{r.counts.active ?? 0}</td>
                  <td>{r.counts.replied ?? 0} <span className="muted">({replyRate}%)</span></td>
                  <td>{r.counts.finished ?? 0}</td>
                  <td>{(r.counts.paused ?? 0) + (r.counts.failed ?? 0)}</td>
                  <td>{fmtDate(r.created_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ======================= Sending card (master switch + limits) =======================
export function SendingCard({ compact = false }: { compact?: boolean }) {
  const [s, setS] = useState<SendSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => { getSendSettings().then(setS).catch(e => setMsg(e.message)); }, []);
  useEffect(load, [load]);
  if (!s) return null;

  const toggle = async () => {
    const next = !s.sending_enabled;
    if (next && !confirm("Turn sending ON? Active sequences will start sending LinkedIn and Instagram steps from your connected accounts, within each sequence's sending hours and the daily limits.")) return;
    setBusy(true);
    await updateSendSettings({ sending_enabled: next, paused_reason: next ? null : "Switched off manually" });
    load(); setBusy(false);
  };
  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      const out = await runNow();
      setMsg(out.skipped ? out.skipped : `Ran ${out.results?.length ?? 0} step(s): ${(out.results ?? []).map(r => r.outcome).join(", ") || "nothing due"}`);
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const setLimit = async (k: string, v: string) => {
    const limits = { ...s.limits, [k]: Math.max(0, Number(v) || 0) };
    await updateSendSettings({ limits }); load();
  };

  return (
    <div className="card" style={{ borderColor: s.sending_enabled ? "#00bda5" : "#f5c26b" }}>
      <div className="card-body" style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <b>Sending is {s.sending_enabled ? "ON" : "OFF"}</b>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            {s.sending_enabled
              ? "Active sequences send within their hours and the daily limits."
              : s.paused_reason ?? "Nothing is sent until you switch this on. Test runs on contacts tagged 'test' still work."}
          </div>
          {msg && <div style={{ fontSize: 13, marginTop: 6 }}>{msg}</div>}
        </div>
        <button className={`btn ${s.sending_enabled ? "btn-danger" : "btn-primary"}`} disabled={busy} onClick={toggle}>
          {s.sending_enabled ? "Turn sending off" : "Turn sending on"}
        </button>
        <button className="btn" disabled={busy || !s.sending_enabled} onClick={run}>▶ Run due steps now</button>
      </div>
      {!compact && (
        <div className="card-body" style={{ borderTop: "1px solid #dfe3eb", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14 }}>
          {[["linkedin_invite", "LinkedIn invites / day"], ["linkedin_message", "LinkedIn messages / day"], ["linkedin_visit", "LinkedIn profile views / day"], ["instagram_dm", "Instagram DMs / day"],
            ["actions_per_run", "Actions per run"], ["min_gap_seconds", "Min gap (seconds)"], ["max_gap_seconds", "Max gap (seconds)"]].map(([k, label]) => (
            <div className="field" key={k} style={{ marginBottom: 0 }}>
              <label style={{ fontSize: 12 }}>{label}</label>
              <input type="number" defaultValue={s.limits[k]} onBlur={e => setLimit(k, e.target.value)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ======================= Sequence editor =======================
export function SequenceEditor({ id }: { id: string }) {
  const [seq, setSeq] = useState<Sequence | null>(null);
  const [tab, setTab] = useState<"steps" | "enrolled" | "settings">("steps");
  const [err, setErr] = useState<string | null>(null);
  const [toast, show] = useToast();
  const reload = useCallback(() => { getSequence(id).then(setSeq).catch(e => setErr(e.message)); }, [id]);
  useEffect(reload, [reload]);

  if (err) return <div className="crm-page"><div className="err">{err}</div></div>;
  if (!seq) return <div className="empty-state">Loading…</div>;
  const [l, c, b] = SEQ_STATUS[seq.status];

  const setStatus = async (status: Sequence["status"]) => {
    if (status === "active" && !confirm("Activate this sequence? Enrolled contacts will move through the steps whenever sending is ON.")) return;
    await updateSequence(id, { status }); reload(); show(`Sequence ${status}`);
  };
  const rename = async () => {
    const name = prompt("Sequence name", seq.name);
    if (name && name !== seq.name) { await updateSequence(id, { name }); reload(); }
  };

  return (
    <div className="crm-page">
      <Link to="/crm/sequences">‹ Sequences</Link>
      <div className="crm-page-head" style={{ marginTop: 10 }}>
        <h1 className="crm-h1" style={{ cursor: "pointer" }} onClick={rename} title="Click to rename">{seq.name} <Pill color={c} bg={b}>{l}</Pill></h1>
        <div style={{ display: "flex", gap: 8 }}>
          {seq.status !== "active" && <button className="btn btn-primary" onClick={() => setStatus("active")}>Activate</button>}
          {seq.status === "active" && <button className="btn" onClick={() => setStatus("paused")}>Pause</button>}
          <button className="btn" onClick={() => { if (confirm("Archive this sequence? Enrolled contacts stop.")) setStatus("archived").then(() => navigate("/crm/sequences")); }}>Archive</button>
        </div>
      </div>
      <div className="rtabs">
        {(["steps", "enrolled", "settings"] as const).map(t => (
          <button key={t} className={`rtab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>
            {t === "steps" ? "Steps" : t === "enrolled" ? "Enrolled contacts" : "Settings"}
          </button>
        ))}
      </div>
      {tab === "steps" && <StepsEditor sequenceId={id} onSaved={() => show("Steps saved")} />}
      {tab === "enrolled" && <EnrolledTab sequenceId={id} sequenceActive={seq.status === "active"} />}
      {tab === "settings" && <SettingsTab seq={seq} onSaved={() => { reload(); show("Settings saved"); }} />}
      {toast}
    </div>
  );
}

// ---------- Steps ----------
function StepsEditor({ sequenceId, onSaved }: { sequenceId: string; onSaved: () => void }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { listSteps(sequenceId).then(setSteps).catch(e => setErr(e.message)); }, [sequenceId]);

  const update = (i: number, patch: Partial<Step>) => { setSteps(s => s.map((x, j) => j === i ? { ...x, ...patch } : x)); setDirty(true); };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d; if (j < 0 || j >= steps.length) return;
    const n = [...steps]; [n[i], n[j]] = [n[j], n[i]]; setSteps(n); setDirty(true);
  };
  const add = (kind: StepKind) => {
    setSteps(s => [...s, { position: s.length + 1, kind, delay_days: s.length ? 3 : 0, subject: null, body: kind === "linkedin_invite" ? "Hi {{first_name}}, " : null }]);
    setDirty(true); setAdding(false);
  };
  const save = async () => {
    setBusy(true); setErr(null);
    try { await saveSteps(sequenceId, steps); setDirty(false); onSaved(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const sample = { full_name: "Jacquelyn Duncan", role: "Communications & Influencer Marketing Manager", company: { name: "Titleist" } };
  const dayOf = steps.map((_, i) => steps.slice(0, i + 1).reduce((a, x) => a + (Number(x.delay_days) || 0), 0));

  return (
    <div style={{ maxWidth: 820 }}>
      {err && <div className="err">{err}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <span className="muted" style={{ fontSize: 13 }}>Personalize with {TOKENS.map(t => <code key={t} style={{ marginRight: 6 }}>{`{{${t}}}`}</code>)}</span>
        <button className="btn btn-primary" disabled={!dirty || busy} onClick={save}>{busy ? "Saving…" : dirty ? "Save steps" : "Saved"}</button>
      </div>
      {steps.length === 0 && <div className="empty-state" style={{ padding: 30 }}>No steps yet. Add the first one below.</div>}
      {steps.map((s, i) => {
        const m = STEP_META[s.kind];
        const day = dayOf[i];
        const len = (s.body ?? "").length;
        return (
          <div key={i}>
            {i > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "4px 0 4px 22px", fontSize: 13 }} className="muted">
                <span style={{ borderLeft: "2px dashed #cbd6e2", height: 26 }} />
                Wait <input type="number" min={0} step={0.5} value={s.delay_days} onChange={e => update(i, { delay_days: Number(e.target.value) })}
                  style={{ width: 60, padding: "3px 6px", border: "1px solid #cbd6e2", borderRadius: 3 }} /> day(s), then
              </div>
            )}
            <div className="card" style={{ marginBottom: 6 }}>
              <div className="card-head">
                <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 26, height: 26, borderRadius: "50%", background: m.color, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12 }}>{m.icon}</span>
                  Step {i + 1} · Day {day}
                  <select value={s.kind} onChange={e => update(i, { kind: e.target.value as StepKind })}
                    style={{ border: "1px solid #cbd6e2", borderRadius: 3, padding: "4px 6px" }}>
                    {(Object.keys(STEP_META) as StepKind[]).map(k => <option key={k} value={k}>{STEP_META[k].label}</option>)}
                  </select>
                </span>
                <span style={{ display: "flex", gap: 6 }}>
                  <button className="btn btn-sm" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
                  <button className="btn btn-sm" onClick={() => move(i, 1)} disabled={i === steps.length - 1}>↓</button>
                  <button className="btn btn-sm btn-danger" onClick={() => { setSteps(x => x.filter((_, j) => j !== i)); setDirty(true); }}>Delete</button>
                </span>
              </div>
              <div className="card-body">
                <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>{m.hint}</div>
                {s.kind === "email" && (
                  <div className="field"><label>Subject</label>
                    <input value={s.subject ?? ""} onChange={e => update(i, { subject: e.target.value })} placeholder="Creator newsletters for {{company}}" /></div>
                )}
                {s.kind !== "linkedin_visit" && (
                  <div className="field" style={{ marginBottom: 6 }}>
                    <label>{s.kind === "task" ? "Task title" : s.kind === "linkedin_invite" ? "Invitation note (optional)" : "Message"}</label>
                    <textarea rows={s.kind === "task" ? 2 : 6} value={s.body ?? ""} onChange={e => update(i, { body: e.target.value })} />
                    {s.kind === "linkedin_invite" && <div style={{ fontSize: 12, color: len > 300 ? "#d94c53" : "#7c98b6", marginTop: 4 }}>{len}/300 characters{len > 300 ? " — will be cut to 300" : ""}</div>}
                  </div>
                )}
                {s.body && s.kind !== "task" && (
                  <div style={{ background: "#f5f8fa", border: "1px solid #dfe3eb", borderRadius: 3, padding: 10, fontSize: 13, whiteSpace: "pre-wrap" }}>
                    <span className="muted" style={{ fontSize: 11, textTransform: "uppercase" }}>Preview · {sample.full_name}</span><br />
                    {preview(s.body, sample)}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <div style={{ marginTop: 14, position: "relative" }}>
        <button className="btn" onClick={() => setAdding(a => !a)}>＋ Add step</button>
        {adding && (
          <div className="card" style={{ position: "absolute", top: 44, left: 0, width: 300, zIndex: 20 }}>
            {(Object.keys(STEP_META) as StepKind[]).map(k => (
              <div key={k} onClick={() => add(k)} style={{ padding: "10px 14px", cursor: "pointer", borderBottom: "1px solid #dfe3eb", display: "flex", gap: 10 }}>
                <span>{STEP_META[k].icon}</span>{STEP_META[k].label}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Enrolled ----------
function EnrolledTab({ sequenceId, sequenceActive }: { sequenceId: string; sequenceActive: boolean }) {
  const [rows, setRows] = useState<Enrollment[]>([]);
  const [runs, setRuns] = useState<StepRun[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [enrolling, setEnrolling] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [tick, setTick] = useState(0);
  const reload = () => setTick(t => t + 1);
  useEffect(() => {
    let live = true;
    (async () => {
      const e = await listEnrollments({ sequenceId });
      const r = await listStepRuns(e.map(x => x.id));
      const st = await listSteps(sequenceId);
      if (live) { setRows(e); setRuns(r); setSteps(st); }
    })().catch(e => { if (live) setMsg(e.message); });
    return () => { live = false; };
  }, [sequenceId, tick]);

  const bulk = async (status: EnrollStatus | "remove") => {
    const ids = [...sel];
    if (status === "remove") { if (!confirm(`Remove ${ids.length} contact(s) from this sequence?`)) return; await removeEnrollments(ids); }
    else await setEnrollmentStatus(ids, status);
    setSel(new Set()); reload();
  };
  const test = async (e: Enrollment) => {
    const step = steps.find(s => s.position === e.current_position);
    if (!confirm(`Run step ${e.current_position}${step ? ` (${STEP_META[step.kind].label})` : ""} for ${e.contact?.full_name} now? This sends for real.`)) return;
    setBusy(e.id); setMsg(null);
    try {
      const out = await runTest(e.id);
      const r = out.results?.[0];
      setMsg(`${e.contact?.full_name}: ${r?.outcome ?? "done"}${r?.detail ? ` — ${r.detail}` : ""}`);
    } catch (er) { setMsg((er as Error).message); }
    setBusy(null); reload();
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12 }}>
        <button className="btn btn-primary" onClick={() => setEnrolling(true)}>Enroll contacts</button>
        {sel.size > 0 && (
          <>
            <b style={{ fontSize: 13 }}>{sel.size} selected</b>
            <button className="btn btn-sm" onClick={() => bulk("paused")}>Pause</button>
            <button className="btn btn-sm" onClick={() => bulk("active")}>Resume</button>
            <button className="btn btn-sm" onClick={() => bulk("stopped")}>Stop</button>
            <button className="btn btn-sm btn-danger" onClick={() => bulk("remove")}>Remove</button>
          </>
        )}
        {!sequenceActive && <span className="muted" style={{ fontSize: 13 }}>Sequence isn't active, so nothing runs on schedule yet.</span>}
      </div>
      {msg && <div className="card"><div className="card-body" style={{ fontSize: 13 }}>{msg}</div></div>}
      <div className="crm-table-wrap" style={{ borderTop: "1px solid #cbd6e2" }}>
        <table className="crm-table">
          <thead><tr>
            <th className="chk"><input type="checkbox" checked={rows.length > 0 && sel.size === rows.length} onChange={() => setSel(sel.size === rows.length ? new Set() : new Set(rows.map(r => r.id)))} /></th>
            <th>Contact</th><th>Status</th><th>Next step</th><th>Next run</th><th>Last activity</th><th>Issue</th><th></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted" style={{ textAlign: "center", padding: 40 }}>No one enrolled yet.</td></tr>}
            {rows.map(r => {
              const [l, c, b] = ENR_STATUS[r.status];
              const step = steps.find(s => s.position === r.current_position);
              const last = runs.find(x => x.enrollment_id === r.id);
              const isTest = (r.contact?.tags ?? []).includes("test");
              return (
                <tr key={r.id}>
                  <td className="chk"><input type="checkbox" checked={sel.has(r.id)} onChange={() => { const n = new Set(sel); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); setSel(n); }} /></td>
                  <td><span className="name-cell"><Avatar name={r.contact?.full_name} size={26} /><Link to={`/crm/contacts/${r.contact_id}`}>{r.contact?.full_name}</Link>{isTest && <Pill>test</Pill>}</span></td>
                  <td><Pill color={c} bg={b}>{l}</Pill></td>
                  <td>{r.status === "active" || r.status === "paused" ? (step ? `${r.current_position}. ${STEP_META[step.kind].label}` : "—") : "—"}</td>
                  <td>{r.status === "active" ? fmtDateTime(r.next_run_at) : "—"}</td>
                  <td>{last ? `${last.detail ?? last.status} · ${fmtDateTime(last.ran_at)}` : "—"}</td>
                  <td style={{ color: r.last_error ? "#d94c53" : undefined, maxWidth: 260 }} title={r.last_error ?? ""}>{r.last_error ?? "—"}</td>
                  <td>{isTest && r.status === "active" && <button className="btn btn-sm" disabled={busy !== null} onClick={() => test(r)}>{busy === r.id ? "Running…" : "▶ Test step now"}</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {enrolling && <EnrollPanel sequenceId={sequenceId} already={new Set(rows.map(r => r.contact_id))} onClose={() => setEnrolling(false)} onDone={n => { setEnrolling(false); setMsg(`${n} contact(s) enrolled`); reload(); }} />}
    </div>
  );
}

function EnrollPanel({ sequenceId, already, onClose, onDone }: { sequenceId: string; already: Set<string>; onClose: () => void; onDone: (n: number) => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [q, setQ] = useState("");
  const [onlyDirect, setOnlyDirect] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => { listContacts().then(setContacts); }, []);
  const list = useMemo(() => contacts.filter(c => !already.has(c.id)
    && (!onlyDirect || c.fit === "Direct")
    && (!q || `${c.full_name} ${c.email} ${c.company?.name}`.toLowerCase().includes(q.toLowerCase()))), [contacts, already, onlyDirect, q]);

  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel" style={{ width: 620 }} onClick={e => e.stopPropagation()}>
        <div className="panel-head"><span>Enroll contacts</span><button onClick={onClose}>×</button></div>
        <div className="panel-body">
          <div style={{ display: "flex", gap: 10, marginBottom: 12, alignItems: "center" }}>
            <input className="crm-input" style={{ flex: 1 }} placeholder="Search contacts…" value={q} onChange={e => setQ(e.target.value)} />
            <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={onlyDirect} onChange={e => setOnlyDirect(e.target.checked)} /> Creator-spend owners</label>
          </div>
          <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>Channels each contact can be reached on: <b>in</b> LinkedIn URL · <b>◎</b> Instagram handle · <b>✉</b> email. Steps without the needed detail are skipped.</div>
          {list.slice(0, 300).map(c => (
            <label key={c.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: "1px solid #dfe3eb", cursor: "pointer" }}>
              <input type="checkbox" checked={sel.has(c.id)} onChange={() => { const n = new Set(sel); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); setSel(n); }} />
              <Avatar name={c.full_name} size={26} />
              <span style={{ flex: 1 }}>{c.full_name} <span className="muted" style={{ fontSize: 12 }}>· {c.role ?? "—"} · {c.company?.name ?? "—"}</span></span>
              <span style={{ fontSize: 12, letterSpacing: 4 }} className="muted">
                <b style={{ opacity: c.linkedin_url ? 1 : 0.2 }}>in</b>
                <b style={{ opacity: (c as Contact & { instagram?: string | null }).instagram ? 1 : 0.2 }}>◎</b>
                <b style={{ opacity: c.email ? 1 : 0.2 }}>✉</b>
              </span>
            </label>
          ))}
        </div>
        <div className="panel-foot">
          <button className="btn btn-primary" disabled={!sel.size || busy} onClick={async () => { setBusy(true); onDone(await enrollContacts(sequenceId, [...sel])); }}>
            Enroll {sel.size || ""} contact{sel.size === 1 ? "" : "s"}
          </button>
          <button className="btn" onClick={() => setSel(new Set(list.map(c => c.id)))}>Select all {list.length}</button>
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Settings ----------
function SettingsTab({ seq, onSaved }: { seq: Sequence; onSaved: () => void }) {
  const [s, setS] = useState(seq.settings);
  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <div className="card-body">
        <div className="field"><label>Sending days</label>
          <div style={{ display: "flex", gap: 6 }}>
            {DAYS.map((d, i) => {
              const on = s.days.includes(i + 1);
              return <button key={d} className={`btn btn-sm${on ? " btn-primary" : ""}`}
                onClick={() => setS({ ...s, days: on ? s.days.filter(x => x !== i + 1) : [...s.days, i + 1].sort() })}>{d}</button>;
            })}
          </div>
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          <div className="field" style={{ flex: 1 }}><label>From (hour, {s.timezone})</label>
            <input type="number" min={0} max={23} value={s.start_hour} onChange={e => setS({ ...s, start_hour: Number(e.target.value) })} /></div>
          <div className="field" style={{ flex: 1 }}><label>Until (hour)</label>
            <input type="number" min={1} max={24} value={s.end_hour} onChange={e => setS({ ...s, end_hour: Number(e.target.value) })} /></div>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}>
          <input type="checkbox" checked={s.stop_on_reply} onChange={e => setS({ ...s, stop_on_reply: e.target.checked })} />
          Stop the sequence for a contact when they reply on LinkedIn or Instagram
        </label>
        <button className="btn btn-primary" onClick={async () => { await updateSequence(seq.id, { settings: s }); onSaved(); }}>Save settings</button>
      </div>
    </div>
  );
}

// ======================= Contact record: sequences section =======================
export function ContactSequences({ contactId }: { contactId: string }) {
  const [rows, setRows] = useState<Enrollment[]>([]);
  const [seqs, setSeqs] = useState<Sequence[]>([]);
  const [pick, setPick] = useState("");
  const load = useCallback(() => { listEnrollments({ contactId }).then(setRows); }, [contactId]);
  useEffect(() => { load(); listSequences().then(setSeqs); }, [load]);
  const enrolledIn = new Set(rows.map(r => r.sequence_id));
  return (
    <div>
      {rows.map(r => {
        const [l, c, b] = ENR_STATUS[r.status];
        return (
          <div key={r.id} className="assoc-item">
            <div className="t"><Link to={`/crm/sequences/${r.sequence_id}`}>{r.sequence?.name}</Link> <Pill color={c} bg={b}>{l}</Pill></div>
            <div className="s">Step {r.current_position}{r.status === "active" ? ` · next ${fmtDateTime(r.next_run_at)}` : ""}</div>
          </div>
        );
      })}
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        <select className="crm-input" style={{ flex: 1, padding: "5px 8px" }} value={pick} onChange={e => setPick(e.target.value)}>
          <option value="">Enroll in sequence…</option>
          {seqs.filter(s => !enrolledIn.has(s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="btn btn-sm" disabled={!pick} onClick={async () => { await enrollContacts(pick, [contactId]); setPick(""); load(); }}>Enroll</button>
      </div>
    </div>
  );
}
