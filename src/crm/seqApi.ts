// ============================================================================
// crm/seqApi.ts — types + data layer for sequences, steps, enrollments,
// sending settings, and calls to the sequence-runner function.
// ============================================================================
import { supabase } from "./api";

export type StepKind = "email" | "linkedin_visit" | "linkedin_invite" | "linkedin_message" | "instagram_dm" | "task";
export type SeqStatus = "draft" | "active" | "paused" | "archived";
export type EnrollStatus = "active" | "paused" | "replied" | "finished" | "failed" | "stopped";

export const STEP_META: Record<StepKind, { label: string; icon: string; color: string; channel: string; hint: string }> = {
  email:            { label: "Email",                   icon: "✉",  color: "#00a4bd", channel: "Email",     hint: "Sends from your warmed mailboxes (connected in the Smartlead stage; until then this step pauses the contact)." },
  linkedin_visit:   { label: "LinkedIn: view profile",  icon: "👁", color: "#0a66c2", channel: "LinkedIn",  hint: "Views their profile so they see you in 'Who viewed your profile'." },
  linkedin_invite:  { label: "LinkedIn: connect",       icon: "in", color: "#0a66c2", channel: "LinkedIn",  hint: "Connection request with an optional note (300 characters max)." },
  linkedin_message: { label: "LinkedIn: message",       icon: "in", color: "#0a66c2", channel: "LinkedIn",  hint: "Message once connected. If they haven't accepted yet, retries daily for up to 7 days, then skips." },
  instagram_dm:     { label: "Instagram: DM",           icon: "◎",  color: "#d62976", channel: "Instagram", hint: "Direct message to their Instagram handle." },
  task:             { label: "Task",                    icon: "☑",  color: "#516f90", channel: "Task",      hint: "Creates a task for you (e.g. call, comment on a post)." },
};

