// ============================================================================
// crm/ConnectedAccounts.tsx — Settings › Connected accounts.
// Connect / reconnect / disconnect the LinkedIn and Instagram accounts the
// CRM sends from. Login happens on Unipile's hosted page; this page only
// starts the flow and shows status from crm_channel_account.
// ============================================================================
import { useCallback, useEffect, useState } from "react";
import { supabase, fmtDateTime } from "./api";
import { useToast } from "./lib";
import { SendingCard } from "./Sequences";

type Provider = "linkedin" | "instagram";
interface ChannelAccount {
  id: string;
  provider: Provider;
  display_name: string | null;
  status: string;
  connected_at: string;
  last_synced_at: string | null;
}

const PROVIDER_META: Record<Provider, { label: string; color: string; icon: string; blurb: string }> = {
  linkedin: {
    label: "LinkedIn", color: "#0a66c2", icon: "in",
    blurb: "Profile visits, connection requests, messages and InMails in sequences. Replies and accepted invites land on the contact's timeline.",
  },
  instagram: {
    label: "Instagram", color: "#d62976", icon: "◎",
    blurb: "Direct messages in sequences. Replies land on the contact's timeline.",
  },
};

async function callAccounts(body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/unipile-accounts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? "",
      Authorization: `Bearer ${session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? `Request failed (${res.status})`);
  return out;
}

function statusPill(status: string) {
  const ok = status === "running" || status === "ok" || status === "connected";
  const bad = ["disconnected", "credentials", "error", "stopped"].includes(status);
  const [color, bg, label] = ok ? ["#00754a", "#e5f8f0", "Connected"]
    : bad ? ["#d94c53", "#fde8e9", "Needs reconnecting"]
    : ["#8a6d1f", "#fef6e4", status === "unknown" ? "Checking…" : status];
  return <span className="pill" style={{ color, background: bg }}>{label}</span>;
}

export default function ConnectedAccounts() {
  const [accounts, setAccounts] = useState<ChannelAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, show] = useToast();

  const loadLocal = useCallback(async () => {
    const { data, error } = await supabase.from("crm_channel_account")
      .select("id, provider, display_name, status, connected_at, last_synced_at").order("provider");
    if (error) setErr(error.message); else setAccounts((data ?? []) as ChannelAccount[]);
  }, []);

  const sync = useCallback(async (quiet = false) => {
    setBusy("sync"); setErr(null);
    try {
      const out = await callAccounts({ action: "sync" });
      setAccounts(out.accounts ?? []);
      if (!quiet) show("Status refreshed");
    } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  }, [show]);

  useEffect(() => {
    let live = true;
    (async () => {
      await loadLocal();
      // Back from Unipile's hosted login: pull the new account in.
      const params = new URLSearchParams(window.location.search);
      const connected = params.get("connected");
      if (connected) {
        window.history.replaceState({}, "", "/crm/settings/accounts");
        if (live) { await sync(true); show(`${PROVIDER_META[connected as Provider]?.label ?? "Account"} connected`); }
      }
      if (live) setLoading(false);
    })();
    return () => { live = false; };
  }, [loadLocal, sync, show]);

  const connect = async (provider: Provider) => {
    setBusy(provider); setErr(null);
    try {
      const out = await callAccounts({ action: "link", provider, origin: window.location.origin });
      window.location.assign(out.link); // Unipile's hosted login page
    } catch (e) { setErr((e as Error).message); setBusy(null); }
  };

  const disconnect = async (a: ChannelAccount) => {
    if (!confirm(`Disconnect ${PROVIDER_META[a.provider].label}${a.display_name ? ` (${a.display_name})` : ""}? Any sequence steps on this channel will pause.`)) return;
    setBusy(a.id); setErr(null);
    try { await callAccounts({ action: "remove", id: a.id }); await loadLocal(); show("Disconnected"); }
    catch (e) { setErr((e as Error).message); }
    setBusy(null);
  };

  return (
    <div className="crm-page" style={{ maxWidth: 960 }}>
      <div className="crm-page-head">
        <h1 className="crm-h1">Connected accounts</h1>
        <button className="btn" disabled={busy !== null} onClick={() => sync()}>
          {busy === "sync" ? "Refreshing…" : "↻ Refresh status"}
        </button>
      </div>
      <p className="muted" style={{ marginTop: -6, marginBottom: 20 }}>
        Accounts the CRM sends sequence steps from. You log in on Unipile's secure page. Tracerrr never sees or stores your passwords.
      </p>
      {err && <div className="err">{err}</div>}

      {(["linkedin", "instagram"] as Provider[]).map(p => {
        const meta = PROVIDER_META[p];
        const acc = accounts.find(a => a.provider === p);
        return (
          <div key={p} className="card">
            <div className="card-body" style={{ display: "flex", gap: 18, alignItems: "flex-start" }}>
              <span style={{ width: 44, height: 44, borderRadius: 8, background: meta.color, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 18, flexShrink: 0 }}>{meta.icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <b style={{ fontSize: 16 }}>{meta.label}</b>
                  {loading ? <span className="muted">…</span> : acc ? statusPill(acc.status) : <span className="pill" style={{ color: "#516f90", background: "#eaf0f6" }}>Not connected</span>}
                </div>
                {acc?.display_name && <div style={{ marginTop: 4 }}>{acc.display_name}</div>}
                <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>{meta.blurb}</div>
                {acc && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Connected {fmtDateTime(acc.connected_at)} · Last checked {fmtDateTime(acc.last_synced_at)}</div>}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {acc ? (
                  <>
                    <button className="btn btn-sm" disabled={busy !== null} onClick={() => connect(p)}>{busy === p ? "Opening…" : "Reconnect"}</button>
                    <button className="btn btn-sm btn-danger" disabled={busy !== null} onClick={() => disconnect(acc)}>Disconnect</button>
                  </>
                ) : (
                  <button className="btn btn-primary btn-sm" disabled={busy !== null || loading} onClick={() => connect(p)}>{busy === p ? "Opening…" : `Connect ${meta.label}`}</button>
                )}
              </div>
            </div>
          </div>
        );
      })}

      <h2 style={{ fontSize: 18, fontWeight: 500, margin: "28px 0 12px" }}>Sequence sending</h2>
      <SendingCard />

      <div className="card">
        <div className="card-body" style={{ display: "flex", gap: 18, alignItems: "flex-start" }}>
          <span style={{ width: 44, height: 44, borderRadius: 8, background: "#516f90", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>✉</span>
          <div style={{ flex: 1 }}>
            <b style={{ fontSize: 16 }}>Email mailboxes</b>
            <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>Warmed-up sending mailboxes via Smartlead. Connected in the next stage.</div>
          </div>
        </div>
      </div>
      {toast}
    </div>
  );
}
