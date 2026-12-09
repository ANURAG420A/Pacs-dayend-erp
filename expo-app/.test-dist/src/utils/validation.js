"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildDayEndData = buildDayEndData;
exports.validateDayEndData = validateDayEndData;
exports.isOperationActive = isOperationActive;
exports.canStartExecution = canStartExecution;
const currency_1 = require("./currency");
const date_1 = require("./date");
function buildDayEndData(raw, opts) {
    const normalizedDate = (0, date_1.normalizeErpDate)(raw.workingDate);
    const workingDate = normalizedDate ? normalizedDate.iso : "";
    const openingBalance = (0, currency_1.parseErpNumber)(raw.openingBalance);
    const receipts = (0, currency_1.parseErpNumber)(raw.receipts);
    const payments = (0, currency_1.parseErpNumber)(raw.payments);
    const closingBalance = (0, currency_1.parseErpNumber)(raw.closingBalance);
    const general = (0, currency_1.parseErpNumber)(raw.pendingGeneral);
    const sales = (0, currency_1.parseErpNumber)(raw.pendingSales);
    const purchase = (0, currency_1.parseErpNumber)(raw.pendingPurchase);
    const salesReturn = (0, currency_1.parseErpNumber)(raw.pendingSalesReturn);
    const purchaseReturn = (0, currency_1.parseErpNumber)(raw.pendingPurchaseReturn);
    const additional = {};
    if (raw.additionalPending) {
        for (const [key, val] of Object.entries(raw.additionalPending)) {
            additional[key] = (0, currency_1.parseErpNumber)(val);
        }
    }
    const allPendingValues = [
        general,
        sales,
        purchase,
        salesReturn,
        purchaseReturn,
        ...Object.values(additional),
    ];
    const allPendingKnown = allPendingValues.every((v) => v !== null && Number.isFinite(v));
    const totalPending = allPendingKnown
        ? allPendingValues.reduce((sum, v) => sum + v, 0)
        : null;
    const denominationTotal = (0, currency_1.parseErpNumber)(raw.denominationTotal);
    const draft = {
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
        numberOfReceipts: (0, currency_1.parseErpNumber)(raw.noOfReceipts),
        numberOfPayments: (0, currency_1.parseErpNumber)(raw.noOfPayments),
        openingAssets: (0, currency_1.parseErpNumber)(raw.openingAssets),
        openingLiabilities: (0, currency_1.parseErpNumber)(raw.openingLiabilities),
        closingAssets: (0, currency_1.parseErpNumber)(raw.closingAssets),
        closingLiabilities: (0, currency_1.parseErpNumber)(raw.closingLiabilities),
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
function validateDayEndData(data, opts) {
    const reasons = [];
    const sessionOk = opts?.sessionAuthenticated ?? true;
    const pageOk = opts?.dayEndPageLoaded ?? true;
    const executing = opts?.isExecuting ?? false;
    if (!sessionOk)
        reasons.push("session_not_authenticated");
    if (!pageOk)
        reasons.push("dayend_page_not_loaded");
    if (executing)
        reasons.push("operation_in_progress");
    if (!data.workingDate || !(0, date_1.normalizeErpDate)(data.workingDate)) {
        reasons.push("working_date_missing");
    }
    if (data.openingBalance === null ||
        data.receipts === null ||
        data.payments === null ||
        data.closingBalance === null) {
        reasons.push("financial_data_missing");
    }
    else {
        const expectedPaise = (0, currency_1.toPaise)(data.openingBalance) + (0, currency_1.toPaise)(data.receipts) - (0, currency_1.toPaise)(data.payments);
        const actualPaise = (0, currency_1.toPaise)(data.closingBalance);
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
    }
    else if (pendingCounts.some((v) => v > 0) || (data.totalPending ?? 0) > 0) {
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
const ACTIVE_EXECUTION_STATES = new Set([
    "logging_in",
    "navigating",
    "loading_data",
    "confirming",
    "executing",
    "verifying",
]);
function isOperationActive(status) {
    return ACTIVE_EXECUTION_STATES.has(status);
}
function canStartExecution(status, data) {
    if (isOperationActive(status))
        return false;
    if (status === "disconnected" || status === "session_expired" || status === "uncertain")
        return false;
    if (!data)
        return false;
    return data.canExecuteDayEnd;
}
