import type { DayEndData, RawExtractedDayEnd } from "./types";
import { compareNormalizedDates, formatDisplayDate } from "../utils/date";
import { buildDayEndData } from "../utils/validation";
import { classifyErpDialogMessage, isExpectedDayEndConfirmDialog } from "./replies";

export interface ExtractedEnvelope {
  ok: boolean;
  data?: DayEndData;
  error?: string;
}

export function parseExtractedPayload(
  raw: RawExtractedDayEnd | null,
  opts?: { sessionAuthenticated?: boolean; dayEndPageLoaded?: boolean; isExecuting?: boolean },
): ExtractedEnvelope {
  if (!raw) return { ok: false, error: "extraction_failed" };
  if (raw.loginForm) return { ok: false, error: "session_expired" };
  if (!raw.pageLoaded) return { ok: false, error: "dayend_page_missing" };
  const data = buildDayEndData(raw, opts);
  return { ok: true, data };
}

export interface DateVerificationOutcome {
  verified: boolean;
  status: "success" | "unchanged" | "backwards" | "invalid";
  previousWorkingDate: string;
  newWorkingDate: string | null;
  errorCode?: string;
}

export function verifyWorkingDateAdvancement(
  previousWorkingDate: string,
  postReloadData: DayEndData | null,
): DateVerificationOutcome {
  if (!postReloadData || !postReloadData.workingDate) {
    return {
      verified: false,
      status: "invalid",
      previousWorkingDate,
      newWorkingDate: null,
      errorCode: "working_date_missing",
    };
  }

  const cmp = compareNormalizedDates(previousWorkingDate, postReloadData.workingDate);
  if (cmp === "advanced") {
    return {
      verified: true,
      status: "success",
      previousWorkingDate,
      newWorkingDate: postReloadData.workingDate,
    };
  }
  if (cmp === "unchanged") {
    return {
      verified: false,
      status: "unchanged",
      previousWorkingDate,
      newWorkingDate: postReloadData.workingDate,
      errorCode: "date_unchanged",
    };
  }
  if (cmp === "backwards") {
    return {
      verified: false,
      status: "backwards",
      previousWorkingDate,
      newWorkingDate: postReloadData.workingDate,
      errorCode: "date_backwards",
    };
  }
  return {
    verified: false,
    status: "invalid",
    previousWorkingDate,
    newWorkingDate: postReloadData.rawWorkingDate || null,
    errorCode: "date_invalid",
  };
}

export function evaluateSweetAlertForDayEnd(
  title: string,
  text: string,
  expectedWorkingDateIso: string,
): {
  action: "confirm_yes" | "dismiss_continue" | "complete" | "fail" | "unexpected";
  message: string;
} {
  const combined = [title, text].filter(Boolean).join(" ").trim();
  if (isExpectedDayEndConfirmDialog(combined, expectedWorkingDateIso)) {
    return { action: "confirm_yes", message: combined };
  }
  const kind = classifyErpDialogMessage(combined);
  if (kind === "error") return { action: "fail", message: combined };
  if (kind === "success") return { action: "complete", message: combined };
  if (kind === "cams" || kind === "initialized") return { action: "dismiss_continue", message: combined };
  return { action: "unexpected", message: combined };
}

export function formatSuccessSummary(
  previousDateIso: string,
  newDateIso: string,
  lang: "en" | "hi",
): { previousLabel: string; newLabel: string } {
  return {
    previousLabel: formatDisplayDate(previousDateIso, lang),
    newLabel: formatDisplayDate(newDateIso, lang),
  };
}
