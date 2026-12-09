"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RE_DAYEND_FAIL = exports.RE_CAMS_AUDIT = exports.RE_DAYEND_SUCCESS = exports.RE_DAYEND_INITIALIZED = exports.RE_DAYEND_CONFIRM = void 0;
exports.parseJson = parseJson;
exports.isIdle = isIdle;
exports.newMessages = newMessages;
exports.isExpectedDayEndConfirmDialog = isExpectedDayEndConfirmDialog;
exports.classifyErpDialogMessage = classifyErpDialogMessage;
exports.sanitizeLog = sanitizeLog;
const date_1 = require("../utils/date");
exports.RE_DAYEND_CONFIRM = /are\s+you\s+sure\s+you\s+want\s+to\s+perform\s+day\s*end/i;
exports.RE_DAYEND_INITIALIZED = /day\s*end.*(?:initializ|start|in progress|submitted|initiated)/i;
exports.RE_DAYEND_SUCCESS = /^day\s*ended\s*successfully[.!]?$/i;
exports.RE_CAMS_AUDIT = /audit\s+request\s+has\s+been\s+sent\s+to\s+cams/i;
exports.RE_DAYEND_FAIL = /\berror\b|enter\s+correct\s+denomination|cannot\s+exceed|fail|invalid|unable|pending\s+vouchers|denied|not\s+completed|blocked|exception|please\s+try\s+again/i;
function parseJson(r) {
    if (!r.ok || typeof r.result !== "string")
        return null;
    try {
        return JSON.parse(r.result);
    }
    catch {
        return null;
    }
}
function isIdle(st) {
    const i = st?.idle;
    return !!i && i.ready && !i.jq && !i.net && !i.loader;
}
function newMessages(w, st) {
    const alerts = (st?.alerts || [])
        .filter((a) => a.s > w.seq)
        .map((a) => a.t.trim())
        .filter(Boolean);
    const texts = (st?.texts || []).filter((x) => !w.before.has(x));
    return [...alerts, ...texts];
}
function isExpectedDayEndConfirmDialog(titleText, expectedDateIso) {
    if (!exports.RE_DAYEND_CONFIRM.test(titleText))
        return false;
    if (!expectedDateIso)
        return false;
    const match = titleText.match(/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/);
    return !!match && (0, date_1.normalizeErpDate)(match[0])?.iso === (0, date_1.normalizeErpDate)(expectedDateIso)?.iso;
}
function classifyErpDialogMessage(msg) {
    const t = msg.trim();
    if (!t)
        return "unknown";
    if (exports.RE_DAYEND_CONFIRM.test(t))
        return "confirm";
    if (exports.RE_DAYEND_FAIL.test(t))
        return "error";
    if (exports.RE_DAYEND_SUCCESS.test(t))
        return "success";
    if (exports.RE_CAMS_AUDIT.test(t))
        return "cams";
    if (exports.RE_DAYEND_INITIALIZED.test(t))
        return "initialized";
    return "unknown";
}
function sanitizeLog(s) {
    return s.replace(/\b(\d{4})\s?(\d{4})\s?(\d{4})\b/g, (_m, _a, _b, c) => "XXXX XXXX " + c);
}
