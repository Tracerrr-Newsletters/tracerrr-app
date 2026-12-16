// ============================================================================
// crm/Indexes.tsx — Contacts, Companies, Deals (board + table) and Tasks.
// ============================================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type Company, type Contact, type Deal, type DealStage, type Task,
  DEAL_STAGES, createCompany, createContact, createDeal, createTask, deleteCompanies, deleteContacts,
  deleteDeals, deleteTasks, fmtDate, fmtMoney, listCompanies, listContacts, listDeals, listTasks,
  setTaskDone, stageLabel, updateDeal,
} from "./api";
import ObjectIndex, { type Column, type View } from "./ObjectIndex";
import { Avatar, CreatePanel, Link, Pill } from "./components";
import { navigate, useToast } from "./lib";
import { CATEGORY_GROUPS, CATEGORY_OPTS, FIT_OPTS, GOLF_BRAND_GROUPS, LIFECYCLE_OPTS, groupOf, regionOf } from "./options";

const domainOf = (email: string | null) => email?.split("@")[1]?.toLowerCase() ?? null;

function useLoad<T>(fn: () => Promise<T[]>) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reload = useCallback(() => {
    setLoading(true);
    fn().then(r => { setRows(r); setErr(null); }).catch(e => setErr(e.message)).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(reload, [reload]);
  return { rows, loading, err, reload };
}

// ---------------- Contacts ----------------
export function ContactsIndex() {
  const { rows, loading, err, reload } = useLoad(() => listContacts());
  const [creating, setCreating] = useState(false);
  const [toast, show] = useToast();
  const [companies, setCompanies] = useState<Company[]>([]);
  useEffect(() => { if (creating && companies.length === 0) listCompanies().then(setCompanies); }, [creating, companies.length]);

  const columns: Column<Contact>[] = [
    { key: "name", label: "Name", sortValue: r => r.full_name?.toLowerCase() ?? null,
      render: r => <span className="name-cell"><Avatar name={r.full_name} size={28} /><Link to={`/crm/contacts/${r.id}`}>{r.full_name ?? "(no name)"}</Link></span> },
    { key: "email", label: "Email", sortValue: r => r.email, render: r => r.email ?? <span className="muted">—</span> },
    { key: "title", label: "Job title", sortValue: r => r.role, render: r => r.role ?? "—" },
    { key: "company", label: "Company", sortValue: r => r.company?.name ?? null,
      render: r => r.company ? <Link to={`/crm/companies/${r.company.id}`}>{r.company.name}</Link> : "—" },
    { key: "fit", label: "Creator-spend fit", sortValue: r => r.fit,
      render: r => r.fit ? <Pill color={r.fit === "Direct" ? "#00754a" : "#516f90"} bg={r.fit === "Direct" ? "#e5f8f0" : "#eaf0f6"}>{r.fit}</Pill> : "—" },
    { key: "status", label: "Email status", sortValue: r => r.email_status, render: r => r.email_status ?? "—" },
    { key: "country", label: "Country", sortValue: r => r.country, render: r => r.country ?? "—" },
    { key: "last", label: "Last contacted", sortValue: r => r.last_contacted_at, render: r => fmtDate(r.last_contacted_at) },
    { key: "created", label: "Create date", sortValue: r => r.created_at, render: r => fmtDate(r.created_at) },
  ];
  const views: View<Contact>[] = [
    { id: "all", label: "All contacts", filter: () => true },
    { id: "direct", label: "Creator-spend owners", filter: r => r.fit === "Direct" },
    { id: "never", label: "Never contacted", filter: r => !r.last_contacted_at && !!r.email },
    { id: "noemail", label: "Missing email", filter: r => !r.email },
  ];

  return (
    <>
      {err && <div className="crm-page" style={{ paddingBottom: 0 }}><div className="err">{err}</div></div>}
      <ObjectIndex title="Contacts" rows={rows} columns={columns} views={views} loading={loading}
        searchText={r => `${r.full_name} ${r.email} ${r.role} ${r.company?.name}`}
        onRowClick={r => navigate(`/crm/contacts/${r.id}`)}
        createLabel="Create contact" onCreate={() => setCreating(true)}
        onBulkDelete={async ids => { await deleteContacts(ids); reload(); show(`${ids.length} contact(s) deleted`); }} />
      {creating && (
        <CreatePanel title="Create contact" onClose={() => setCreating(false)}
          fields={[
            { key: "email", label: "Email" },
            { key: "full_name", label: "Full name", required: true },
            { key: "role", label: "Job title" },
            { key: "company_id", label: "Company", type: "select", options: companies.map(c => ({ value: c.id, label: c.name })) },
            { key: "fit", label: "Creator-spend fit", type: "select", options: FIT_OPTS },
            { key: "phone", label: "Phone" },
            { key: "linkedin_url", label: "LinkedIn URL" },
            { key: "country", label: "Country" },
          ]}
          onSubmit={async (v, another) => {
            let company_id = v.company_id;
            if (!company_id && v.email) {
              const d = domainOf(v.email);
              company_id = companies.find(c => c.domain?.toLowerCase() === d)?.id ?? null;
            }
            const c = await createContact({ ...v, company_id, source: "manual" } as Partial<Contact>);
            reload(); show("Contact created");
            if (!another) navigate(`/crm/contacts/${c.id}`);
          }} />
      )}
      {toast}
    </>
  );
}

// ---------------- Companies ----------------
const REV_ORDER = ["1M-5M", "5M-10M", "10M-25M", "25M-75M", "75M-200M", "200M-500M", "500M-1B", "1B-10B", "10B-100B"];
const revenueOf = (r: { tags?: string[] | null }) => r.tags?.find(t => t.startsWith("rev:"))?.slice(4) ?? null;
const REV_RANK = (r: { tags?: string[] | null }) => { const i = REV_ORDER.indexOf(revenueOf(r) ?? ""); return i < 0 ? null : i; };
type CompanyRow = Company & { contact_count: number; deal_count: number };
export function CompaniesIndex() {
  const { rows, loading, err, reload } = useLoad(() => listCompanies());
  const [creating, setCreating] = useState(false);
  const [toast, show] = useToast();
  const [catFilter, setCatFilter] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [revFilter, setRevFilter] = useState("");

  const columns: Column<CompanyRow>[] = [
    { key: "name", label: "Company name", sortValue: r => r.name.toLowerCase(),
      render: r => <span className="name-cell"><Avatar name={r.name} size={28} company /><Link to={`/crm/companies/${r.id}`}>{r.name}</Link></span> },
    { key: "domain", label: "Domain", sortValue: r => r.domain, render: r => r.domain ?? "—" },
    { key: "lifecycle", label: "Lifecycle stage", sortValue: r => r.lifecycle_stage,
      render: r => LIFECYCLE_OPTS.find(o => o.value === r.lifecycle_stage)?.label ?? r.lifecycle_stage },
    { key: "category", label: "Category", sortValue: r => r.category, render: r => r.category ?? <span className="muted">Uncategorised</span> },
    { key: "revenue", label: "Revenue (est.)", sortValue: r => REV_RANK(r), render: r => revenueOf(r) ?? "—" },
    { key: "contacts", label: "Contacts", sortValue: r => r.contact_count, render: r => r.contact_count },
    { key: "deals", label: "Deals", sortValue: r => r.deal_count, render: r => r.deal_count },
    { key: "country", label: "Country", sortValue: r => r.country, render: r => r.country ?? "—" },
    { key: "last", label: "Last activity", sortValue: r => r.last_activity_at, render: r => fmtDate(r.last_activity_at) },
    { key: "created", label: "Create date", sortValue: r => r.created_at, render: r => fmtDate(r.created_at) },
  ];
  const views: View<CompanyRow>[] = [
    { id: "all", label: "All companies", filter: () => true },
    { id: "golfbrands", label: "Golf brands", filter: r => GOLF_BRAND_GROUPS.includes(groupOf(r.category) ?? "") },
    { id: "venues", label: "Golf venues & travel", filter: r => groupOf(r.category) === "Golf venues & travel" },
    { id: "nongolf", label: "Non-golf", filter: r => groupOf(r.category) === "Non-golf" },
    { id: "uncat", label: "Uncategorised", filter: r => !groupOf(r.category) },
    { id: "withcontacts", label: "Has contacts", filter: r => r.contact_count > 0 },
    { id: "customers", label: "Customers", filter: r => r.lifecycle_stage === "customer" },
  ];
  const extraFilter = useCallback((r: CompanyRow) =>
    (!catFilter || (catFilter.startsWith("group:") ? groupOf(r.category) === catFilter.slice(6) : r.category === catFilter)) &&
    (!regionFilter || regionOf(r.country) === regionFilter) &&
    (!revFilter || REV_ORDER.indexOf(revenueOf(r) ?? "") >= REV_ORDER.indexOf(revFilter)),
  [catFilter, regionFilter, revFilter]);
  const toolbar = (
    <>
      <select className="crm-input" value={catFilter} onChange={e => setCatFilter(e.target.value)} title="Filter by category">
        <option value="">All categories</option>
        {CATEGORY_GROUPS.map(g => (
          <optgroup key={g.group} label={g.group}>
            <option value={`group:${g.group}`}>All {g.group.toLowerCase()}</option>
            {g.categories.map(c => <option key={c} value={c}>{c}</option>)}
          </optgroup>
        ))}
      </select>
      <select className="crm-input" value={regionFilter} onChange={e => setRegionFilter(e.target.value)} title="Filter by region">
        <option value="">All regions</option>
        <option value="US">US</option>
        <option value="Europe">Europe</option>
        <option value="Canada">Canada</option>
        <option value="Other">Other</option>
      </select>
      <select className="crm-input" value={revFilter} onChange={e => setRevFilter(e.target.value)} title="Minimum revenue (Clay estimate)">
        <option value="">Any revenue</option>
        {REV_ORDER.map(b => <option key={b} value={b}>${b.split("-")[0]}+</option>)}
      </select>
      {(catFilter || regionFilter || revFilter) && (
        <button className="btn-link" onClick={() => { setCatFilter(""); setRegionFilter(""); setRevFilter(""); }}>Clear filters</button>
      )}
    </>
  );

  return (
    <>
      {err && <div className="crm-page" style={{ paddingBottom: 0 }}><div className="err">{err}</div></div>}
      <ObjectIndex title="Companies" rows={rows} columns={columns} views={views} loading={loading}
        searchText={r => `${r.name} ${r.domain} ${r.category} ${r.industry} ${r.hq_city ?? ""} ${(r.tags ?? []).join(" ")}`}
        extraToolbar={toolbar} extraFilter={extraFilter}
        onRowClick={r => navigate(`/crm/companies/${r.id}`)}
        createLabel="Create company" onCreate={() => setCreating(true)}
        onBulkDelete={async ids => { await deleteCompanies(ids); reload(); show(`${ids.length} company(s) deleted`); }} />
      {creating && (
        <CreatePanel title="Create company" onClose={() => setCreating(false)}
          fields={[
            { key: "domain", label: "Company domain name", placeholder: "e.g. titleist.com" },
            { key: "name", label: "Company name", required: true },
            { key: "category", label: "Category", type: "select", options: CATEGORY_OPTS },
            { key: "lifecycle_stage", label: "Lifecycle stage", type: "select", options: LIFECYCLE_OPTS },
            { key: "country", label: "Country" },
            { key: "employee_count", label: "Number of employees", type: "number" },
          ]}
          initial={{ lifecycle_stage: "lead" }}
          onSubmit={async (v, another) => {
            const c = await createCompany({
              ...v, domain: v.domain?.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "") ?? null,
              website: v.domain ? `https://${v.domain.replace(/^https?:\/\/(www\.)?/, "")}` : null,
              employee_count: v.employee_count ? Number(v.employee_count) : null, source: "manual",
            } as Partial<Company>);
            reload(); show("Company created");
            if (!another) navigate(`/crm/companies/${c.id}`);
          }} />
      )}
      {toast}
    </>
  );
}

