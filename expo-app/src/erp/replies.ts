import { normalizeErpDate } from "../utils/date";
import type { ErpEvalResult } from "./types";

export type Alert = { s: number; t: string };
export type Watch = { seq: number; before: Set<string> };

export type LogKey =
  | "ready"
  | "loggingIn"
  | "loginOk"
  | "loginFailed"
  | "openingDashboard"
  | "clickingFas"
  | "openingDayEnd"
  | "dataExtracted"
  | "validating"
  | "confirming"
  | "executing"
  | "monitoring"
  | "verifying"
  | "verifyOk"
  | "verifyUnchanged"
  | "verifyFailed"
  | "sessionExpired"
  | "websiteOpened"
  | "websiteClosed"
  | "stepFailed";

export type ActivityEntry = {
  at: number;
  key: LogKey;
  kind: "info" | "error" | "success";
  detail?: string;
};

export const RE_DAYEND_CONFIRM =
  /are\s+you\s+sure\s+you\s+want\s+to\s+perform\s+day\s*end/i;

export const RE_DAYEND_INITIALIZED =
  /day\s*end.*(?:initializ|start|in progress|submitted|initiated)/i;

export const RE_DAYEND_SUCCESS =
  /^day\s*ended\s*successfully[.!]?$/i;

export const RE_CAMS_AUDIT =
  /audit\s+request\s+has\s+been\s+sent\s+to\s+cams/i;

export const RE_DAYEND_FAIL =
  /\berror\b|enter\s+correct\s+denomination|cannot\s+exceed|fail|invalid|unable|pending\s+vouchers|denied|not\s+completed|blocked|exception|please\s+try\s+again/i;

export function parseJson(r: ErpEvalResult): any {
  if (!r.ok || typeof r.result !== "string") return null;
  try {
    return JSON.parse(r.result);
  } catch {
    return null;
  }
}

export function isIdle(st: any): boolean {
  const i = st?.idle;
  return !!i && i.ready && !i.jq && !i.net && !i.loader;
}

export function newMessages(w: Watch, st: any): string[] {
  const alerts = ((st?.alerts as Alert[]) || [])
    .filter((a) => a.s > w.seq)
    .map((a) => a.t.trim())
    .filter(Boolean);
  const texts = ((st?.texts as string[]) || []).filter((x) => !w.before.has(x));
  return [...alerts, ...texts];
}

export function isExpectedDayEndConfirmDialog(titleText: string, expectedDateIso?: string): boolean {
  if (!RE_DAYEND_CONFIRM.test(titleText)) return false;
  if (!expectedDateIso) return false;
  const match = titleText.match(/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/);
  return !!match && normalizeErpDate(match[0])?.iso === normalizeErpDate(expectedDateIso)?.iso;
}

export function classifyErpDialogMessage(msg: string): "confirm" | "initialized" | "success" | "cams" | "error" | "unknown" {
  const t = msg.trim();
  if (!t) return "unknown";
  if (RE_DAYEND_CONFIRM.test(t)) return "confirm";
  if (RE_DAYEND_FAIL.test(t)) return "error";
  if (RE_DAYEND_SUCCESS.test(t)) return "success";
  if (RE_CAMS_AUDIT.test(t)) return "cams";
  if (RE_DAYEND_INITIALIZED.test(t)) return "initialized";
  return "unknown";
}

export function sanitizeLog(s: string): string {
  return s.replace(/\b(\d{4})\s?(\d{4})\s?(\d{4})\b/g, (_m, _a, _b, c) => "XXXX XXXX " + c);
}
