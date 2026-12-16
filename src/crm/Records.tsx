// ============================================================================
// crm/Records.tsx — contact, company and deal record pages.
// Layout: left = identity + About properties, middle = Overview / Activities,
// right = associated records.
// ============================================================================
import { useEffect, useState, type ReactNode } from "react";
import {
  type Company, type Contact, type Deal,
  DEAL_STAGES, createDeal, fmtDate, fmtMoney, getCompany, getContact, getDeal, listCompanies,
  listContacts, listDeals, stageLabel, updateCompany, updateContact, updateDeal,
} from "./api";
import { Avatar, Link, Prop, Section } from "./components";
import { navigate, useToast } from "./lib";
import { ActionBar, Composer, Timeline } from "./Timeline";
import type { ComposerKind } from "./timelineMeta";
import { CATEGORY_OPTS, FIT_OPTS, LIFECYCLE_OPTS } from "./options";
import { ContactSequences } from "./Sequences";

function RecordShell({ back, hero, about, mid, right }: {
  back: { to: string; label: string }; hero: ReactNode; about: ReactNode; mid: ReactNode; right: ReactNode;
}) {
  return (
    <div className="rec">
      <div className="rec-left">
        <Link to={back.to}><span className="rec-back">‹ {back.label}</span></Link>
        {hero}
        {about}
      </div>
      <div className="rec-mid">{mid}</div>
      <div className="rec-right">{right}</div>
    </div>
  );
}

function MidTabs({ overview, activity }: { overview: ReactNode; activity: ReactNode }) {
  const [tab, setTab] = useState<"overview" | "activities">("activities");
  return (
    <>
      <div className="rtabs">
        <button className={`rtab${tab === "overview" ? " active" : ""}`} onClick={() => setTab("overview")}>Overview</button>
        <button className={`rtab${tab === "activities" ? " active" : ""}`} onClick={() => setTab("activities")}>Activities</button>
      </div>
      {tab === "overview" ? overview : activity}
    </>
  );
}

function DealCards({ deals }: { deals: Deal[] }) {
  if (!deals.length) return <div className="muted" style={{ fontSize: 13 }}>No deals yet.</div>;
  return <>{deals.map(d => (
    <div key={d.id} className="assoc-item">
      <div className="t"><Link to={`/crm/deals/${d.id}`}>{d.name ?? "(untitled)"}</Link></div>
      <div className="s">{fmtMoney(d.value_gbp)} · {stageLabel(d.stage)}</div>
      <div className="s">Close date: {fmtDate(d.expected_close_date)}</div>
    </div>
  ))}</>;
}

function useRecord<T>(load: (id: string) => Promise<T>, id: string) {
  const [rec, setRec] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    load(id).then(r => { if (live) setRec(r); }).catch(e => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [load, id, n]);
  return { rec, setRec, err, reload: () => setN(x => x + 1) };
}

