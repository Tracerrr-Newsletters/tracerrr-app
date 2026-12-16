// ============================================================================
// crm/api.ts — types + data layer for the CRM, over the canonical
// company / contact / opportunity tables plus crm_activity and crm_task.
// ============================================================================
import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL ?? "",
  import.meta.env.VITE_SUPABASE_ANON_KEY ?? ""
);

// ---------- types ----------
export type Lifecycle = "lead" | "prospect" | "customer" | "partner" | "disqualified";

export interface Company {
  id: string;
  name: string;
  domain: string | null;
  website: string | null;
  linkedin_url: string | null;
  industry: string | null;
  category: string | null;
  country: string | null;
  hq_city: string | null;
  employee_count: number | null;
  lifecycle_stage: Lifecycle;
  tags: string[];
  notes: string | null;
  source: string | null;
  last_activity_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;
  company_id: string | null;
  full_name: string | null;
  role: string | null;
  email: string | null;
  email_status: string | null;
  phone: string | null;
  linkedin_url: string | null;
  instagram: string | null;
  country: string | null;
  fit: string | null;
  tags: string[];
  notes: string | null;
  source: string | null;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
  company?: { id: string; name: string; domain: string | null } | null;
}

export type DealStage =
  | "lead" | "contacted" | "meeting_booked" | "proposal_sent"
  | "negotiating" | "closed_won" | "closed_lost";

export const DEAL_STAGES: { id: DealStage; label: string; probability: number }[] = [
  { id: "lead",           label: "Lead",            probability: 5 },
  { id: "contacted",      label: "Contacted",       probability: 10 },
  { id: "meeting_booked", label: "Meeting booked",  probability: 25 },
  { id: "proposal_sent",  label: "Proposal sent",   probability: 50 },
  { id: "negotiating",    label: "Negotiating",     probability: 75 },
  { id: "closed_won",     label: "Closed won",      probability: 100 },
  { id: "closed_lost",    label: "Closed lost",     probability: 0 },
];
export const stageLabel = (s: string | null) => DEAL_STAGES.find(d => d.id === s)?.label ?? s ?? "—";

export interface Deal {
  id: string;
  name: string | null;
  company_id: string | null;
  contact_id: string | null;
  stage: DealStage;
  value_gbp: number | null;
  probability_pct: number | null;
  expected_close_date: string | null;
  next_step: string | null;
  next_step_due: string | null;
  notes: string | null;
  closed_at: string | null;
  lost_reason: string | null;
  created_at: string;
  updated_at: string;
  company?: { id: string; name: string } | null;
  contact?: { id: string; full_name: string | null } | null;
}

export type ActivityKind =
  | "note" | "email_out" | "email_in" | "call" | "meeting" | "linkedin" | "stage_change" | "task_done";

export interface Activity {
  id: string;
  company_id: string | null;
  contact_id: string | null;
  opportunity_id: string | null;
  kind: ActivityKind;
  subject: string | null;
  body: string | null;
  occurred_at: string;
  meta: Record<string, unknown> | null;
  created_at: string;
  contact?: { id: string; full_name: string | null } | null;
}

export type TaskKind = "todo" | "email" | "linkedin" | "call";
export interface Task {
  id: string;
  title: string;
  kind: TaskKind;
  due_date: string | null;
  done_at: string | null;
  company_id: string | null;
  contact_id: string | null;
  opportunity_id: string | null;
  created_at: string;
  company?: { id: string; name: string } | null;
  contact?: { id: string; full_name: string | null } | null;
}

