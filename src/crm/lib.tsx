// crm/lib.tsx — client-side router helpers and toast hook.
import { useEffect, useState, type ReactNode } from "react";

// ---------- router ----------
export function navigate(path: string) {
  if (window.location.pathname !== path) window.history.pushState({}, "", path);
  window.dispatchEvent(new Event("crm:navigate"));
}
export function useRoute(): string[] {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener("popstate", on);
    window.addEventListener("crm:navigate", on);
    return () => { window.removeEventListener("popstate", on); window.removeEventListener("crm:navigate", on); };
  }, []);
  return path.replace(/^\/crm\/?/, "").split("/").filter(Boolean);
}
// ---------- toast ----------
export function useToast(): [ReactNode, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 2600); return () => clearTimeout(t); }, [msg]);
  return [msg ? <div className="toast">{msg}</div> : null, setMsg];
}
