export type ExecutionPhase =
  | "IDLE" | "CONNECTING" | "LOGGING_IN" | "NAVIGATING_TO_FAS"
  | "OPENING_DAY_END" | "READING_LIVE_DATA" | "VALIDATING_VOUCHERS"
  | "READY" | "WAITING_FOR_CONFIRMATION" | "SUBMITTING" | "PROCESS_STARTED"
  | "MONITORING_PROGRESS" | "ERP_COMPLETED" | "HANDLING_SUCCESS_POPUP"
  | "VERIFYING_NEW_DATE" | "SUCCESS" | "BLOCKED" | "FAILED" | "VERIFICATION_PENDING";

export type ErpEvalResult = { ok: boolean; result?: any; error?: string };

export type DayEndStatus =
  | "disconnected"
  | "logging_in"
  | "navigating"
  | "loading_data"
  | "ready"
  | "blocked"
  | "confirming"
  | "executing"
  | "verifying"
  | "success"
  | "uncertain"
  | "failed"
  | "session_expired";

export type ConnectionStatus =
  | "connecting"
  | "loading_day_end"
  | "connected"
  | "session_expired"
  | "failed";

export type ErpSessionState =
  | "active_session"
  | "homepage_loading"
  | "login_form"
  | "captcha_loading"
  | "dashboard_available"
  | "session_expired"
  | "invalid_credentials"
  | "network_unavailable"
  | "server_unavailable"
  | "multiple_login_confirm"
  | "subscription_expired";

export type CaptchaStatus = "idle" | "loading" | "ready" | "failed" | "manual_required" | "not_required";

export interface CaptchaReadiness {
  ready: boolean;
  complete: boolean;
  naturalWidth: number;
  srcValid: boolean;
  domReady: boolean;
  hiddenSynced: boolean;
  reason?: string;
}

export interface RawExtractedDayEnd {
  loginForm?: boolean;
  pageLoaded?: boolean;
  workingDate: string | null;
  openingBalance: string | null;
  receipts: string | null;
  payments: string | null;
  closingBalance: string | null;
  pendingGeneral: string | null;
  pendingSales: string | null;
  pendingPurchase: string | null;
  pendingSalesReturn: string | null;
  pendingPurchaseReturn: string | null;
  additionalPending?: Record<string, string | null>;
  noOfReceipts: string | null;
  noOfPayments: string | null;
  openingAssets: string | null;
  openingLiabilities: string | null;
  closingAssets: string | null;
  closingLiabilities: string | null;
  isDenominationRequired: boolean;
  denominationTotal: string | null;
  insuranceNote: string | null;
  erpButtonPresent: boolean;
  erpButtonVisible: boolean;
  erpButtonEnabled: boolean;
}

export interface DayEndData {
  workingDate: string;
  rawWorkingDate: string;
  openingBalance: number | null;
  receipts: number | null;
  payments: number | null;
  closingBalance: number | null;

  pendingVouchers: {
    general: number | null;
    sales: number | null;
    purchase: number | null;
    salesReturn: number | null;
    purchaseReturn: number | null;
    additional: Record<string, number | null>;
  };

  totalPending: number | null;
  numberOfReceipts: number | null;
  numberOfPayments: number | null;
  openingAssets: number | null;
  openingLiabilities: number | null;
  closingAssets: number | null;
  closingLiabilities: number | null;

  denominationRequired: boolean;
  denominationTotal: number | null;
  insuranceNote: string | null;
  erpButtonPresent: boolean;
  erpButtonVisible: boolean;
  erpButtonEnabled: boolean;

  canExecuteDayEnd: boolean;
  blockingReasons: string[];
  extractedAt: string;
}

export interface DayEndExecutionResult {
  ok: boolean;
  status: "success" | "uncertain" | "failed" | "session_expired";
  previousWorkingDate: string;
  newWorkingDate: string | null;
  message: string;
  errorCode?: string;
}
