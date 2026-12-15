// ============================================================================
// unipile-accounts — connect / list / remove the LinkedIn and Instagram
// accounts the CRM sends from, via Unipile V2.
//
// Actions (POST JSON body, caller must be a signed-in allowed user):
//   { action: "link",   provider: "linkedin" | "instagram", origin }
//       -> { link }  Unipile hosted-login URL. The user logs in there;
//                    credentials never pass through this code.
//   { action: "sync" } -> { accounts }  pulls account list + status from
//                    Unipile into crm_channel_account.
//   { action: "remove", id } -> { ok }  removes the account from Unipile
//                    (irreversible on Unipile's side) and from the CRM.
//
// UNIPILE_API_KEY is read from the function's environment only. It is never
// returned, logged, or included in error messages.
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const UNIPILE_BASE = "https://api.unipile.com/v2";
const PROVIDERS = ["linkedin", "instagram"] as const;
type Provider = typeof PROVIDERS[number];

// Only our own app origins may receive the post-login redirect.
const ORIGIN_OK = /^(https:\/\/tracerrr-app\.vercel\.app|https:\/\/[a-z0-9-]+-tracerrr\.vercel\.app|http:\/\/localhost:\d+)$/;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

async function unipile(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("UNIPILE_API_KEY");
  if (!key) throw new Error("Unipile is not configured on the server");
  const res = await fetch(`${UNIPILE_BASE}${path}`, {
    ...init,
    headers: { "X-API-KEY": key, "Accept": "application/json", "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    // Pass back Unipile's error title/detail only — never request headers.
    const b = body as { title?: string; detail?: string } | null;
    throw new Error(`Unipile ${res.status}: ${b?.title ?? ""} ${b?.detail ?? ""}`.trim());
  }
  return body;
}

// Unipile list responses are wrapped; accept the common shapes.
function itemsOf(body: unknown): Record<string, unknown>[] {
  if (Array.isArray(body)) return body as Record<string, unknown>[];
  const b = body as { items?: unknown[]; data?: unknown[] } | null;
  return (b?.items ?? b?.data ?? []) as Record<string, unknown>[];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // --- caller must be a signed-in allowed user ---
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: allowed, error: allowErr } = await userClient.rpc("is_allowed_user");
  if (allowErr || allowed !== true) return json({ error: "Not allowed" }, 403);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  let body: { action?: string; provider?: string; origin?: string; id?: string };
  try { body = await req.json(); } catch { return json({ error: "Bad JSON" }, 400); }

  try {
    // ---------------- link: start hosted login ----------------
    if (body.action === "link") {
      const provider = body.provider as Provider;
      const origin = (body.origin ?? "").replace(/\/$/, "");
      if (!PROVIDERS.includes(provider)) return json({ error: "Unknown provider" }, 400);
      if (!ORIGIN_OK.test(origin)) return json({ error: "Invalid origin" }, 400);

      // Reconnect an existing account of this provider instead of adding a duplicate.
      const { data: existing } = await admin.from("crm_channel_account")
        .select("unipile_account_id").eq("provider", provider).maybeSingle();

      const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString(); // 30 min
      const redirect_uri = `${origin}/crm/settings/accounts?connected=${provider}`;
      const payload = existing
        ? { account_id: existing.unipile_account_id, expires_on: expires, redirect_uri, state: provider }
        : { providers: [provider], expires_on: expires, redirect_uri, state: provider };

      const out = await unipile("/auth/link", { method: "POST", body: JSON.stringify(payload) }) as { link?: string };
      if (!out?.link) return json({ error: "Unipile did not return a login link" }, 502);
      return json({ link: out.link });
    }

    // ---------------- sync: pull accounts + status ----------------
    if (body.action === "sync") {
      const list = itemsOf(await unipile("/accounts"));
      const now = new Date().toISOString();
      const seen: string[] = [];
      for (const a of list) {
        const provider = String(a.provider ?? a.type ?? "").toLowerCase();
        if (!PROVIDERS.includes(provider as Provider)) continue;
        const id = String(a.id);
        seen.push(id);
        await admin.from("crm_channel_account").upsert({
          provider,
          unipile_account_id: id,
          display_name: (a.name ?? a.username ?? a.display_name ?? null) as string | null,
          status: String(a.status ?? "unknown").toLowerCase(),
          last_synced_at: now,
          updated_at: now,
        }, { onConflict: "unipile_account_id" });
      }
      // Accounts no longer on Unipile are dropped from the CRM.
      const { data: rows } = await admin.from("crm_channel_account").select("id, unipile_account_id");
      const gone = (rows ?? []).filter(r => !seen.includes(r.unipile_account_id)).map(r => r.id);
      if (gone.length) await admin.from("crm_channel_account").delete().in("id", gone);

      const { data: accounts } = await admin.from("crm_channel_account")
        .select("id, provider, display_name, status, connected_at, last_synced_at").order("provider");
      return json({ accounts: accounts ?? [] });
    }

    // ---------------- remove: disconnect an account ----------------
    if (body.action === "remove") {
      const { data: row } = await admin.from("crm_channel_account")
        .select("id, unipile_account_id").eq("id", body.id ?? "").maybeSingle();
      if (!row) return json({ error: "Account not found" }, 404);
      await unipile(`/accounts/${encodeURIComponent(row.unipile_account_id)}`, { method: "DELETE" });
      await admin.from("crm_channel_account").delete().eq("id", row.id);
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