// ---------------- Contact ----------------
export function ContactRecord({ id }: { id: string }) {
  const { rec: c, setRec, err, reload } = useRecord(getContact, id);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [colleagues, setColleagues] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [composer, setComposer] = useState<ComposerKind | null>(null);
  const [tick, setTick] = useState(0);
  const [toast, show] = useToast();

  useEffect(() => { listDeals({ contactId: id }).then(setDeals); }, [id, tick]);
  useEffect(() => { if (c?.company_id) listContacts(c.company_id).then(r => setColleagues(r.filter(x => x.id !== id))); }, [c?.company_id, id]);
  useEffect(() => { listCompanies().then(setCompanies); }, []);

  if (err) return <div className="crm-page"><div className="err">{err}</div></div>;
  if (!c) return <div className="empty-state">Loading…</div>;

  const save = (k: keyof Contact) => async (v: string | null) => {
    await updateContact(id, { [k]: v } as Partial<Contact>);
    setRec({ ...c, [k]: v } as Contact); show("Saved");
    if (k === "company_id") reload();
  };

  return (
    <>
      <RecordShell back={{ to: "/crm/contacts", label: "Contacts" }}
        hero={
          <div className="rec-hero">
            <Avatar name={c.full_name} size={64} />
            <h2>{c.full_name}</h2>
            <div className="sub">{c.role}{c.company ? <> at <Link to={`/crm/companies/${c.company.id}`}>{c.company.name}</Link></> : null}</div>
            {c.email && <div className="sub" style={{ marginTop: 4 }}>{c.email}</div>}
            <ActionBar onAction={setComposer} />
          </div>
        }
        about={
          <>
            <Section title="About this contact">
              <Prop label="Email" type="email" value={c.email} onSave={save("email")} />
              <Prop label="Full name" value={c.full_name} onSave={save("full_name")} />
              <Prop label="Job title" value={c.role} onSave={save("role")} />
              <Prop label="Company" type="select" value={c.company_id}
                options={companies.map(x => ({ value: x.id, label: x.name }))} onSave={save("company_id")} />
              <Prop label="Phone number" value={c.phone} onSave={save("phone")} />
              <Prop label="LinkedIn" type="url" value={c.linkedin_url} onSave={save("linkedin_url")} />
              <Prop label="Instagram handle" value={c.instagram} onSave={save("instagram")} />
              <Prop label="Tags (comma-separated)" value={(c.tags ?? []).join(", ")}
                onSave={async v => {
                  const tags = (v ?? "").split(",").map(t => t.trim()).filter(Boolean);
                  await updateContact(id, { tags }); setRec({ ...c, tags });
                }} />
              <Prop label="Creator-spend fit" type="select" options={FIT_OPTS} value={c.fit} onSave={save("fit")} />
              <Prop label="Country" value={c.country} onSave={save("country")} />
              <Prop label="Last contacted" type="date" value={c.last_contacted_at} />
            </Section>
            <Section title="Email details" defaultOpen={false}>
              <Prop label="Email status" value={c.email_status} onSave={save("email_status")} />
              <Prop label="Source" value={c.source} />
              <Prop label="Create date" type="date" value={c.created_at} />
            </Section>
            <Section title="Notes" defaultOpen={false}>
              <Prop label="Notes" type="textarea" value={c.notes} onSave={save("notes")} />
            </Section>
          </>
        }
        mid={
          <MidTabs
            overview={
              <>
                <div className="card"><div className="card-head">Data highlights</div>
                  <div className="card-body" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
                    <Prop label="Create date" type="date" value={c.created_at} />
                    <Prop label="Last contacted" type="date" value={c.last_contacted_at} />
                    <Prop label="Creator-spend fit" value={c.fit} />
                  </div>
                </div>
                <div className="card"><div className="card-head">Recent activity</div>
                  <div className="card-body"><Timeline filter={{ contactId: id }} refreshKey={tick} /></div></div>
              </>
            }
            activity={<Timeline filter={{ contactId: id }} refreshKey={tick} />}
          />
        }
        right={
          <>
            <Section title={`Company (${c.company ? 1 : 0})`}>
              {c.company ? (
                <div className="assoc-item"><div className="t"><Link to={`/crm/companies/${c.company.id}`}>{c.company.name}</Link></div><div className="s">{c.company.domain}</div></div>
              ) : <div className="muted" style={{ fontSize: 13 }}>Not linked to a company.</div>}
            </Section>
            <Section title={`Deals (${deals.length})`} right={
              <button className="btn-link" onClick={async () => {
                const d = await createDeal({ name: `${c.company?.name ?? c.full_name} – new deal`, contact_id: id, company_id: c.company_id, stage: "lead" });
                navigate(`/crm/deals/${d.id}`);
              }}>+ Add</button>}>
              <DealCards deals={deals} />
            </Section>
            <Section title="Sequences">
              <ContactSequences contactId={c.id} />
            </Section>
            <Section title={`Colleagues (${colleagues.length})`}>
              {colleagues.map(x => (
                <div key={x.id} className="assoc-item"><div className="t"><Link to={`/crm/contacts/${x.id}`}>{x.full_name}</Link></div><div className="s">{x.role}</div></div>
              ))}
            </Section>
          </>
        }
      />
      {composer && (
        <Composer kind={composer} contacts={[c]} defaultContactId={c.id}
          scope={{ contact_id: c.id, company_id: c.company_id }}
          onClose={() => setComposer(null)} onSaved={() => { setTick(t => t + 1); reload(); show("Saved to timeline"); }} />
      )}
      {toast}
    </>
  );
}

