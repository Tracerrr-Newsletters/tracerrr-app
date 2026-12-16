// ============================================================================
// crm/ObjectIndex.tsx — generic index page: saved-view tabs, search, filter,
// sortable columns, row checkboxes with bulk actions, and pagination.
// ============================================================================
import { useMemo, useState, type ReactNode } from "react";

export interface Column<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number | null;
}
export interface View<T> { id: string; label: string; filter: (row: T) => boolean }

export default function ObjectIndex<T extends { id: string }>({
  title, rows, columns, views, searchText, onRowClick, createLabel, onCreate, onBulkDelete, extraToolbar, extraFilter, loading,
}: {
  title: string;
  rows: T[];
  columns: Column<T>[];
  views: View<T>[];
  searchText: (row: T) => string;
  onRowClick?: (row: T) => void;
  createLabel: string;
  onCreate: () => void;
  onBulkDelete?: (ids: string[]) => Promise<void>;
  extraToolbar?: ReactNode;
  /** Extra filter applied on top of the selected view (e.g. toolbar dropdowns). */
  extraFilter?: (row: T) => boolean;
  loading?: boolean;
}) {
  const [viewId, setViewId] = useState(views[0]?.id);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(25);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const view = views.find(v => v.id === viewId) ?? views[0];
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter(r => (view ? view.filter(r) : true) && (!extraFilter || extraFilter(r)) && (!needle || searchText(r).toLowerCase().includes(needle)));
    if (sort) {
      const col = columns.find(c => c.key === sort.key);
      if (col?.sortValue) {
        out = [...out].sort((a, b) => {
          const av = col.sortValue!(a), bv = col.sortValue!(b);
          if (av == null && bv == null) return 0;
          if (av == null) return 1;
          if (bv == null) return -1;
          return (av < bv ? -1 : av > bv ? 1 : 0) * sort.dir;
        });
      }
    }
    return out;
  }, [rows, view, q, sort, columns, searchText, extraFilter]);

  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const pageRows = filtered.slice(page * perPage, page * perPage + perPage);
  const allOnPage = pageRows.length > 0 && pageRows.every(r => sel.has(r.id));

  const toggleAll = () => {
    const next = new Set(sel);
    if (allOnPage) pageRows.forEach(r => next.delete(r.id)); else pageRows.forEach(r => next.add(r.id));
    setSel(next);
  };
  const toggle = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); };

  return (
    <div className="crm-page">
      <div className="crm-page-head">
        <h1 className="crm-h1">{title} <small>{filtered.length} record{filtered.length === 1 ? "" : "s"}</small></h1>
        <button className="btn btn-primary" onClick={onCreate}>{createLabel}</button>
      </div>

      <div className="crm-views">
        {views.map(v => (
          <button key={v.id} className={`crm-view-tab${v.id === view?.id ? " active" : ""}`}
            onClick={() => { setViewId(v.id); setPage(0); setSel(new Set()); }}>
            {v.label} <span className="muted">({rows.filter(r => v.filter(r) && (!extraFilter || extraFilter(r))).length})</span>
          </button>
        ))}
      </div>
      <div className="crm-toolbar">
        <input className="crm-input" style={{ width: 280 }} placeholder={`Search name, email, company…`}
          value={q} onChange={e => { setQ(e.target.value); setPage(0); }} />
        {extraToolbar}
      </div>
      {sel.size > 0 && (
        <div className="crm-bulkbar">
          <b>{sel.size} selected</b>
          {onBulkDelete && (
            <button className="btn-link" style={{ color: "#d94c53" }} onClick={async () => {
              if (!confirm(`Delete ${sel.size} record(s)? This can't be undone.`)) return;
              await onBulkDelete([...sel]); setSel(new Set());
            }}>Delete</button>
          )}
          <button className="btn-link" onClick={() => setSel(new Set())}>Clear selection</button>
        </div>
      )}
      <div className="crm-table-wrap">
        <table className="crm-table">
          <thead>
            <tr>
              <th className="chk"><input type="checkbox" checked={allOnPage} onChange={toggleAll} /></th>
              {columns.map(c => (
                <th key={c.key} onClick={() => c.sortValue && setSort(s => s?.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: 1 })}>
                  {c.label}{sort?.key === c.key ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={columns.length + 1} className="muted" style={{ textAlign: "center", padding: 40 }}>Loading…</td></tr>}
            {!loading && pageRows.length === 0 && (
              <tr><td colSpan={columns.length + 1} className="muted" style={{ textAlign: "center", padding: 40 }}>No records match this view.</td></tr>
            )}
            {pageRows.map(r => (
              <tr key={r.id} style={{ cursor: onRowClick ? "pointer" : undefined }} onClick={() => onRowClick?.(r)}>
                <td className="chk" onClick={e => e.stopPropagation()}><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                {columns.map(c => <td key={c.key}>{c.render(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="crm-pager">
        <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>‹ Prev</button>
        <span>Page {page + 1} of {pages}</span>
        <button className="btn btn-sm" disabled={page >= pages - 1} onClick={() => setPage(p => p + 1)}>Next ›</button>
        <select className="crm-input" style={{ padding: "4px 8px", marginLeft: 16 }} value={perPage}
          onChange={e => { setPerPage(Number(e.target.value)); setPage(0); }}>
          {[25, 50, 100].map(n => <option key={n} value={n}>{n} per page</option>)}
        </select>
      </div>
    </div>
  );
}
