// ============================================================================
// crm/styles.tsx — CRM look: light canvas, dark top nav, dense tables, record
// pages with left "About" sidebar, centre timeline and right associations.
// Tracerrr branding (logo + lime accent) instead of any third-party branding.
// ============================================================================
import { C } from "./theme";

export function CrmStyles() {
  return <style>{CSS}</style>;
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Lexend+Deca:wght@300;400;500;600&family=Bebas+Neue&display=swap');
.crm-root, .crm-root * { box-sizing: border-box; }
.crm-root div, .crm-root span, .crm-root p, .crm-root td, .crm-root th, .crm-root label, .crm-root h1, .crm-root h2 { font-family: inherit; }
.crm-root { font-family: 'Lexend Deca', system-ui, sans-serif; font-size: 14px; color: ${C.text}; background: ${C.canvas}; min-height: 100vh; }
.crm-root a { color: ${C.link}; text-decoration: none; cursor: pointer; }
.crm-root a:hover { text-decoration: underline; }
.crm-root button { font-family: inherit; }
.crm-root input, .crm-root select, .crm-root textarea { font-family: inherit; font-size: 14px; color: ${C.text}; }

/* top nav */
.crm-nav { height: 56px; background: ${C.nav}; display: flex; align-items: center; padding: 0 20px; gap: 6px; position: sticky; top: 0; z-index: 30; }
.crm-logo { font-family: 'Bebas Neue', 'Lexend Deca', sans-serif; font-size: 24px; letter-spacing: 0.04em; color: ${C.lime}; margin-right: 22px; }
.crm-nav-item { color: #eaf0f6; background: none; border: none; font-size: 14px; padding: 18px 14px; cursor: pointer; border-bottom: 3px solid transparent; }
.crm-nav-item:hover { background: rgba(255,255,255,0.06); }
.crm-nav-item.active { border-bottom-color: ${C.lime}; font-weight: 500; }
.crm-nav-spacer { flex: 1; }
.crm-search-global { background: #1f1f1f; border: 1px solid #333; border-radius: 3px; color: #eaf0f6 !important; padding: 7px 12px; width: 280px; }
.crm-avatar-sm { width: 30px; height: 30px; border-radius: 50%; background: ${C.lime}; color: #0a0a0a; display: inline-flex; align-items: center; justify-content: center; font-weight: 600; font-size: 12px; }

/* page */
.crm-page { padding: 24px 32px; }
.crm-page-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.crm-h1 { font-size: 24px; font-weight: 500; margin: 0; display: flex; align-items: baseline; gap: 10px; }
.crm-h1 small { font-size: 14px; color: ${C.textMuted}; font-weight: 300; }

/* buttons */
.btn { border-radius: 3px; padding: 9px 16px; font-size: 14px; font-weight: 500; cursor: pointer; border: 1px solid ${C.border}; background: #fff; color: ${C.text}; display: inline-flex; align-items: center; gap: 6px; }
.btn:hover { background: #f5f8fa; }
.btn-primary { background: ${C.primary}; border-color: ${C.primary}; color: #fff; }
.btn-primary:hover { background: #2a2a2a; }
.btn-danger { color: ${C.danger}; border-color: ${C.danger}; }
.btn-sm { padding: 5px 10px; font-size: 13px; }
.btn-link { background: none; border: none; color: ${C.link}; cursor: pointer; padding: 0; font-size: inherit; }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }

/* view tabs (saved views) */
.crm-views { display: flex; gap: 2px; border-bottom: 1px solid ${C.border}; margin-bottom: 0; background: #fff; padding: 0 8px; border: 1px solid ${C.border}; border-bottom: none; border-radius: 3px 3px 0 0; }
.crm-view-tab { padding: 12px 16px; border: none; background: none; cursor: pointer; color: ${C.textDim}; border-bottom: 3px solid transparent; font-size: 14px; }
.crm-view-tab.active { color: ${C.text}; border-bottom-color: ${C.primary}; font-weight: 500; }

/* toolbar */
.crm-toolbar { background: #fff; border: 1px solid ${C.border}; border-top: 1px solid ${C.borderSoft}; padding: 12px 16px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.crm-input { border: 1px solid ${C.border}; border-radius: 3px; padding: 8px 12px; background: #f5f8fa; outline: none; }
.crm-input:focus { border-color: ${C.link}; box-shadow: 0 0 4px 1px rgba(0,208,228,0.3); background: #fff; }
.crm-filter-chip { border: 1px solid ${C.border}; border-radius: 3px; padding: 6px 10px; background: #fff; font-size: 13px; color: ${C.textDim}; }
.crm-bulkbar { background: #eaf0f6; border: 1px solid ${C.border}; border-top: none; padding: 8px 16px; display: flex; gap: 12px; align-items: center; font-size: 13px; }

/* table */
.crm-table-wrap { background: #fff; border: 1px solid ${C.border}; border-top: none; overflow-x: auto; }
.crm-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 14px; }
.crm-table th { background: #f5f8fa; color: ${C.text}; font-weight: 500; font-size: 12px; text-transform: uppercase; letter-spacing: 0.02em; text-align: left; padding: 11px 16px; border-bottom: 1px solid ${C.border}; border-right: 1px solid ${C.borderSoft}; white-space: nowrap; cursor: pointer; user-select: none; position: sticky; top: 0; }
.crm-table td { padding: 11px 16px; border-bottom: 1px solid ${C.borderSoft}; border-right: 1px solid ${C.borderSoft}; white-space: nowrap; max-width: 320px; overflow: hidden; text-overflow: ellipsis; }
.crm-table tr:hover td { background: #f5f8fa; }
.crm-table td.chk, .crm-table th.chk { width: 40px; padding: 11px 12px; }
.crm-table .name-cell { display: flex; align-items: center; gap: 10px; }
.crm-pager { display: flex; justify-content: center; align-items: center; gap: 8px; padding: 14px; background: #fff; border: 1px solid ${C.border}; border-top: none; border-radius: 0 0 3px 3px; font-size: 13px; }

/* avatars + pills */
.av { border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-weight: 500; color: #fff; flex-shrink: 0; }
.av-co { border-radius: 4px; }
.pill { display: inline-block; padding: 2px 8px; border-radius: 3px; font-size: 12px; font-weight: 500; }

/* record page */
.rec { display: grid; grid-template-columns: 360px 1fr 340px; min-height: calc(100vh - 56px); }
.rec-left { background: #fff; border-right: 1px solid ${C.border}; padding: 0 0 40px; overflow-y: auto; }
.rec-mid { padding: 20px 24px; overflow-y: auto; }
.rec-right { background: #fff; border-left: 1px solid ${C.border}; padding: 8px 0 40px; overflow-y: auto; }
.rec-back { display: block; padding: 14px 20px; font-size: 13px; border-bottom: 1px solid ${C.borderSoft}; }
.rec-hero { padding: 24px 20px 16px; text-align: center; border-bottom: 1px solid ${C.borderSoft}; }
.rec-hero h2 { font-size: 20px; font-weight: 500; margin: 12px 0 4px; }
.rec-hero .sub { color: ${C.textDim}; font-size: 13px; }
.rec-actions { display: flex; justify-content: center; gap: 14px; margin-top: 18px; }
.rec-action { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 12px; color: ${C.text}; background: none; border: none; cursor: pointer; }
.rec-action span.ic { width: 36px; height: 36px; border-radius: 50%; border: 1px solid ${C.border}; display: flex; align-items: center; justify-content: center; background: #f5f8fa; font-size: 15px; }
.rec-action:hover span.ic { border-color: ${C.link}; background: #e5f5f8; }
.sec { border-bottom: 1px solid ${C.borderSoft}; }
.sec-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; cursor: pointer; font-weight: 500; font-size: 14px; user-select: none; }
.sec-head .caret { color: ${C.textMuted}; margin-right: 8px; font-size: 11px; }
.sec-body { padding: 0 20px 16px; }
.prop { margin-bottom: 14px; }
.prop label { display: block; font-size: 12px; color: ${C.textDim}; margin-bottom: 3px; }
.prop .val { padding: 5px 6px; margin: 0 -6px; border-radius: 3px; min-height: 28px; cursor: text; border: 1px solid transparent; word-break: break-word; }
.prop .val:hover { border-color: ${C.border}; }
.prop .val.empty { color: ${C.textMuted}; }
.prop input, .prop select, .prop textarea { width: 100%; border: 1px solid ${C.link}; border-radius: 3px; padding: 5px 6px; outline: none; }

/* tabs in record middle */
.rtabs { display: flex; gap: 4px; border-bottom: 1px solid ${C.border}; margin-bottom: 18px; }
.rtab { background: none; border: none; padding: 12px 16px; cursor: pointer; color: ${C.textDim}; border-bottom: 3px solid transparent; font-size: 14px; }
.rtab.active { color: ${C.text}; border-bottom-color: ${C.primary}; font-weight: 500; }
.card { background: #fff; border: 1px solid ${C.border}; border-radius: 4px; margin-bottom: 16px; }
.card-head { padding: 14px 18px; border-bottom: 1px solid ${C.borderSoft}; font-weight: 500; display: flex; justify-content: space-between; align-items: center; }
.card-body { padding: 16px 18px; }

/* timeline */
.tl-month { font-size: 12px; font-weight: 600; color: ${C.textDim}; text-transform: uppercase; letter-spacing: 0.04em; margin: 22px 0 10px; }
.tl-item { background: #fff; border: 1px solid ${C.border}; border-radius: 4px; padding: 14px 18px; margin-bottom: 10px; }
.tl-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.tl-kind { font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 8px; }
.tl-when { font-size: 12px; color: ${C.textMuted}; white-space: nowrap; }
.tl-body { margin-top: 8px; white-space: pre-wrap; line-height: 1.5; font-size: 14px; }
.tl-filter { display: flex; gap: 6px; margin-bottom: 14px; flex-wrap: wrap; }
.tl-filter button { border: 1px solid ${C.border}; background: #fff; border-radius: 16px; padding: 4px 12px; font-size: 13px; cursor: pointer; color: ${C.textDim}; }
.tl-filter button.active { background: ${C.primary}; color: #fff; border-color: ${C.primary}; }

/* association cards */
.assoc-item { border: 1px solid ${C.borderSoft}; border-radius: 4px; padding: 10px 12px; margin-bottom: 8px; font-size: 13px; }
.assoc-item .t { font-weight: 500; }
.assoc-item .s { color: ${C.textDim}; margin-top: 2px; }

/* board */
.board { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 20px; align-items: flex-start; }
.col { background: #eaf0f6; border-radius: 4px; width: 280px; flex-shrink: 0; display: flex; flex-direction: column; max-height: calc(100vh - 200px); }
.col.over { outline: 2px dashed ${C.link}; }
.col-head { padding: 12px 14px 8px; }
.col-head .t { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em; display: flex; justify-content: space-between; }
.col-body { padding: 4px 10px 10px; overflow-y: auto; flex: 1; min-height: 80px; }
.col-foot { padding: 10px 14px; border-top: 1px solid ${C.border}; font-size: 12px; color: ${C.textDim}; }
.dcard { background: #fff; border: 1px solid ${C.border}; border-radius: 4px; padding: 12px; margin-bottom: 8px; cursor: grab; box-shadow: 0 1px 2px rgba(45,62,80,0.08); }
.dcard:hover { border-color: ${C.link}; }
.dcard .t { font-weight: 500; color: ${C.link}; margin-bottom: 6px; }
.dcard .m { font-size: 12px; color: ${C.textDim}; margin-top: 3px; }

/* modal / slide-in panel */
.overlay { position: fixed; inset: 0; background: rgba(45,62,80,0.45); z-index: 50; display: flex; justify-content: flex-end; }
.panel { width: 480px; max-width: 100vw; background: #fff; height: 100%; display: flex; flex-direction: column; box-shadow: -4px 0 16px rgba(0,0,0,0.15); }
.panel-head { background: ${C.nav}; color: #fff; padding: 18px 24px; display: flex; justify-content: space-between; align-items: center; font-size: 18px; }
.panel-head button { background: none; border: none; color: #fff; font-size: 22px; cursor: pointer; }
.panel-body { padding: 20px 24px; overflow-y: auto; flex: 1; }
.panel-foot { padding: 14px 24px; border-top: 1px solid ${C.border}; display: flex; gap: 8px; }
.field { margin-bottom: 16px; }
.field label { display: block; font-size: 13px; font-weight: 500; margin-bottom: 6px; }
.field input, .field select, .field textarea { width: 100%; border: 1px solid ${C.border}; border-radius: 3px; padding: 9px 12px; background: #f5f8fa; outline: none; }
.field input:focus, .field select:focus, .field textarea:focus { border-color: ${C.link}; background: #fff; }

/* composer (bottom-right floating, like an email/note popout) */
.composer { position: fixed; right: 24px; bottom: 0; width: 560px; background: #fff; border: 1px solid ${C.border}; border-radius: 6px 6px 0 0; box-shadow: 0 0 20px rgba(0,0,0,0.2); z-index: 45; display: flex; flex-direction: column; }
.composer-head { background: ${C.nav}; color: #fff; padding: 12px 16px; border-radius: 6px 6px 0 0; display: flex; justify-content: space-between; font-weight: 500; }
.composer-head button { background: none; border: none; color: #fff; cursor: pointer; font-size: 18px; }
.composer-body { padding: 14px 16px; }
.composer-body textarea { width: 100%; min-height: 160px; border: none; outline: none; resize: vertical; font-size: 14px; line-height: 1.5; }
.composer-row { display: flex; gap: 10px; align-items: center; border-bottom: 1px solid ${C.borderSoft}; padding: 6px 0; font-size: 13px; color: ${C.textDim}; }
.composer-row input, .composer-row select { border: none; outline: none; flex: 1; padding: 4px 0; background: transparent; }
.composer-foot { padding: 12px 16px; border-top: 1px solid ${C.borderSoft}; display: flex; justify-content: space-between; align-items: center; }

/* misc */
.empty-state { text-align: center; padding: 60px 20px; color: ${C.textDim}; }
.muted { color: ${C.textMuted}; }
.err { background: #fde8e9; color: ${C.danger}; border: 1px solid ${C.danger}; padding: 10px 14px; border-radius: 3px; margin-bottom: 12px; font-size: 13px; }
.toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); background: ${C.nav}; color: #fff; padding: 12px 20px; border-radius: 4px; z-index: 60; font-size: 14px; }
.dash-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 20px; }
.stat { background: #fff; border: 1px solid ${C.border}; border-radius: 4px; padding: 18px; }
.stat .l { font-size: 12px; color: ${C.textDim}; text-transform: uppercase; letter-spacing: 0.03em; }
.stat .v { font-size: 28px; font-weight: 500; margin-top: 6px; }
`;