// ---------------- Company ----------------
export function CompanyRecord({ id }: { id: string }) {
  const { rec: co, setRec, err } = useRecord(getCompany, id);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [composer, setComposer] = useState<ComposerKind | null>(null);
  const [tick, setTick] = useState(0);
  const [toast, show] = useToast();

  useEffect(() => { listContacts(id).then(setContacts); listDeals({ companyId: id }).then(setDeals); }, [id, tick]);

  if (err) return <div className="crm-page"><div className="err">{err}</div></div>;
  if (!co) return <div className="empty-state">Loading…</div>;

  const save = (k: keyof Company) => async (v: string | null) => {
    const val = k === "employee_count" ? (v == null ? null : Number(v)) : v;
    await updateCompany(id, { [k]: val } as Partial<Company>);
    setRec({ ...co, [k]: val } as Company); show("Saved");
  };
  const openValue = deals.filter(d => !d.stage.startsWith("closed_")).reduce((s, d) => s + (d.value_gbp ?? 0), 0);

  return (
    <>
      <RecordShell back={{ to: "/crm/companies", label: "Companies" }}
        hero={
          <div className="rec-hero">
            <Avatar name={co.name} size={64} company />
            <h2>{co.name}</h2>
            {co.domain && <div className="sub"><a href={`https://${co.domain}`} target="_blank" rel="noreferrer">{co.domain} ↗</a></div>}
            <ActionBar onAction={setComposer} />
          </div>
        }
        about={
          <>
            <Section title="About this company">
              <Prop label="Company domain name" value={co.domain} onSave={save("domain")} />
              <Prop label="Name" value={co.name} onSave={save("name")} />
              <Prop label="Lifecycle stage" type="select" options={LIFECYCLE_OPTS} value={co.lifecycle_stage} onSave={save("lifecycle_stage")} />
              <Prop label="Category" type="select" options={CATEGORY_OPTS} value={co.category} onSave={save("category")} />
              <Prop label="Industry" value={co.industry} onSave={save("industry")} />
              <Prop label="Number of employees" type="number" value={co.employee_count} onSave={save("employee_count")} />
              <Prop label="Country" value={co.country} onSave={save("country")} />
              <Prop label="City" value={co.hq_city} onSave={save("hq_city")} />
              <Prop label="LinkedIn company page" type="url" value={co.linkedin_url} onSave={save("linkedin_url")} />
              <Prop label="Last activity date" type="date" value={co.last_activity_at} />
            </Section>
            <Section title="Notes" defaultOpen={false}>
              <Prop label="Notes" type="textarea" value={co.notes} onSave={save("notes")} />
            </Section>
          </>
        }
        mid={
          <MidTabs
            overview={
              <>
                <div className="card"><div className="card-head">Data highlights</div>
                  <div className="card-body" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
                    <Prop label="Contacts" value={contacts.length} />
                    <Prop label="Open deals" value={deals.filter(d => !d.stage.startsWith("closed_")).length} />
                    <Prop label="Open pipeline" value={fmtMoney(openValue)} />
                    <Prop label="Last activity" type="date" value={co.last_activity_at} />
                  </div>
                </div>
                <div className="card"><div className="card-head">Contacts</div>
                  <div className="card-body" style={{ padding: 0 }}>
                    <table className="crm-table"><thead><tr><th>Name</th><th>Job title</th><th>Email</th><th>Fit</th></tr></thead>
                      <tbody>{contacts.map(x => (
                        <tr key={x.id} style={{ cursor: "pointer" }} onClick={() => navigate(`/crm/contacts/${x.id}`)}>
                          <td><Link to={`/crm/contacts/${x.id}`}>{x.full_name}</Link></td><td>{x.role ?? "—"}</td><td>{x.email ?? "—"}</td><td>{x.fit ?? "—"}</td>
                        </tr>))}</tbody></table>
                  </div>
                </div>
              </>
            }
            activity={<Timeline filter={{ companyId: id }} refreshKey={tick} />}
          />
        }
        right={
          <>
            <Section title={`Contacts (${contacts.length})`} right={<Link to="/crm/contacts">+ Add</Link>}>
              {contacts.map(x => (
                <div key={x.id} className="assoc-item">
                  <div className="t"><Link to={`/crm/contacts/${x.id}`}>{x.full_name}</Link></div>
                  <div className="s">{x.role}</div>{x.email && <div className="s">{x.email}</div>}
                </div>
              ))}
            </Section>
            <Section title={`Deals (${deals.length})`} right={
              <button className="btn-link" onClick={async () => {
                const d = await createDeal({ name: `${co.name} – new deal`, company_id: id, stage: "lead" });
                navigate(`/crm/deals/${d.id}`);
              }}>+ Add</button>}>
              <DealCards deals={deals} />
            </Section>
          </>
        }
      />
      {composer && (
        <Composer kind={composer} contacts={contacts} scope={{ company_id: id }}
          onClose={() => setComposer(null)} onSaved={() => { setTick(t => t + 1); show("Saved to timeline"); }} />
      )}
      {toast}
    </>
  );
}

