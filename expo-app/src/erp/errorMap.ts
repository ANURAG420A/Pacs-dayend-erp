import type { Dict } from "@/src/i18n";

export function mapErpError(msg: string | undefined | null, t: Dict): string {
  if (!msg) return t.errors.generic;
  const m = msg.toLowerCase();
  if (m === "busy") return t.errors.busy;
  if (m === "session_expired") return t.errors.sessionExpired;
  if (m === "fas_menu_missing") return t.errors.fasMenuMissing;
  if (m === "dayend_menu_missing") return t.errors.dayEndMenuMissing;
  if (m === "dayend_page_missing") return t.errors.dayEndPageMissing;
  if (m === "working_date_missing") return t.errors.workingDateUnavailable;
  if (m === "financial_data_missing" || m === "extraction_failed") return t.errors.dataExtractionFailed;
  if (m === "pending_vouchers_found" || m === "pending_vouchers_unknown") return t.errors.pendingVouchersFound;
  if (m === "reconciliation_failed") return t.errors.reconciliationFailed;
  if (m === "denomination_required") return t.errors.denominationRequired;
  if (
    m === "erp_button_unavailable" ||
    m === "dayend_button_missing" ||
    m === "dayend_button_not_visible" ||
    m === "dayend_button_disabled"
  ) {
    return t.errors.dayEndButtonDisabled;
  }
  if (m === "confirm_dialog_missing") return t.errors.confirmDialogMissing;
  if (m === "date_unchanged") return t.errors.dateUnchanged;
  if (m === "date_backwards" || m === "date_invalid") return t.errors.dateUnexpected;
  if (m === "subscription_inactive") return t.errors.subscriptionInactive;
  if (m === "user_verify_failed") return t.errors.userVerifyFailed;
  if (m === "captcha_missing") return t.errors.captchaMissing;
  if (m === "captcha_loading") return t.errors.captchaLoading;
  if (m === "server_unavailable") return t.errors.serverUnavailable;
  if (m === "network_unavailable") return t.errors.network;
  if (m === "timeout" || m === "login_timeout" || m === "execution_timeout") return t.errors.timeout;
  if (/^[a-z_]+_missing$/.test(m)) return t.errors.layoutChanged;
  if (m === "login_button_missing") return t.errors.pageError;
  if (m.includes("captcha")) return t.errors.wrongCaptcha;
  if (m.includes("username") || m.includes("password") || m.includes("credential") || m.includes("invalid username")) {
    return t.errors.invalidCredentials;
  }
  if (m.includes("denomination")) return t.errors.denominationRequired;
  if (m.includes("session") || m.includes("login page")) return t.errors.sessionExpired;
  return msg;
}

export function describeErpError(msg: string | undefined | null, t: Dict): string {
  const mapped = mapErpError(msg, t);
  if (!msg || /^[a-z_]+$/.test(msg) || mapped === msg) return mapped;
  return `${mapped}\n${t.common.websiteSays}: “${msg}”`;
}