export interface Sequence {
  id: string; name: string; status: SeqStatus;
  settings: { days: number[]; start_hour: number; end_hour: number; timezone: string; stop_on_reply: boolean };
  created_at: string; updated_at: string;
}
export interface Step {
  id?: string; sequence_id?: string; position: number; kind: StepKind;
  delay_days: number; subject: string | null; body: string | null;
}
export interface Enrollment {
  id: string; sequence_id: string; contact_id: string; status: EnrollStatus;
  current_position: number; next_run_at: string; attempts: number; last_error: string | null;
  enrolled_at: string; finished_at: string | null;
  contact?: { id: string; full_name: string | null; email: string | null; linkedin_url: string | null; instagram: string | null; tags: string[]; company: { name: string } | null } | null;
  sequence?: { id: string; name: string } | null;
}
export interface StepRun {
  id: string; enrollment_id: string; kind: string; channel: string | null; status: string; detail: string | null; ran_at: string;
}
export interface SendSettings {
  id: number; sending_enabled: boolean; paused_reason: string | null;
  limits: Record<string, number>; updated_at: string;
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// ---------- sequences ----------
export async function listSequences(): Promise<(Sequence & { step_count: number; counts: Record<string, number> })[]> {
  const seqs = check(await supabase.from("crm_sequence").select("*, crm_sequence_step(count)").neq("status", "archived").order("created_at", { ascending: false })) as (Sequence & { crm_sequence_step: { count: number }[] })[];
  const enr = check(await supabase.from("crm_enrollment").select("sequence_id, status")) as { sequence_id: string; status: string }[];
  return seqs.map(({ crm_sequence_step, ...s }) => {
    const counts: Record<string, number> = { total: 0 };
    for (const e of enr) if (e.sequence_id === s.id) { counts.total++; counts[e.status] = (counts[e.status] ?? 0) + 1; }
    return { ...s, step_count: crm_sequence_step?.[0]?.count ?? 0, counts };
  });
}
export async function getSequence(id: string): Promise<Sequence> {
  return check(await supabase.from("crm_sequence").select("*").eq("id", id).single());
}
export async function createSequence(name: string): Promise<Sequence> {
  return check(await supabase.from("crm_sequence").insert({ name }).select("*").single());
}
export async function updateSequence(id: string, patch: Partial<Sequence>) {
  check(await supabase.from("crm_sequence").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
}

// ---------- steps ----------
export async function listSteps(sequenceId: string): Promise<Step[]> {
  return check(await supabase.from("crm_sequence_step").select("*").eq("sequence_id", sequenceId).order("position"));
}
/** Replace all steps of a sequence with the given ordered list. */
export async function saveSteps(sequenceId: string, steps: Step[]) {
  check(await supabase.from("crm_sequence_step").delete().eq("sequence_id", sequenceId));
  if (!steps.length) return;
  check(await supabase.from("crm_sequence_step").insert(steps.map((s, i) => ({
    sequence_id: sequenceId, position: i + 1, kind: s.kind,
    delay_days: Number(s.delay_days) || 0, subject: s.subject || null, body: s.body || null,
  }))));
}

// ---------- enrollments ----------
const ENR_SELECT = "*, contact:contact_id(id, full_name, email, linkedin_url, instagram, tags, company:company_id(name)), sequence:sequence_id(id, name)";
export async function listEnrollments(filter: { sequenceId?: string; contactId?: string }): Promise<Enrollment[]> {
  let q = supabase.from("crm_enrollment").select(ENR_SELECT);
  if (filter.sequenceId) q = q.eq("sequence_id", filter.sequenceId);
  if (filter.contactId) q = q.eq("contact_id", filter.contactId);
  return check(await q.order("enrolled_at", { ascending: false }));
}
export async function enrollContacts(sequenceId: string, contactIds: string[]) {
  if (!contactIds.length) return 0;
  const rows = contactIds.map(contact_id => ({ sequence_id: sequenceId, contact_id }));
  const res = check(await supabase.from("crm_enrollment").upsert(rows, { onConflict: "sequence_id,contact_id", ignoreDuplicates: true }).select("id")) as { id: string }[];
  return res.length;
}
export async function setEnrollmentStatus(ids: string[], status: EnrollStatus) {
  const patch: Record<string, unknown> = { status };
  if (status === "active") { patch.next_run_at = new Date().toISOString(); patch.last_error = null; }
  if (status === "stopped") patch.finished_at = new Date().toISOString();
  check(await supabase.from("crm_enrollment").update(patch).in("id", ids));
}
export async function removeEnrollments(ids: string[]) {
  check(await supabase.from("crm_enrollment").delete().in("id", ids));
}
export async function listStepRuns(enrollmentIds: string[]): Promise<StepRun[]> {
  if (!enrollmentIds.length) return [];
  return check(await supabase.from("crm_step_run").select("*").in("enrollment_id", enrollmentIds).order("ran_at", { ascending: false }).limit(500));
}

// ---------- sending settings ----------
export async function getSendSettings(): Promise<SendSettings> {
  return check(await supabase.from("crm_send_settings").select("*").eq("id", 1).single());
}
export async function updateSendSettings(patch: Partial<SendSettings>) {
  check(await supabase.from("crm_send_settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1));
}

// ---------- runner ----------
async function callRunner(body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sequence-runner`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "",
      Authorization: `Bearer ${session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? `Runner failed (${res.status})`);
  return out as { results?: { outcome: string; detail?: string }[]; skipped?: string; due?: number };
}
export const runNow = () => callRunner({ action: "run" });
export const runTest = (enrollmentId: string) => callRunner({ action: "test", enrollment_id: enrollmentId });

// ---------- templates ----------
export const TOKENS = ["first_name", "last_name", "full_name", "company", "title"];
export function preview(text: string | null, c: { full_name?: string | null; role?: string | null; company?: { name: string } | null }) {
  const parts = (c.full_name ?? "").split(/\s+/);
  const vars: Record<string, string> = {
    first_name: parts[0] ?? "", last_name: parts.slice(1).join(" "), full_name: c.full_name ?? "",
    company: c.company?.name ?? "", title: c.role ?? "",
  };
  return (text ?? "").replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? "");
}