// ---------------- Deal ----------------
export function DealRecord({ id }: { id: string }) {
  const { rec: d, err, reload } = useRecord(getDeal, id);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [composer, setComposer] = useState<ComposerKind | null>(null);
  const [tick, setTick] = useState(0);
  const [toast, show] = useToast();

  useEffect(() => { listContacts().then(setContacts); listCompanies().then(setCompanies); }, []);

  if (err) return <div className="crm-page"><div className="err">{err}</div></div>;
  if (!d) return <div className="empty-state">Loading…</div>;

  const save = (k: keyof Deal) => async (v: string | null) => {
    const val = k === "value_gbp" || k === "probability_pct" ? (v == null ? null : Number(v)) : v;
    await updateDeal(id, { [k]: val } as Partial<Deal>, d);
    reload(); setTick(t => t + 1); show("Saved");
  };
  const companyContacts = contacts.filter(c => !d.company_id || c.company_id === d.company_id);
  const stageIdx = DEAL_STAGES.findIndex(s => s.id === d.stage);

  return (
    <>
      <RecordShell back={{ to: "/crm/deals", label: "Deals" }}
        hero={
          <div className="rec-hero">
            <Avatar name={d.name} size={64} company />
            <h2>{d.name}</h2>
            <div className="sub">Amount: <b>{fmtMoney(d.value_gbp)}</b></div>
            <div className="sub">Close date: {fmtDate(d.expected_close_date)}</div>
            <div className="sub">Stage: {stageLabel(d.stage)}</div>
            <ActionBar onAction={setComposer} />
          </div>
        }
        about={
          <Section title="About this deal">
            <Prop label="Deal name" value={d.name} onSave={save("name")} />
            <Prop label="Deal stage" type="select" options={DEAL_STAGES.map(s => ({ value: s.id, label: s.label }))} value={d.stage} onSave={save("stage")} />
            <Prop label="Amount (£)" type="number" value={d.value_gbp} onSave={save("value_gbp")} render={v => fmtMoney(Number(v))} />
            <Prop label="Probability (%)" type="number" value={d.probability_pct} onSave={save("probability_pct")} />
            <Prop label="Close date" type="date" value={d.expected_close_date} onSave={save("expected_close_date")} />
            <Prop label="Next step" value={d.next_step} onSave={save("next_step")} />
            <Prop label="Next step due" type="date" value={d.next_step_due} onSave={save("next_step_due")} />
            {d.stage === "closed_lost" && <Prop label="Closed lost reason" value={d.lost_reason} onSave={save("lost_reason")} />}
            <Prop label="Notes" type="textarea" value={d.notes} onSave={save("notes")} />
          </Section>
        }
        mid={
          <MidTabs
            overview={
              <div className="card"><div className="card-head">Pipeline progress</div>
                <div className="card-body" style={{ display: "flex", gap: 4 }}>
                  {DEAL_STAGES.filter(s => s.id !== "closed_lost").map((s, i) => (
                    <button key={s.id} onClick={() => save("stage")(s.id)}
                      style={{
                        flex: 1, padding: "10px 4px", border: "none", cursor: "pointer", fontSize: 12, fontFamily: "inherit",
                        background: d.stage === "closed_lost" ? "#eaf0f6" : i <= stageIdx ? "#0a0a0a" : "#eaf0f6",
                        color: d.stage !== "closed_lost" && i <= stageIdx ? "#D4FF3A" : "#516f90",
                      }}>{s.label}</button>
                  ))}
                </div>
              </div>
            }
            activity={<Timeline filter={{ dealId: id }} refreshKey={tick} />}
          />
        }
        right={
          <>
            <Section title="Company">
              <Prop label="Associated company" type="select" value={d.company_id}
                options={companies.map(c => ({ value: c.id, label: c.name }))} onSave={save("company_id")}
                render={() => d.company ? <Link to={`/crm/companies/${d.company.id}`}>{d.company.name}</Link> : "—"} />
            </Section>
            <Section title="Contact">
              <Prop label="Associated contact" type="select" value={d.contact_id}
                options={companyContacts.map(c => ({ value: c.id, label: c.full_name ?? c.email ?? c.id }))} onSave={save("contact_id")}
                render={() => d.contact ? <Link to={`/crm/contacts/${d.contact.id}`}>{d.contact.full_name}</Link> : "—"} />
            </Section>
          </>
        }
      />
      {composer && (
        <Composer kind={composer} contacts={companyContacts} defaultContactId={d.contact_id}
          scope={{ opportunity_id: id, company_id: d.company_id, contact_id: d.contact_id }}
          onClose={() => setComposer(null)} onSaved={() => { setTick(t => t + 1); show("Saved to timeline"); }} />
      )}
      {toast}
    </>
  );
}