// ---------------- Deals ----------------
export function DealsIndex() {
  const { rows, loading, err, reload } = useLoad(() => listDeals());
  const [mode, setMode] = useState<"board" | "table">("board");
  const [creating, setCreating] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [overCol, setOverCol] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [toast, show] = useToast();
  useEffect(() => {
    if (creating && companies.length === 0) { listCompanies().then(setCompanies); listContacts().then(setContacts); }
  }, [creating, companies.length]);

  const filtered = useMemo(() => {
    const n = q.toLowerCase();
    return rows.filter(d => !n || `${d.name} ${d.company?.name}`.toLowerCase().includes(n));
  }, [rows, q]);
  const open = filtered.filter(d => !d.stage.startsWith("closed_"));
  const totalOpen = open.reduce((s, d) => s + (d.value_gbp ?? 0), 0);
  const weighted = open.reduce((s, d) => s + (d.value_gbp ?? 0) * (d.probability_pct ?? 0) / 100, 0);

  const move = async (id: string, stage: DealStage) => {
    const d = rows.find(x => x.id === id);
    if (!d || d.stage === stage) return;
    await updateDeal(id, { stage }, d);
    reload(); show(`Moved to ${stageLabel(stage)}`);
  };

  const createPanel = creating && (
    <CreatePanel title="Create deal" onClose={() => setCreating(false)}
      initial={{ stage: "lead" }}
      fields={[
        { key: "name", label: "Deal name", required: true, placeholder: "e.g. Titleist × Bryan Brief Q1" },
        { key: "stage", label: "Deal stage", type: "select", required: true, options: DEAL_STAGES.map(s => ({ value: s.id, label: s.label })) },
        { key: "value_gbp", label: "Amount (£)", type: "number" },
        { key: "expected_close_date", label: "Close date", type: "date" },
        { key: "company_id", label: "Company", type: "select", options: companies.map(c => ({ value: c.id, label: c.name })) },
        { key: "contact_id", label: "Contact", type: "select", options: contacts.map(c => ({ value: c.id, label: `${c.full_name}${c.company ? ` (${c.company.name})` : ""}` })) },
        { key: "next_step", label: "Next step" },
      ]}
      onSubmit={async (v, another) => {
        const d = await createDeal({ ...v, value_gbp: v.value_gbp ? Number(v.value_gbp) : null } as Partial<Deal>);
        reload(); show("Deal created");
        if (!another) navigate(`/crm/deals/${d.id}`);
      }} />
  );

  if (mode === "table") {
    const columns: Column<Deal>[] = [
      { key: "name", label: "Deal name", sortValue: r => r.name?.toLowerCase() ?? null, render: r => <Link to={`/crm/deals/${r.id}`}>{r.name ?? "(untitled)"}</Link> },
      { key: "stage", label: "Deal stage", sortValue: r => DEAL_STAGES.findIndex(s => s.id === r.stage), render: r => stageLabel(r.stage) },
      { key: "amount", label: "Amount", sortValue: r => r.value_gbp, render: r => fmtMoney(r.value_gbp) },
      { key: "close", label: "Close date", sortValue: r => r.expected_close_date, render: r => fmtDate(r.expected_close_date) },
      { key: "company", label: "Company", sortValue: r => r.company?.name ?? null, render: r => r.company ? <Link to={`/crm/companies/${r.company.id}`}>{r.company.name}</Link> : "—" },
      { key: "contact", label: "Contact", sortValue: r => r.contact?.full_name ?? null, render: r => r.contact ? <Link to={`/crm/contacts/${r.contact.id}`}>{r.contact.full_name}</Link> : "—" },
      { key: "next", label: "Next step", render: r => r.next_step ?? "—" },
    ];
    return (
      <>
        <ObjectIndex title="Deals" rows={rows} columns={columns} loading={loading}
          views={[
            { id: "all", label: "All deals", filter: () => true },
            { id: "open", label: "Open deals", filter: r => !r.stage.startsWith("closed_") },
            { id: "won", label: "Won", filter: r => r.stage === "closed_won" },
          ]}
          searchText={r => `${r.name} ${r.company?.name} ${r.contact?.full_name}`}
          onRowClick={r => navigate(`/crm/deals/${r.id}`)}
          createLabel="Create deal" onCreate={() => setCreating(true)}
          extraToolbar={<button className="btn btn-sm" onClick={() => setMode("board")}>▦ Board view</button>}
          onBulkDelete={async ids => { await deleteDeals(ids); reload(); }} />
        {createPanel}{toast}
      </>
    );
  }

  return (
    <div className="crm-page">
      <div className="crm-page-head">
        <h1 className="crm-h1">Deals <small>{filtered.length} records</small></h1>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>Create deal</button>
      </div>
      {err && <div className="err">{err}</div>}
      <div className="crm-toolbar" style={{ borderRadius: 3, marginBottom: 16 }}>
        <select className="crm-input" defaultValue="sponsorship"><option value="sponsorship">Sponsorship pipeline</option></select>
        <input className="crm-input" style={{ width: 240 }} placeholder="Search deals…" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn btn-sm" onClick={() => setMode("table")}>☰ Table view</button>
        <span style={{ flex: 1 }} />
        <span className="muted" style={{ fontSize: 13 }}>Open: <b style={{ color: "#33475b" }}>{fmtMoney(totalOpen)}</b> · Weighted: <b style={{ color: "#33475b" }}>{fmtMoney(weighted)}</b></span>
      </div>
      {loading ? <div className="empty-state">Loading…</div> : (
        <div className="board">
          {DEAL_STAGES.map(s => {
            const list = filtered.filter(d => d.stage === s.id);
            const sum = list.reduce((a, d) => a + (d.value_gbp ?? 0), 0);
            return (
              <div key={s.id} className={`col${overCol === s.id ? " over" : ""}`}
                onDragOver={e => { e.preventDefault(); setOverCol(s.id); }}
                onDragLeave={() => setOverCol(null)}
                onDrop={e => { e.preventDefault(); setOverCol(null); move(e.dataTransfer.getData("text/plain"), s.id); }}>
                <div className="col-head"><div className="t"><span>{s.label}</span><span className="muted">{list.length}</span></div></div>
                <div className="col-body">
                  {list.map(d => (
                    <div key={d.id} className="dcard" draggable
                      onDragStart={e => e.dataTransfer.setData("text/plain", d.id)}
                      onClick={() => navigate(`/crm/deals/${d.id}`)}>
                      <div className="t">{d.name ?? "(untitled)"}</div>
                      <div className="m">Amount: <b>{fmtMoney(d.value_gbp)}</b></div>
                      <div className="m">Close date: {fmtDate(d.expected_close_date)}</div>
                      {d.company && <div className="m">🏢 {d.company.name}</div>}
                      {d.contact && <div className="m">👤 {d.contact.full_name}</div>}
                    </div>
                  ))}
                </div>
                <div className="col-foot">Total: <b>{fmtMoney(sum)}</b> · Weighted: {fmtMoney(sum * s.probability / 100)} ({s.probability}%)</div>
              </div>
            );
          })}
        </div>
      )}
      {createPanel}{toast}
    </div>
  );
}

