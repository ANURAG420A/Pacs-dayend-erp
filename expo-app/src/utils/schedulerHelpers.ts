export type SchedulerJobMode = "daily_check" | "auto_dayend" | "test_dayend";

export interface SchedulerConfig {
  checkEnabled: boolean;
  checkHour: number;
  checkMinute: number;
  autoEnabled: boolean;
  autoHour: number;
  autoMinute: number;
  autoFillHiddenCaptcha: boolean;
  autoLoginOnStart: boolean;
  monitoringTimeoutMs?: number;
}

export interface LastScheduledRun {
  timestamp: number;
  mode: SchedulerJobMode;
  outcome:
    | "already_done"
    | "pending_alert"
    | "auto_success"
    | "test_ready"
    | "blocked"
    | "failed"
    | "uncertain"
    | "subscription_inactive"
    | "no_credentials";
  workingDate: string | null;
  message: string;
  logs?: string[];
}

export interface UrgentAlertPayload {
  kind: "pending" | "failed" | "uncertain" | "info";
  title: string;
  body: string;
  vibrate: boolean;
  timestamp: number;
}

export const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = {
  checkEnabled: false,
  checkHour: 20, // 8:00 PM
  checkMinute: 0,
  autoEnabled: false,
  autoHour: 22, // 10:00 PM
  autoMinute: 0,
  autoFillHiddenCaptcha: true,
  autoLoginOnStart: false,
  monitoringTimeoutMs: 900000,
};

export function formatTime12h(hour24: number, minute: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  const m = Math.max(0, Math.min(59, minute));
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function isDayEndDoneForToday(
  erpWorkingDateIso: string | null | undefined,
  todayIso: string,
): "done" | "pending" | "unknown" {
  if (!erpWorkingDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(erpWorkingDateIso)) {
    return "unknown";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    return "unknown";
  }
  // Future ERP working date (e.g. tomorrow = today + 1) means today's Day End is already finished.
  if (erpWorkingDateIso > todayIso) {
    return "done";
  }
  return "pending";
}

export function computeNextAlarmTimestamp(
  hour24: number,
  minute: number,
  nowMs = Date.now(),
): number {
  const target = new Date(nowMs);
  target.setHours(hour24, minute, 0, 0);
  if (target.getTime() <= nowMs + 1000) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}
