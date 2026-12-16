// ============================================================================
// crm/Crm.tsx — CRM shell: sign-in gate, top navigation, global search, routes.
// Routes: /crm/contacts[/id], /crm/companies[/id], /crm/deals[/id], /crm/tasks
// ============================================================================
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, listCompanies, listContacts, type Company, type Contact } from "./api";
import { CrmStyles } from "./styles";
import { Avatar } from "./components";
import { navigate, useRoute } from "./lib";
import { CompaniesIndex, ContactsIndex, DealsIndex, TasksIndex } from "./Indexes";
import { CompanyRecord, ContactRecord, DealRecord } from "./Records";
import ConnectedAccounts from "./ConnectedAccounts";
import { SequenceEditor, SequencesIndex } from "./Sequences";

const NAV = [
  { id: "contacts", label: "Contacts" },
  { id: "companies", label: "Companies" },
  { id: "deals", label: "Deals" },
  { id: "sequences", label: "Sequences" },
  { id: "tasks", label: "Tasks" },
];

export default function Crm() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [linkErr, setLinkErr] = useState<string | null>(null);
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    // Sign-in link from crm-login: /crm?token_hash=...&type=magiclink
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get("token_hash");
    if (tokenHash) {
      window.history.replaceState({}, "", "/crm");
      supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" }).then(({ data, error }) => {
        if (error) { setLinkErr("That sign-in link has expired or was already used. Request a new one below."); setSession(null); }
        else setSession(data.session);
      });
    } else {
      supabase.auth.getSession().then(({ data }) => setSession(data.session));
    }
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <div className="crm-root">
      <CrmStyles />
      {session === undefined ? <div className="empty-state">Loading…</div>
        : session === null ? <SignIn initialErr={linkErr} /> : <Shell email={session.user.email ?? ""} />}
    </div>
  );
}

function SignIn({ initialErr }: { initialErr: string | null }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(initialErr);
  const send = async () => {
    setErr(null); setBusy(true);
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/crm-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "" },
        body: JSON.stringify({ email, origin: window.location.origin }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error ?? "Could not send link");
      setSent(true);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div className="card" style={{ width: 400 }}>
        <div className="card-head" style={{ background: "#0a0a0a", color: "#D4FF3A", fontFamily: "'Bebas Neue', sans-serif", fontSize: 26, letterSpacing: "0.04em" }}>TRACERRR CRM</div>
        <div className="card-body">
          {sent ? <p>Check <b>{email}</b> for a sign-in link.</p> : (
            <>
              {err && <div className="err">{err}</div>}
              <div className="field"><label>Work email</label>
                <input value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} placeholder="jake@tracerrr.com" autoFocus />
              </div>
              <button className="btn btn-primary" style={{ width: "100%", justifyContent: "center" }} disabled={!email || busy} onClick={send}>{busy ? "Sending…" : "Email me a sign-in link"}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ contacts: Contact[]; companies: Company[] } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && !data) Promise.all([listContacts(), listCompanies()]).then(([contacts, companies]) => setData({ contacts, companies }));
  }, [open, data]);
  useEffect(() => {
    const on = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", on); return () => document.removeEventListener("mousedown", on);
  }, []);
  const n = q.trim().toLowerCase();
  const cs = n && data ? data.contacts.filter(c => `${c.full_name} ${c.email}`.toLowerCase().includes(n)).slice(0, 5) : [];
  const cos = n && data ? data.companies.filter(c => `${c.name} ${c.domain}`.toLowerCase().includes(n)).slice(0, 5) : [];
  const go = (p: string) => { setOpen(false); setQ(""); navigate(p); };

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <input className="crm-search-global" placeholder="Search CRM" value={q}
        onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true); }} />
      {open && n && (
        <div style={{ position: "absolute", top: 40, right: 0, width: 360, background: "#fff", border: "1px solid #cbd6e2", borderRadius: 4, boxShadow: "0 4px 16px rgba(0,0,0,0.15)", zIndex: 40 }}>
          {!data && <div className="muted" style={{ padding: 14 }}>Loading…</div>}
          {data && cs.length + cos.length === 0 && <div className="muted" style={{ padding: 14 }}>No results</div>}
          {cs.length > 0 && <div className="muted" style={{ padding: "10px 14px 4px", fontSize: 11, textTransform: "uppercase" }}>Contacts</div>}
          {cs.map(c => (
            <div key={c.id} onClick={() => go(`/crm/contacts/${c.id}`)} style={{ padding: "8px 14px", cursor: "pointer", display: "flex", gap: 10, alignItems: "center" }}>
              <Avatar name={c.full_name} size={26} /><div><div>{c.full_name}</div><div className="muted" style={{ fontSize: 12 }}>{c.email}</div></div>
            </div>
          ))}
          {cos.length > 0 && <div className="muted" style={{ padding: "10px 14px 4px", fontSize: 11, textTransform: "uppercase" }}>Companies</div>}
          {cos.map(c => (
            <div key={c.id} onClick={() => go(`/crm/companies/${c.id}`)} style={{ padding: "8px 14px", cursor: "pointer", display: "flex", gap: 10, alignItems: "center" }}>
              <Avatar name={c.name} size={26} company /><div><div>{c.name}</div><div className="muted" style={{ fontSize: 12 }}>{c.domain}</div></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Shell({ email }: { email: string }) {
  const [section, id] = useRoute();
  const active = section ?? "contacts";

  let page;
  if (active === "contacts") page = id ? <ContactRecord key={id} id={id} /> : <ContactsIndex />;
  else if (active === "companies") page = id ? <CompanyRecord key={id} id={id} /> : <CompaniesIndex />;
  else if (active === "deals") page = id ? <DealRecord key={id} id={id} /> : <DealsIndex />;
  else if (active === "sequences") page = id ? <SequenceEditor key={id} id={id} /> : <SequencesIndex />;
  else if (active === "tasks") page = <TasksIndex />;
  else if (active === "settings") page = <ConnectedAccounts />;
  else page = <ContactsIndex />;

  return (
    <>
      <div className="crm-nav">
        <span className="crm-logo">TRACERRR</span>
        {NAV.map(n => (
          <button key={n.id} className={`crm-nav-item${active === n.id ? " active" : ""}`} onClick={() => navigate(`/crm/${n.id}`)}>{n.label}</button>
        ))}
        <span className="crm-nav-spacer" />
        <GlobalSearch />
        <button className={`crm-nav-item${active === "settings" ? " active" : ""}`} title="Settings"
          onClick={() => navigate("/crm/settings/accounts")}>⚙ Settings</button>
        <a href="/" style={{ color: "#eaf0f6", fontSize: 13, margin: "0 12px" }}>Dashboard</a>
        <span className="crm-avatar-sm" title={`${email} — click to sign out`} style={{ cursor: "pointer" }}
          onClick={() => { if (confirm("Sign out?")) supabase.auth.signOut(); }}>{email.slice(0, 1).toUpperCase()}</span>
      </div>
      {page}
    </>
  );
}
