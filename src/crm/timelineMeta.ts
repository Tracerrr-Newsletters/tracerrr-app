// crm/timelineMeta.ts — activity kinds, labels and icons.
import type { ActivityKind } from "./api";

export type ComposerKind = "note" | "email_out" | "call" | "meeting" | "linkedin" | "task";

export const KIND_META: Record<ActivityKind, { label: string; icon: string; color: string }> = {
  note:         { label: "Note",           icon: "✎", color: "#f5c26b" },
  email_out:    { label: "Email",          icon: "✉", color: "#00a4bd" },
  email_in:     { label: "Email received", icon: "✉", color: "#00bda5" },
  call:         { label: "Call",           icon: "☏", color: "#6a78d1" },
  meeting:      { label: "Meeting",        icon: "◷", color: "#ff8f59" },
  linkedin:     { label: "LinkedIn",       icon: "in", color: "#0a66c2" },
  stage_change: { label: "Deal stage",     icon: "⇄", color: "#516f90" },
  task_done:    { label: "Task",           icon: "✓", color: "#00bda5" },
};

export const ACTION_BUTTONS: { kind: ComposerKind; label: string; icon: string }[] = [
  { kind: "note", label: "Note", icon: "✎" },
  { kind: "email_out", label: "Email", icon: "✉" },
  { kind: "call", label: "Call", icon: "☏" },
  { kind: "task", label: "Task", icon: "☑" },
  { kind: "meeting", label: "Meeting", icon: "◷" },
  { kind: "linkedin", label: "LinkedIn", icon: "in" },
];