// ---------- helpers ----------
function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// ---------- companies ----------
export async function listCompanies(): Promise<(Company & { contact_count: number; deal_count: number })[]> {
  const rows = check(await supabase
    .from("company")
    .select("*, contact(count), opportunity(count)")
    .eq("is_synthetic", false)
    .order("name"));
  type Row = Company & { contact?: { count: number }[]; opportunity?: { count: number }[] };
  return (rows as Row[]).map(({ contact, opportunity, ...r }) => ({
    ...r,
    contact_count: contact?.[0]?.count ?? 0,
    deal_count: opportunity?.[0]?.count ?? 0,
  }));
}
export async function getCompany(id: string): Promise<Company> {
  return check(await supabase.from("company").select("*").eq("id", id).single());
}
export async function createCompany(patch: Partial<Company>): Promise<Company> {
  return check(await supabase.from("company").insert(patch).select("*").single());
}
export async function updateCompany(id: string, patch: Partial<Company>) {
  check(await supabase.from("company").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
}
export async function deleteCompanies(ids: string[]) {
  check(await supabase.from("company").delete().in("id", ids));
}

// ---------- contacts ----------
const CONTACT_SELECT = "*, company:company_id(id, name, domain)";
export async function listContacts(companyId?: string): Promise<Contact[]> {
  let q = supabase.from("contact").select(CONTACT_SELECT).eq("is_synthetic", false);
  if (companyId) q = q.eq("company_id", companyId);
  return check(await q.order("created_at", { ascending: false }));
}
export async function getContact(id: string): Promise<Contact> {
  return check(await supabase.from("contact").select(CONTACT_SELECT).eq("id", id).single());
}
export async function createContact(patch: Partial<Contact>): Promise<Contact> {
  return check(await supabase.from("contact").insert(patch).select(CONTACT_SELECT).single());
}
export async function updateContact(id: string, patch: Partial<Contact>) {
  const { company: _drop, ...rest } = patch;
  void _drop;
  check(await supabase.from("contact").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", id));
}
export async function deleteContacts(ids: string[]) {
  check(await supabase.from("contact").delete().in("id", ids));
}

// ---------- deals ----------
const DEAL_SELECT = "*, company:company_id(id, name), contact:contact_id(id, full_name)";
export async function listDeals(filter?: { companyId?: string; contactId?: string }): Promise<Deal[]> {
  let q = supabase.from("opportunity").select(DEAL_SELECT).eq("is_synthetic", false);
  if (filter?.companyId) q = q.eq("company_id", filter.companyId);
  if (filter?.contactId) q = q.eq("contact_id", filter.contactId);
  return check(await q.order("updated_at", { ascending: false }));
}
export async function getDeal(id: string): Promise<Deal> {
  return check(await supabase.from("opportunity").select(DEAL_SELECT).eq("id", id).single());
}
export async function createDeal(patch: Partial<Deal>): Promise<Deal> {
  const stage = patch.stage ?? "lead";
  const prob = DEAL_STAGES.find(s => s.id === stage)?.probability ?? 0;
  return check(await supabase.from("opportunity")
    .insert({ probability_pct: prob, ...patch, stage })
    .select(DEAL_SELECT).single());
}
export async function updateDeal(id: string, patch: Partial<Deal>, prev?: Deal) {
  const { company: _a, contact: _b, ...rest } = patch;
  void _a; void _b;
  const full: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };
  if (patch.stage && prev && patch.stage !== prev.stage) {
    full.probability_pct = DEAL_STAGES.find(s => s.id === patch.stage)?.probability ?? prev.probability_pct;
    full.closed_at = patch.stage.startsWith("closed_") ? new Date().toISOString() : null;
  }
  check(await supabase.from("opportunity").update(full).eq("id", id));
  if (patch.stage && prev && patch.stage !== prev.stage) {
    await logActivity({
      kind: "stage_change", opportunity_id: id, company_id: prev.company_id, contact_id: prev.contact_id,
      subject: `${prev.name ?? "Deal"} moved to ${stageLabel(patch.stage)}`,
      meta: { from: prev.stage, to: patch.stage },
    });
  }
}
export async function deleteDeals(ids: string[]) {
  check(await supabase.from("opportunity").delete().in("id", ids));
}

// ---------- activities ----------
export async function listActivities(filter: { companyId?: string; contactId?: string; dealId?: string }): Promise<Activity[]> {
  let q = supabase.from("crm_activity").select("*, contact:contact_id(id, full_name)");
  if (filter.companyId) q = q.eq("company_id", filter.companyId);
  if (filter.contactId) q = q.eq("contact_id", filter.contactId);
  if (filter.dealId) q = q.eq("opportunity_id", filter.dealId);
  return check(await q.order("occurred_at", { ascending: false }).limit(200));
}
export async function logActivity(a: Partial<Activity>) {
  const row = check(await supabase.from("crm_activity").insert(a).select("*").single()) as Activity;
  if (a.contact_id && ["email_out", "call", "meeting", "linkedin"].includes(a.kind as string)) {
    await supabase.from("contact").update({ last_contacted_at: a.occurred_at ?? new Date().toISOString() }).eq("id", a.contact_id);
  }
  return row;
}
export async function deleteActivity(id: string) {
  check(await supabase.from("crm_activity").delete().eq("id", id));
}

// ---------- tasks ----------
const TASK_SELECT = "*, company:company_id(id, name), contact:contact_id(id, full_name)";
export async function listTasks(filter?: { companyId?: string; contactId?: string; dealId?: string; open?: boolean }): Promise<Task[]> {
  let q = supabase.from("crm_task").select(TASK_SELECT);
  if (filter?.companyId) q = q.eq("company_id", filter.companyId);
  if (filter?.contactId) q = q.eq("contact_id", filter.contactId);
  if (filter?.dealId) q = q.eq("opportunity_id", filter.dealId);
  if (filter?.open) q = q.is("done_at", null);
  return check(await q.order("due_date", { ascending: true, nullsFirst: false }));
}
export async function createTask(t: Partial<Task>) {
  const { company: _a, contact: _b, ...rest } = t;
  void _a; void _b;
  return check(await supabase.from("crm_task").insert(rest).select(TASK_SELECT).single()) as Task;
}
export async function setTaskDone(task: Task, done: boolean) {
  check(await supabase.from("crm_task").update({ done_at: done ? new Date().toISOString() : null }).eq("id", task.id));
  if (done) {
    await logActivity({
      kind: "task_done", subject: `Task completed: ${task.title}`,
      company_id: task.company_id, contact_id: task.contact_id, opportunity_id: task.opportunity_id,
    });
  }
}
export async function deleteTasks(ids: string[]) {
  check(await supabase.from("crm_task").delete().in("id", ids));
}

// ---------- formatting ----------
export const fmtMoney = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(n);
export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
export const fmtDateTime = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const initials = (s: string | null | undefined) =>
  (s ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join("") || "?";
