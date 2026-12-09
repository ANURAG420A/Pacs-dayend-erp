import type { DayEndData, DayEndStatus, RawExtractedDayEnd } from "../erp/types";
import { parseErpNumber, toPaise } from "./currency";
import { normalizeErpDate } from "./date";

export type BlockingReasonCode =
  | "session_not_authenticated"
  | "dayend_page_not_loaded"
  | "working_date_missing"
  | "financial_data_missing"
  | "reconciliation_failed"
  | "pending_vouchers_unknown"
  | "pending_vouchers_found"
  | "denomination_required"
  | "erp_button_unavailable"
  | "operation_in_progress";

export function buildDayEndData(
  raw: RawExtractedDayEnd,
  opts?: { sessionAuthenticated?: boolean; dayEndPageLoaded?: boolean; isExecuting?: boolean },
): DayEndData {
  const normalizedDate = normalizeErpDate(raw.workingDate);
  const workingDate = normalizedDate ? normalizedDate.iso : "";

  const openingBalance = parseErpNumber(raw.openingBalance);
  const receipts = parseErpNumber(raw.receipts);
  const payments = parseErpNumber(raw.payments);
  const closingBalance = parseErpNumber(raw.closingBalance);

  const general = parseErpNumber(raw.pendingGeneral);
  const sales = parseErpNumber(raw.pendingSales);
  const purchase = parseErpNumber(raw.pendingPurchase);
  const salesReturn = parseErpNumber(raw.pendingSalesReturn);
  const purchaseReturn = parseErpNumber(raw.pendingPurchaseReturn);

  const additional: Record<string, number | null> = {};
  if (raw.additionalPending) {
    for (const [key, val] of Object.entries(raw.additionalPending)) {
      additional[key] = parseErpNumber(val);
    }
  }

  const allPendingValues: Array<number | null> = [
    general,
    sales,
    purchase,
    salesReturn,
    purchaseReturn,
    ...Object.values(additional),
  ];

  const allPendingKnown = allPendingValues.every((v): v is number => v !== null && Number.isFinite(v));
  const totalPending = allPendingKnown
    ? allPendingValues.reduce<number>((sum, v) => sum + v, 0)
    : null;

  const denominationTotal = parseErpNumber(raw.denominationTotal);

  const draft: DayEndData = {
    workingDate,
    rawWorkingDate: raw.workingDate ?? "",
    openingBalance,
    receipts,
    payments,
    closingBalance,
    pendingVouchers: {
      general,
      sales,
      purchase,
      salesReturn,
      purchaseReturn,
      additional,
    },
    totalPending,
    numberOfReceipts: parseErpNumber(raw.noOfReceipts),
    numberOfPayments: parseErpNumber(raw.noOfPayments),
    openingAssets: parseErpNumber(raw.openingAssets),
    openingLiabilities: parseErpNumber(raw.openingLiabilities),
    closingAssets: parseErpNumber(raw.closingAssets),
    closingLiabilities: parseErpNumber(raw.closingLiabilities),
    denominationRequired: raw.isDenominationRequired === true,
    denominationTotal,
    insuranceNote: raw.insuranceNote ? raw.insuranceNote.trim() : null,
    erpButtonPresent: raw.erpButtonPresent === true,
    erpButtonVisible: raw.erpButtonVisible === true,
    erpButtonEnabled: raw.erpButtonEnabled === true,
    canExecuteDayEnd: false,
    blockingReasons: [],
    extractedAt: new Date().toISOString(),
  };

  const validation = validateDayEndData(draft, opts);
  return {
    ...draft,
    canExecuteDayEnd: validation.canExecuteDayEnd,
    blockingReasons: validation.blockingReasons,
  };
}

export function validateDayEndData(
  data: DayEndData,
  opts?: { sessionAuthenticated?: boolean; dayEndPageLoaded?: boolean; isExecuting?: boolean },
): { canExecuteDayEnd: boolean; blockingReasons: string[] } {
  const reasons: string[] = [];
  const sessionOk = opts?.sessionAuthenticated ?? true;
  const pageOk = opts?.dayEndPageLoaded ?? true;
  const executing = opts?.isExecuting ?? false;

  if (!sessionOk) reasons.push("session_not_authenticated");
  if (!pageOk) reasons.push("dayend_page_not_loaded");
  if (executing) reasons.push("operation_in_progress");

  if (!data.workingDate || !normalizeErpDate(data.workingDate)) {
    reasons.push("working_date_missing");
  }

  if (
    data.openingBalance === null ||
    data.receipts === null ||
    data.payments === null ||
    data.closingBalance === null
  ) {
    reasons.push("financial_data_missing");
  } else {
    const expectedPaise =
      toPaise(data.openingBalance) + toPaise(data.receipts) - toPaise(data.payments);
    const actualPaise = toPaise(data.closingBalance);
    if (expectedPaise !== actualPaise) {
      reasons.push("reconciliation_failed");
    }
  }

  const pendingCounts = [
    data.pendingVouchers.general,
    data.pendingVouchers.sales,
    data.pendingVouchers.purchase,
    data.pendingVouchers.salesReturn,
    data.pendingVouchers.purchaseReturn,
    ...Object.values(data.pendingVouchers.additional),
  ];

  if (pendingCounts.some((v) => v === null || !Number.isInteger(v) || v < 0)) {
    reasons.push("pending_vouchers_unknown");
  } else if (pendingCounts.some((v) => (v as number) > 0) || (data.totalPending ?? 0) > 0) {
    reasons.push("pending_vouchers_found");
  }

  if (data.denominationRequired) {
    const closingRounded = data.closingBalance !== null ? Math.round(data.closingBalance) : null;
    const denomRounded = data.denominationTotal !== null ? Math.round(data.denominationTotal) : null;
    if (closingRounded === null || denomRounded === null || closingRounded !== denomRounded) {
      reasons.push("denomination_required");
    }
  }

  if (data.insuranceNote) {
    reasons.push(`erp_note:${data.insuranceNote}`);
  }

  if (!data.erpButtonPresent || !data.erpButtonVisible || !data.erpButtonEnabled) {
    reasons.push("erp_button_unavailable");
  }

  return {
    canExecuteDayEnd: reasons.length === 0,
    blockingReasons: reasons,
  };
}

const ACTIVE_EXECUTION_STATES = new Set<DayEndStatus>([
  "logging_in",
  "navigating",
  "loading_data",
  "confirming",
  "executing",
  "verifying",
]);

export function isOperationActive(status: DayEndStatus): boolean {
  return ACTIVE_EXECUTION_STATES.has(status);
}

export function canStartExecution(status: DayEndStatus, data: DayEndData | null): boolean {
  if (isOperationActive(status)) return false;
  if (status === "disconnected" || status === "session_expired" || status === "uncertain") return false;
  if (!data) return false;
  return data.canExecuteDayEnd;
}
