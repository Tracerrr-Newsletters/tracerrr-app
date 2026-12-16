// ============================================================================
// sequence-runner — executes due CRM sequence steps via Unipile.
//
// Calls (POST JSON):
//   { action: "run" }                 run due steps (respects master switch,
//                                     sending windows and daily limits)
//   { action: "test", enrollment_id } run that enrollment's current step now,
//                                     ignoring the switch and window, ONLY if
//                                     the contact is tagged "test".
//
// Auth: a signed-in allowed user (JWT), or the scheduler with header
//   x-cron-secret matching env CRM_CRON_SECRET (not configured yet).
//
// Safety:
//   - Nothing sends while crm_send_settings.sending_enabled = false (except "test").
//   - Daily caps per action (LinkedIn invites/messages/visits, Instagram DMs).
//   - At most `actions_per_run` actions per call, with random gaps between.
//   - Any Unipile 429 or restriction-type error switches sending OFF and
//     records why; a task is created for the user.
//   - Before each step, open LinkedIn/Instagram chats are checked for a reply;
//     a reply stops the sequence for that contact (stop_on_reply).
// UNIPILE_API_KEY is read from the environment only; never returned or logged.
// ============================================================================
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const UNIPILE = "https://api.unipile.com/v2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

class UnipileError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

async function unipile(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("UNIPILE_API_KEY");
  if (!key) throw new UnipileError(0, "Unipile is not configured on the server");
  const res = await fetch(`${UNIPILE}${path}`, {
    ...init,
    headers: { "X-API-KEY": key, Accept: "application/json", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) throw new UnipileError(res.status, `Unipile ${res.status}: ${body?.title ?? ""} ${body?.detail ?? ""}`.trim());
  return body;
}

// Errors that mean "the platform is pushing back": stop everything.
function isRestriction(e: unknown) {
  if (!(e instanceof UnipileError)) return false;
  return e.status === 429 || /restrict|limit|too many|checkpoint|captcha|blocked|suspend/i.test(e.message);
}
// Errors that mean "not connected yet" for a LinkedIn message: retry later.
function isNotConnected(e: unknown) {
  return e instanceof UnipileError && /relation|connect|not.*first|recipient|cannot start|forbidden/i.test(e.message);
}

function render(tpl: string | null, c: any) {
  const first = (c.full_name ?? "").split(/\s+/)[0] ?? "";
  const last = (c.full_name ?? "").split(/\s+/).slice(1).join(" ");
  const vars: Record<string, string> = {
    first_name: first, last_name: last, full_name: c.full_name ?? "",
    company: c.company?.name ?? "", title: c.role ?? "",
  };
  return (tpl ?? "").replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => vars[k] ?? "");
}

function linkedinIdentifier(url: string | null) {
  if (!url) return null;
  const m = url.match(/linkedin\.com\/in\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]) : null;
}
function instagramHandle(v: string | null) {
  if (!v) return null;
  const m = v.match(/instagram\.com\/([^/?#]+)/i);
  return (m ? m[1] : v).replace(/^@/, "").trim() || null;
}

function inWindow(settings: any, now = new Date()) {
  const tz = settings?.timezone ?? "Europe/London";
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "numeric", hour12: false }).formatToParts(now);
  const wd = parts.find(p => p.type === "weekday")?.value ?? "Mon";
  const hour = Number(parts.find(p => p.type === "hour")?.value ?? 0);
  const dayNum = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[wd as "Mon"] ?? 1;
  const days: number[] = settings?.days ?? [1, 2, 3, 4, 5];
  return days.includes(dayNum) && hour >= (settings?.start_hour ?? 9) && hour < (settings?.end_hour ?? 17);
}

type Ctx = { db: SupabaseClient; accounts: Record<string, string>; limits: any; counts: Record<string, number> };

async function sentToday(db: SupabaseClient, kind: string) {
  const since = new Date(); since.setUTCHours(0, 0, 0, 0);
  const { count } = await db.from("crm_step_run").select("id", { count: "exact", head: true })
    .eq("kind", kind).eq("status", "sent").gte("ran_at", since.toISOString());
  return count ?? 0;
}

async function logRun(db: SupabaseClient, enr: any, step: any, channel: string, status: string, detail: string | null, external_id: string | null = null) {
  await db.from("crm_step_run").insert({ enrollment_id: enr.id, step_id: step?.id ?? null, kind: step?.kind ?? "check", channel, status, detail, external_id });
}

async function logActivity(db: SupabaseClient, contact: any, kind: string, subject: string, body: string | null) {
  await db.from("crm_activity").insert({ kind, subject, body, contact_id: contact.id, company_id: contact.company_id });
  await db.from("contact").update({ last_contacted_at: new Date().toISOString() }).eq("id", contact.id);
}

// ---- reply check: any inbound message in chats we opened since enrollment ----
async function checkReplies(ctx: Ctx, enr: any, contact: any): Promise<boolean> {
  const chats: [string, string | null][] = [["linkedin", enr.linkedin_chat_id], ["instagram", enr.instagram_chat_id]];
  for (const [channel, chatId] of chats) {
    const acc = ctx.accounts[channel];
    if (!chatId || !acc) continue;
    let msgs: any;
    try { msgs = await unipile(`/${acc}/chats/${encodeURIComponent(chatId)}/messages?limit=20`); } catch { continue; }
    const items: any[] = Array.isArray(msgs) ? msgs : (msgs?.items ?? msgs?.data ?? []);
    // Count a message as a reply only when it is clearly from the other person:
    // an explicit "not sent by me" flag, or a sender id equal to the recipient's id.
    const theirId = channel === "linkedin" ? enr.linkedin_user_id : enr.instagram_user_id;
    const inbound = items.find(m => {
      const explicitInbound = m.is_sender === false || m.is_sender === 0 || m.from_me === false;
      const senderId = m.sender_id ?? m.sender?.id ?? m.sender?.provider_id ?? m.sender_attendee_id ?? null;
      const fromThem = explicitInbound || (!!theirId && !!senderId && String(senderId) === String(theirId));
      const at = new Date(m.timestamp ?? m.created_at ?? m.date ?? 0).getTime();
      return fromThem && at > new Date(enr.enrolled_at).getTime();
    });
    if (inbound) {
      const text = inbound.text ?? inbound.body ?? "";
      await logActivity(ctx.db, contact, channel, `Reply on ${channel === "linkedin" ? "LinkedIn" : "Instagram"}`, text);
      await ctx.db.from("crm_enrollment").update({ status: "replied", finished_at: new Date().toISOString(), last_error: null }).eq("id", enr.id);
      await ctx.db.from("crm_task").insert({
        title: `Reply to ${contact.full_name ?? "contact"} (${channel === "linkedin" ? "LinkedIn" : "Instagram"})`,
        kind: channel === "linkedin" ? "linkedin" : "todo", due_date: new Date().toISOString().slice(0, 10),
        contact_id: contact.id, company_id: contact.company_id,
      });
      return true;
    }
  }
  return false;
}

async function resolveLinkedIn(ctx: Ctx, enr: any, contact: any) {
  if (enr.linkedin_user_id) return { id: enr.linkedin_user_id, profile: null };
  const ident = linkedinIdentifier(contact.linkedin_url);
  if (!ident) throw new Error("Contact has no LinkedIn profile URL");
  const p = await unipile(`/${ctx.accounts.linkedin}/users/${encodeURIComponent(ident)}`);
  const id = p?.id ?? p?.provider_id;
  if (!id) throw new Error("Could not resolve LinkedIn profile");
  await ctx.db.from("crm_enrollment").update({ linkedin_user_id: id }).eq("id", enr.id);
  enr.linkedin_user_id = id;
  return { id, profile: p };
}

// ---- execute one step; returns "advance" | "retry" | "pause" ----
async function runStep(ctx: Ctx, enr: any, step: any, contact: any): Promise<{ result: "advance" | "retry" | "defer" | "pause"; detail: string }> {
  const text = render(step.body, contact);
  const limitKey = step.kind;
  const cap = ctx.limits?.[limitKey];
  if (cap != null) {
    ctx.counts[limitKey] ??= await sentToday(ctx.db, limitKey);
    if (ctx.counts[limitKey] >= cap) return { result: "defer", detail: `Daily limit reached (${cap}); continues tomorrow` };
  }

  switch (step.kind) {
    case "task": {
      await ctx.db.from("crm_task").insert({
        title: text || "Sequence task", kind: "todo", due_date: new Date().toISOString().slice(0, 10),
        contact_id: contact.id, company_id: contact.company_id,
      });
      await logRun(ctx.db, enr, step, "task", "sent", "Task created");
      return { result: "advance", detail: "Task created" };
    }
    case "email": {
      await logRun(ctx.db, enr, step, "email", "waiting", "Email sending is not connected yet");
      return { result: "pause", detail: "Email sending is not connected yet (Smartlead stage)" };
    }
    case "linkedin_visit": {
      if (!ctx.accounts.linkedin) return { result: "pause", detail: "LinkedIn is not connected" };
      const ident = linkedinIdentifier(contact.linkedin_url);
      if (!ident) { await logRun(ctx.db, enr, step, "linkedin", "skipped", "No LinkedIn URL"); return { result: "advance", detail: "Skipped: no LinkedIn URL" }; }
      const p = await unipile(`/${ctx.accounts.linkedin}/users/${encodeURIComponent(ident)}`);
      const id = p?.id ?? p?.provider_id;
      if (id && !enr.linkedin_user_id) { await ctx.db.from("crm_enrollment").update({ linkedin_user_id: id }).eq("id", enr.id); enr.linkedin_user_id = id; }
      if (p?.notify_visit_token) await unipile(`/${ctx.accounts.linkedin}/users/visit-profile?token=${encodeURIComponent(p.notify_visit_token)}`, { method: "POST" });
      ctx.counts[limitKey] = (ctx.counts[limitKey] ?? 0) + 1;
      await logRun(ctx.db, enr, step, "linkedin", "sent", "Profile viewed");
      return { result: "advance", detail: "Profile viewed" };
    }
    case "linkedin_invite": {
      if (!ctx.accounts.linkedin) return { result: "pause", detail: "LinkedIn is not connected" };
      const { id } = await resolveLinkedIn(ctx, enr, contact);
      const note = text.slice(0, 300);
      await unipile(`/${ctx.accounts.linkedin}/users/me/relation-requests`, {
        method: "POST", body: JSON.stringify(note ? { user_id: id, message: note } : { user_id: id }),
      });
      ctx.counts[limitKey] = (ctx.counts[limitKey] ?? 0) + 1;
      await logRun(ctx.db, enr, step, "linkedin", "sent", "Connection request sent");
      await logActivity(ctx.db, contact, "linkedin", "LinkedIn connection request sent", note || null);
      return { result: "advance", detail: "Connection request sent" };
    }
    case "linkedin_message": {
      if (!ctx.accounts.linkedin) return { result: "pause", detail: "LinkedIn is not connected" };
      if (!text) return { result: "pause", detail: "Message step has no text" };
      const acc = ctx.accounts.linkedin;
      try {
        if (enr.linkedin_chat_id) {
          await unipile(`/${acc}/chats/${encodeURIComponent(enr.linkedin_chat_id)}/messages/send`, { method: "POST", body: JSON.stringify({ text }) });
        } else {
          const { id } = await resolveLinkedIn(ctx, enr, contact);
          const out = await unipile(`/${acc}/inboxes/CLASSIC_PRIMARY/chats/send`, { method: "POST", body: JSON.stringify({ users_ids: id, text }) });
          const chatId = out?.chat_id ?? out?.id ?? null;
          if (chatId) { await ctx.db.from("crm_enrollment").update({ linkedin_chat_id: chatId }).eq("id", enr.id); enr.linkedin_chat_id = chatId; }
        }
      } catch (e) {
        if (!isRestriction(e) && isNotConnected(e)) return { result: "retry", detail: "Not connected yet; will retry tomorrow" };
        throw e;
      }
      ctx.counts[limitKey] = (ctx.counts[limitKey] ?? 0) + 1;
      await logRun(ctx.db, enr, step, "linkedin", "sent", "LinkedIn message sent");
      await logActivity(ctx.db, contact, "linkedin", "LinkedIn message sent", text);
      return { result: "advance", detail: "LinkedIn message sent" };
    }
    case "instagram_dm": {
      if (!ctx.accounts.instagram) return { result: "pause", detail: "Instagram is not connected" };
      if (!text) return { result: "pause", detail: "DM step has no text" };
      const acc = ctx.accounts.instagram;
      if (enr.instagram_chat_id) {
        await unipile(`/${acc}/chats/${encodeURIComponent(enr.instagram_chat_id)}/messages/send`, { method: "POST", body: JSON.stringify({ text }) });
      } else {
        const handle = instagramHandle(contact.instagram);
        if (!handle) { await logRun(ctx.db, enr, step, "instagram", "skipped", "No Instagram handle"); return { result: "advance", detail: "Skipped: no Instagram handle" }; }
        let uid = enr.instagram_user_id;
        if (!uid) {
          const p = await unipile(`/${acc}/users/${encodeURIComponent(handle)}`);
          uid = p?.messaging_identifier ?? p?.specifics?.instagram?.messaging_identifier ?? p?.provider_messaging_id ?? null;
          if (!uid) throw new Error("Could not resolve Instagram messaging id");
          await ctx.db.from("crm_enrollment").update({ instagram_user_id: uid }).eq("id", enr.id);
        }
        const out = await unipile(`/${acc}/chats/send`, { method: "POST", body: JSON.stringify({ users_ids: uid, text }) });
        const chatId = out?.chat_id ?? out?.id ?? uid;
        await ctx.db.from("crm_enrollment").update({ instagram_chat_id: chatId }).eq("id", enr.id);
        enr.instagram_chat_id = chatId;
      }
      ctx.counts[limitKey] = (ctx.counts[limitKey] ?? 0) + 1;
      await logRun(ctx.db, enr, step, "instagram", "sent", "Instagram DM sent");
      await logActivity(ctx.db, contact, "instagram", "Instagram DM sent", text);
      return { result: "advance", detail: "Instagram DM sent" };
    }
  }
  return { result: "pause", detail: `Unknown step type ${step.kind}` };
}

async function processEnrollment(ctx: Ctx, enr: any) {
  const db = ctx.db;
  const { data: contact } = await db.from("contact").select("*, company:company_id(id, name)").eq("id", enr.contact_id).single();
  const { data: steps } = await db.from("crm_sequence_step").select("*").eq("sequence_id", enr.sequence_id).order("position");
  const step = (steps ?? []).find((s: any) => s.position === enr.current_position);

  if (enr.sequence?.settings?.stop_on_reply !== false && await checkReplies(ctx, enr, contact)) {
    return { enrollment: enr.id, outcome: "replied" };
  }
  if (!step) {
    await db.from("crm_enrollment").update({ status: "finished", finished_at: new Date().toISOString() }).eq("id", enr.id);
    return { enrollment: enr.id, outcome: "finished" };
  }

  try {
    const { result, detail } = await runStep(ctx, enr, step, contact);
    if (result === "advance") {
      const next = (steps ?? []).find((s: any) => s.position > step.position);
      if (!next) {
        await db.from("crm_enrollment").update({ status: "finished", finished_at: new Date().toISOString(), current_position: step.position + 1, attempts: 0, last_error: null }).eq("id", enr.id);
      } else {
        const jitterMin = Math.floor(Math.random() * 90);
        const at = new Date(Date.now() + Number(next.delay_days) * 86400000 + jitterMin * 60000);
        await db.from("crm_enrollment").update({ current_position: next.position, next_run_at: at.toISOString(), attempts: 0, last_error: null }).eq("id", enr.id);
      }
    } else if (result === "defer") {
      // Daily cap hit: try again tomorrow without counting it as a failed attempt.
      await db.from("crm_enrollment").update({ next_run_at: new Date(Date.now() + 86400000).toISOString(), last_error: detail }).eq("id", enr.id);
    } else if (result === "retry") {
      const attempts = (enr.attempts ?? 0) + 1;
      if (attempts > 7) {
        await logRun(db, enr, step, step.kind.split("_")[0], "skipped", `${detail} — gave up after 7 tries`);
        const next = (steps ?? []).find((s: any) => s.position > step.position);
        await db.from("crm_enrollment").update(next
          ? { current_position: next.position, next_run_at: new Date().toISOString(), attempts: 0, last_error: `Skipped step ${step.position}: ${detail}` }
          : { status: "finished", finished_at: new Date().toISOString(), last_error: `Skipped step ${step.position}: ${detail}` }).eq("id", enr.id);
      } else {
        await db.from("crm_enrollment").update({ attempts, next_run_at: new Date(Date.now() + 86400000).toISOString(), last_error: detail }).eq("id", enr.id);
      }
    } else {
      await db.from("crm_enrollment").update({ status: "paused", last_error: detail }).eq("id", enr.id);
    }
    return { enrollment: enr.id, outcome: result, detail };
  } catch (e) {
    const msg = (e as Error).message;
    await logRun(db, enr, step, step.kind.split("_")[0], "failed", msg);
    if (isRestriction(e)) {
      await db.from("crm_send_settings").update({ sending_enabled: false, paused_reason: `Auto-paused: ${msg}`, updated_at: new Date().toISOString() }).eq("id", 1);
      await db.from("crm_task").insert({ title: `Sequences auto-paused: ${msg}`.slice(0, 200), kind: "todo", due_date: new Date().toISOString().slice(0, 10) });
      await db.from("crm_enrollment").update({ last_error: msg }).eq("id", enr.id);
      return { enrollment: enr.id, outcome: "auto-paused", detail: msg, stop: true };
    }
    await db.from("crm_enrollment").update({ status: "failed", last_error: msg }).eq("id", enr.id);
    return { enrollment: enr.id, outcome: "failed", detail: msg };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // --- auth: allowed user, or scheduler secret ---
  const cronSecret = Deno.env.get("CRM_CRON_SECRET");
  const fromCron = !!cronSecret && req.headers.get("x-cron-secret") === cronSecret;
  if (!fromCron) {
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false },
    });
    const { data: allowed } = await userClient.rpc("is_allowed_user");
    if (allowed !== true) return json({ error: "Not allowed" }, 403);
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  let body: { action?: string; enrollment_id?: string };
  try { body = await req.json(); } catch { body = {}; }

  const { data: settings } = await db.from("crm_send_settings").select("*").eq("id", 1).single();
  const { data: accs } = await db.from("crm_channel_account").select("provider, unipile_account_id, status");
  const accounts: Record<string, string> = {};
  for (const a of accs ?? []) if (a.status === "running" || a.status === "ok") accounts[a.provider] = a.unipile_account_id;
  const ctx: Ctx = { db, accounts, limits: settings?.limits ?? {}, counts: {} };

  // ---------------- test: one enrollment, test contacts only ----------------
  if (body.action === "test") {
    const { data: enr } = await db.from("crm_enrollment").select("*, sequence:sequence_id(settings, status)").eq("id", body.enrollment_id ?? "").maybeSingle();
    if (!enr) return json({ error: "Enrollment not found" }, 404);
    const { data: c } = await db.from("contact").select("tags").eq("id", enr.contact_id).single();
    if (!(c?.tags ?? []).includes("test")) return json({ error: "Test runs are only allowed for contacts tagged 'test'" }, 400);
    if (enr.status !== "active") return json({ error: `Enrollment is ${enr.status}` }, 400);
    return json({ results: [await processEnrollment(ctx, enr)] });
  }

  // ---------------- run: due steps ----------------
  if (body.action === "run") {
    if (!settings?.sending_enabled) return json({ skipped: "Sending is switched off", results: [] });
    const { data: due } = await db.from("crm_enrollment")
      .select("*, sequence:sequence_id(settings, status)")
      .eq("status", "active").lte("next_run_at", new Date().toISOString())
      .order("next_run_at").limit(50);
    const runnable = (due ?? []).filter((e: any) => e.sequence?.status === "active" && inWindow(e.sequence?.settings));
    const max = Number(ctx.limits.actions_per_run ?? 3);
    const results: unknown[] = [];
    for (const enr of runnable.slice(0, max)) {
      if (results.length) {
        const min = Number(ctx.limits.min_gap_seconds ?? 20), maxGap = Number(ctx.limits.max_gap_seconds ?? 60);
        await sleep((min + Math.random() * (maxGap - min)) * 1000);
      }
      const r = await processEnrollment(ctx, enr) as any;
      results.push(r);
      if (r.stop) break;
    }
    return json({ results, due: runnable.length });
  }

  return json({ error: "Unknown action" }, 400);
});
