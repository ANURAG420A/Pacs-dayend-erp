"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseExtractedPayload = parseExtractedPayload;
exports.verifyWorkingDateAdvancement = verifyWorkingDateAdvancement;
exports.evaluateSweetAlertForDayEnd = evaluateSweetAlertForDayEnd;
exports.formatSuccessSummary = formatSuccessSummary;
const date_1 = require("../utils/date");
const validation_1 = require("../utils/validation");
const replies_1 = require("./replies");
function parseExtractedPayload(raw, opts) {
    if (!raw)
        return { ok: false, error: "extraction_failed" };
    if (raw.loginForm)
        return { ok: false, error: "session_expired" };
    if (!raw.pageLoaded)
        return { ok: false, error: "dayend_page_missing" };
    const data = (0, validation_1.buildDayEndData)(raw, opts);
    return { ok: true, data };
}
function verifyWorkingDateAdvancement(previousWorkingDate, postReloadData) {
    if (!postReloadData || !postReloadData.workingDate) {
        return {
            verified: false,
            status: "invalid",
            previousWorkingDate,
            newWorkingDate: null,
            errorCode: "working_date_missing",
        };
    }
    const cmp = (0, date_1.compareNormalizedDates)(previousWorkingDate, postReloadData.workingDate);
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
function evaluateSweetAlertForDayEnd(title, text, expectedWorkingDateIso) {
    const combined = [title, text].filter(Boolean).join(" ").trim();
    if ((0, replies_1.isExpectedDayEndConfirmDialog)(combined, expectedWorkingDateIso)) {
        return { action: "confirm_yes", message: combined };
    }
    const kind = (0, replies_1.classifyErpDialogMessage)(combined);
    if (kind === "error")
        return { action: "fail", message: combined };
    if (kind === "success")
        return { action: "complete", message: combined };
    if (kind === "cams" || kind === "initialized")
        return { action: "dismiss_continue", message: combined };
    return { action: "unexpected", message: combined };
}
function formatSuccessSummary(previousDateIso, newDateIso, lang) {
    return {
        previousLabel: (0, date_1.formatDisplayDate)(previousDateIso, lang),
        newLabel: (0, date_1.formatDisplayDate)(newDateIso, lang),
    };
}