// ---------------- Tasks ----------------
export function TasksIndex() {
  const { rows, loading, err, reload } = useLoad(() => listTasks());
  const [creating, setCreating] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  useEffect(() => { if (creating && contacts.length === 0) listContacts().then(setContacts); }, [creating, contacts.length]);
  const today = new Date().toISOString().slice(0, 10);

  const columns: Column<Task>[] = [
    { key: "done", label: "Status", sortValue: r => (r.done_at ? 1 : 0),
      render: r => <input type="checkbox" checked={!!r.done_at} onClick={e => e.stopPropagation()}
        onChange={async e => { await setTaskDone(r, e.target.checked); reload(); }} /> },
    { key: "title", label: "Title", sortValue: r => r.title.toLowerCase(),
      render: r => <span style={{ textDecoration: r.done_at ? "line-through" : undefined }}>{r.title}</span> },
    { key: "kind", label: "Task type", sortValue: r => r.kind, render: r => ({ todo: "To-do", email: "Email", call: "Call", linkedin: "LinkedIn" })[r.kind] },
    { key: "contact", label: "Associated with", sortValue: r => r.contact?.full_name ?? r.company?.name ?? null,
      render: r => r.contact ? <Link to={`/crm/contacts/${r.contact.id}`}>{r.contact.full_name}</Link>
        : r.company ? <Link to={`/crm/companies/${r.company.id}`}>{r.company.name}</Link> : "—" },
    { key: "due", label: "Due date", sortValue: r => r.due_date,
      render: r => <span style={{ color: !r.done_at && r.due_date && r.due_date < today ? "#d94c53" : undefined }}>{fmtDate(r.due_date)}</span> },
  ];
  return (
    <>
      {err && <div className="crm-page" style={{ paddingBottom: 0 }}><div className="err">{err}</div></div>}
      <ObjectIndex title="Tasks" rows={rows} columns={columns} loading={loading}
        views={[
          { id: "due", label: "Due today", filter: r => !r.done_at && !!r.due_date && r.due_date <= today },
          { id: "upcoming", label: "Upcoming", filter: r => !r.done_at && (!r.due_date || r.due_date > today) },
          { id: "all", label: "All open", filter: r => !r.done_at },
          { id: "done", label: "Completed", filter: r => !!r.done_at },
        ]}
        searchText={r => `${r.title} ${r.contact?.full_name} ${r.company?.name}`}
        createLabel="Create task" onCreate={() => setCreating(true)}
        onBulkDelete={async ids => { await deleteTasks(ids); reload(); }} />
      {creating && (
        <CreatePanel title="Create task" onClose={() => setCreating(false)}
          initial={{ kind: "todo", due_date: today }}
          fields={[
            { key: "title", label: "Title", required: true },
            { key: "kind", label: "Task type", type: "select", options: [
              { value: "todo", label: "To-do" }, { value: "email", label: "Email" },
              { value: "call", label: "Call" }, { value: "linkedin", label: "LinkedIn" }] },
            { key: "due_date", label: "Due date", type: "date" },
            { key: "contact_id", label: "Contact", type: "select", options: contacts.map(c => ({ value: c.id, label: c.full_name ?? c.email ?? c.id })) },
          ]}
          onSubmit={async v => {
            const c = contacts.find(x => x.id === v.contact_id);
            await createTask({ ...v, company_id: c?.company_id ?? null } as Partial<Task>);
            reload();
          }} />
      )}
    </>
  );
}
