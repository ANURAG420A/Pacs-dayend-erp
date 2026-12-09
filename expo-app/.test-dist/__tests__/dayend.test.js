"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const currency_1 = require("../src/utils/currency");
const date_1 = require("../src/utils/date");
const validation_1 = require("../src/utils/validation");
const subscription_1 = require("../src/utils/subscription");
const dayEndService_1 = require("../src/erp/dayEndService");
const dayEndScripts_1 = require("../src/erp/dayEndScripts");
const constants_1 = require("../src/erp/constants");
const fixtures_1 = require("../src/erp/fixtures");
const injectedJs_1 = require("../src/erp/injectedJs");
const schedulerHelpers_1 = require("../src/utils/schedulerHelpers");
function makeValidRaw(overrides = {}) {
    return {
        loginForm: false,
        pageLoaded: true,
        workingDate: "2026-12-06",
        openingBalance: "112238.00",
        receipts: "48500.00",
        payments: "19250.00",
        closingBalance: "141488.00",
        pendingGeneral: "0",
        pendingSales: "0",
        pendingPurchase: "0",
        pendingSalesReturn: "0",
        pendingPurchaseReturn: "0",
        noOfReceipts: "14",
        noOfPayments: "6",
        openingAssets: "66467525.37",
        openingLiabilities: "66467525.37",
        closingAssets: "277232460.60",
        closingLiabilities: "277232460.60",
        isDenominationRequired: false,
        denominationTotal: "",
        insuranceNote: null,
        erpButtonPresent: true,
        erpButtonVisible: true,
        erpButtonEnabled: true,
        ...overrides,
    };
}
(0, node_test_1.describe)("Currency formatting and parsing", () => {
    (0, node_test_1.it)("parses Indian currency strings and rejects invalid strings", () => {
        strict_1.default.equal((0, currency_1.parseErpNumber)("₹1,12,238.00"), 112238);
        strict_1.default.equal((0, currency_1.parseErpNumber)("  "), null);
        strict_1.default.equal((0, currency_1.parseErpNumber)("N/A"), null);
    });
    (0, node_test_1.it)("formats Indian Rupee commas accurately", () => {
        strict_1.default.equal((0, currency_1.formatINR)(112238), "₹1,12,238");
        strict_1.default.equal((0, currency_1.formatINR)(1234567.5), "₹12,34,567.50");
        strict_1.default.equal((0, currency_1.formatINR)(null), "—");
    });
});
(0, node_test_1.describe)("Date normalization and advancement", () => {
    (0, node_test_1.it)("normalizes dd-MM-yyyy and yyyy-MM-dd", () => {
        strict_1.default.equal((0, date_1.normalizeErpDate)("06-12-2026")?.iso, "2026-12-06");
        strict_1.default.equal((0, date_1.normalizeErpDate)("2026-12-06")?.iso, "2026-12-06");
        strict_1.default.equal((0, date_1.normalizeErpDate)("31-02-2026"), null);
    });
    (0, node_test_1.it)("compares dates accurately", () => {
        strict_1.default.equal((0, date_1.compareNormalizedDates)("2026-12-06", "2026-12-07"), "advanced");
        strict_1.default.equal((0, date_1.compareNormalizedDates)("2026-12-06", "2026-12-06"), "unchanged");
        strict_1.default.equal((0, date_1.compareNormalizedDates)("2026-12-06", "2026-12-05"), "backwards");
    });
    (0, node_test_1.it)("formats display dates in English and Hindi", () => {
        strict_1.default.equal((0, date_1.formatDisplayDate)("2026-12-06", "en"), "06 December 2026");
        strict_1.default.equal((0, date_1.formatDisplayDate)("2026-12-06", "hi"), "06 दिसंबर 2026");
    });
});
(0, node_test_1.describe)("Day End validation and verification", () => {
    (0, node_test_1.it)("allows Day End when balanced and all 5 pending fields are zero", () => {
        const data = (0, validation_1.buildDayEndData)(makeValidRaw());
        strict_1.default.equal(data.canExecuteDayEnd, true);
        strict_1.default.deepEqual(data.blockingReasons, []);
    });
    (0, node_test_1.it)("blocks Day End when any pending voucher field is positive", () => {
        const data = (0, validation_1.buildDayEndData)(makeValidRaw({ pendingSales: "1" }));
        strict_1.default.equal(data.canExecuteDayEnd, false);
        strict_1.default.ok(data.blockingReasons.includes("pending_vouchers_found"));
    });
    (0, node_test_1.it)("blocks Day End when cash reconciliation fails", () => {
        const data = (0, validation_1.buildDayEndData)(makeValidRaw({ closingBalance: "140000.00" }));
        strict_1.default.equal(data.canExecuteDayEnd, false);
        strict_1.default.ok(data.blockingReasons.includes("reconciliation_failed"));
    });
    (0, node_test_1.it)("blocks Day End when denomination is required and missing", () => {
        const data = (0, validation_1.buildDayEndData)(makeValidRaw({ isDenominationRequired: true, denominationTotal: "" }));
        strict_1.default.equal(data.canExecuteDayEnd, false);
        strict_1.default.ok(data.blockingReasons.includes("denomination_required"));
    });
    (0, node_test_1.it)("verifies working date advancement after reload", () => {
        const nextData = (0, validation_1.buildDayEndData)(makeValidRaw({ workingDate: "2026-12-07" }));
        const okOutcome = (0, dayEndService_1.verifyWorkingDateAdvancement)("2026-12-06", nextData);
        strict_1.default.equal(okOutcome.verified, true);
        strict_1.default.equal(okOutcome.status, "success");
        const sameData = (0, validation_1.buildDayEndData)(makeValidRaw({ workingDate: "2026-12-06" }));
        const unchangedOutcome = (0, dayEndService_1.verifyWorkingDateAdvancement)("2026-12-06", sameData);
        strict_1.default.equal(unchangedOutcome.verified, false);
        strict_1.default.equal(unchangedOutcome.status, "unchanged");
    });
    (0, node_test_1.it)("classifies ERP SweetAlert confirmation and completion messages", () => {
        const confirm = (0, dayEndService_1.evaluateSweetAlertForDayEnd)("Are you sure you want to perform Day End for 06-12-2026 ?", "", "2026-12-06");
        strict_1.default.equal(confirm.action, "confirm_yes");
        const done = (0, dayEndService_1.evaluateSweetAlertForDayEnd)("Day ended successfully", "", "2026-12-06");
        strict_1.default.equal(done.action, "complete");
    });
});
(0, node_test_1.describe)("ERP WebView automation scripts", () => {
    (0, node_test_1.it)("targets #btnexecuteprocess and //a[@id='btnexecuteprocess'] and clicks via getElementById", () => {
        const script = (0, dayEndScripts_1.jsClickExecuteDayEndButton)();
        strict_1.default.ok(script.includes("document.getElementById('btnexecuteprocess')"));
        strict_1.default.ok(script.includes("//a[@id='btnexecuteprocess']"));
        strict_1.default.ok(script.includes("document.getElementById('btnexecuteprocess').click()"));
        strict_1.default.ok(script.includes("dayend_button_not_visible"));
        strict_1.default.ok(script.includes("dayend_button_disabled"));
    });
    (0, node_test_1.it)("monitors #divdayendmonitor status and completion", () => {
        const script = (0, dayEndScripts_1.jsInspectDayEndDialogs)();
        strict_1.default.ok(script.includes("#divdayendmonitor"));
        strict_1.default.ok(script.includes("hasFailure"));
        strict_1.default.ok(script.includes("isCompleted"));
    });
});
(0, node_test_1.describe)("Fail-closed username subscription allowlist", () => {
    (0, node_test_1.it)("normalizes usernames case-insensitively", () => {
        strict_1.default.equal((0, subscription_1.normalizeSubscriptionUsername)("  PACS_SEC_01 "), "pacs_sec_01");
    });
    (0, node_test_1.it)("enforces active flag and expiry date", () => {
        strict_1.default.equal((0, subscription_1.isSubscriptionRecordActive)({ active: true, expiresAt: "" }, "2026-12-06"), true);
        strict_1.default.equal((0, subscription_1.isSubscriptionRecordActive)({ active: true, expiresAt: "2026-12-31" }, "2026-12-06"), true);
        strict_1.default.equal((0, subscription_1.isSubscriptionRecordActive)({ active: true, expiresAt: "2026-12-05" }, "2026-12-06"), false);
        strict_1.default.equal((0, subscription_1.isSubscriptionRecordActive)({ active: false, expiresAt: "2026-12-31" }, "2026-12-06"), false);
    });
    (0, node_test_1.it)("parses Firestore REST subscription documents strictly", () => {
        const parsed = (0, subscription_1.parseFirestoreSubscriptionDoc)({
            fields: {
                username: { stringValue: "PACS_SEC_01" },
                active: { booleanValue: true },
                expiresAt: { stringValue: "2027-03-31" },
            },
        });
        strict_1.default.deepEqual(parsed, {
            username: "PACS_SEC_01",
            active: true,
            expiresAt: "2027-03-31",
        });
        strict_1.default.equal((0, subscription_1.parseFirestoreSubscriptionDoc)({ fields: {} }), null);
    });
    (0, node_test_1.it)("denies empty or malformed usernames without network", async () => {
        strict_1.default.equal(await (0, subscription_1.IsUserActive)(""), false);
        strict_1.default.equal(await (0, subscription_1.IsUserActive)("invalid user!"), false);
    });
});
(0, node_test_1.describe)("Hidden #Captcha auto-login support", () => {
    (0, node_test_1.it)("targets #Captcha hidden input in constants and login fixture", () => {
        strict_1.default.ok(constants_1.SEL.hiddenCaptcha.includes("#Captcha"));
        strict_1.default.ok(fixtures_1.LOGIN_FIXTURE_HTML.includes('id="Captcha"'));
        const script = (0, injectedJs_1.jsReadHiddenCaptcha)(constants_1.SEL.hiddenCaptcha);
        strict_1.default.ok(script.includes("#Captcha"));
        strict_1.default.ok(script.includes(".value"));
    });
    (0, node_test_1.it)("includes WaitLoader checks for .loading-container and #resultLoading in login state", () => {
        const loginStateScript = (0, injectedJs_1.jsLoginState)();
        strict_1.default.ok(loginStateScript.includes("div.loading-container"));
        strict_1.default.ok(loginStateScript.includes("resultLoading"));
        strict_1.default.ok(loginStateScript.includes("idle"));
    });
});
(0, node_test_1.describe)("Daily Check & Auto Day End scheduler helpers", () => {
    (0, node_test_1.it)("formats 24-hour times into 12-hour AM/PM labels", () => {
        strict_1.default.equal((0, schedulerHelpers_1.formatTime12h)(0, 5), "12:05 AM");
        strict_1.default.equal((0, schedulerHelpers_1.formatTime12h)(12, 0), "12:00 PM");
        strict_1.default.equal((0, schedulerHelpers_1.formatTime12h)(20, 0), "08:00 PM");
        strict_1.default.equal((0, schedulerHelpers_1.formatTime12h)(22, 30), "10:30 PM");
    });
    (0, node_test_1.it)("treats ERP working date > today as done and <= today as pending", () => {
        strict_1.default.equal((0, schedulerHelpers_1.isDayEndDoneForToday)("2026-12-07", "2026-12-06"), "done");
        strict_1.default.equal((0, schedulerHelpers_1.isDayEndDoneForToday)("2026-12-06", "2026-12-06"), "pending");
        strict_1.default.equal((0, schedulerHelpers_1.isDayEndDoneForToday)("2026-12-05", "2026-12-06"), "pending");
        strict_1.default.equal((0, schedulerHelpers_1.isDayEndDoneForToday)(null, "2026-12-06"), "unknown");
    });
    (0, node_test_1.it)("schedules next daily alarm today if upcoming or tomorrow if past", () => {
        const morning = new Date(2026, 11, 6, 10, 0, 0).getTime();
        const sameDay = (0, schedulerHelpers_1.computeNextAlarmTimestamp)(20, 0, morning);
        strict_1.default.equal(new Date(sameDay).getDate(), 6);
        strict_1.default.equal(new Date(sameDay).getHours(), 20);
        const lateNight = new Date(2026, 11, 6, 21, 0, 0).getTime();
        const nextDay = (0, schedulerHelpers_1.computeNextAlarmTimestamp)(20, 0, lateNight);
        strict_1.default.equal(new Date(nextDay).getDate(), 7);
        strict_1.default.equal(new Date(nextDay).getHours(), 20);
    });
});
(0, node_test_1.describe)("Native Android DayEndForegroundService navigation sequence", () => {
    (0, node_test_1.it)("navigates via homepage -> /WorkFlow/Index -> li[id=2] -> Day End menu without direct DAY_END_URL loading", () => {
        const pluginPath = node_path_1.default.resolve(__dirname, "../../plugins/withDayEndScheduler.js");
        const src = node_fs_1.default.readFileSync(pluginPath, "utf8");
        strict_1.default.ok(src.includes('HOMEPAGE_URL = "https://mp.uniteerp.in/"'));
        strict_1.default.equal(src.includes("DAY_END_URL"), false);
        strict_1.default.equal(/loadUrl\([^)]*DayEndDetails/i.test(src), false);
        strict_1.default.ok(src.includes("MAX_LOGIN_ATTEMPTS = 2"));
        strict_1.default.ok(src.includes("OVERALL_TIMEOUT_MS = 900_000L"));
        strict_1.default.ok(src.includes('li[id="2"]'));
        strict_1.default.ok(src.includes("li.wf-20040 a"));
        strict_1.default.ok(src.includes('a[href*="/FAS/DayEndDetails/DayEndDetails"]'));
        strict_1.default.ok(src.includes("document.getElementById('btnexecuteprocess').click()"));
        strict_1.default.ok(src.includes("verifyingAfterExecution"));
    });
    (0, node_test_1.it)("does not self-block executeDayEnd pre-check with operation_in_progress before clicking #btnexecuteprocess", () => {
        const erpProviderPath = node_path_1.default.resolve(__dirname, "../../src/erp/ErpProvider.tsx");
        const src = node_fs_1.default.readFileSync(erpProviderPath, "utf8");
        strict_1.default.ok(src.includes("checkExecuting: false"));
        strict_1.default.ok(src.includes("updateUiStatus: false"));
        const blockedIfExecuting = (0, validation_1.buildDayEndData)(makeValidRaw(), {
            sessionAuthenticated: true,
            dayEndPageLoaded: true,
            isExecuting: true,
        });
        strict_1.default.equal(blockedIfExecuting.canExecuteDayEnd, false);
        strict_1.default.ok(blockedIfExecuting.blockingReasons.includes("operation_in_progress"));
        const preCheckAllowed = (0, validation_1.buildDayEndData)(makeValidRaw(), {
            sessionAuthenticated: true,
            dayEndPageLoaded: true,
            isExecuting: false,
        });
        strict_1.default.equal(preCheckAllowed.canExecuteDayEnd, true);
        const clickScript = (0, dayEndScripts_1.jsClickExecuteDayEndButton)();
        strict_1.default.ok(clickScript.includes("scrollIntoView"));
        strict_1.default.ok(clickScript.includes('[id="btnexecuteprocess"]'));
        const inspectScript = (0, dayEndScripts_1.jsInspectDayEndDialogs)();
        strict_1.default.ok(inspectScript.includes(".swal2-popup"));
        strict_1.default.ok(inspectScript.includes("window.__erpAlerts"));
    });
});
const node_vm_1 = __importDefault(require("node:vm"));
const dayEndScripts_2 = require("../src/erp/dayEndScripts");
(0, node_test_1.describe)("Mocked ERP Day End execution evidence", () => {
    (0, node_test_1.it)("rejects wrong, absent and malformed confirmation dates", () => {
        for (const suffix of ["", "7/12/2026", "31/02/2026"]) {
            strict_1.default.notEqual((0, dayEndService_1.evaluateSweetAlertForDayEnd)("Are you sure you want to perform Day End for " + suffix, "", "2026-12-06").action, "confirm_yes");
        }
        strict_1.default.equal((0, dayEndService_1.evaluateSweetAlertForDayEnd)("Are you sure you want to perform Day End for 6/12/2026", "", "2026-12-06").action, "confirm_yes");
    });
    (0, node_test_1.it)("treats started and CAMS popups separately from success", () => {
        strict_1.default.equal((0, dayEndService_1.evaluateSweetAlertForDayEnd)("Day End Process is initialized", "", "2026-12-06").action, "dismiss_continue");
        strict_1.default.equal((0, dayEndService_1.evaluateSweetAlertForDayEnd)("Day End process started", "", "2026-12-06").action, "dismiss_continue");
        strict_1.default.equal((0, dayEndService_1.evaluateSweetAlertForDayEnd)("The audit request has been sent to CAMS.", "", "2026-12-06").action, "dismiss_continue");
        strict_1.default.equal((0, dayEndService_1.evaluateSweetAlertForDayEnd)("ERP Error: unavailable", "", "2026-12-06").action, "fail");
        strict_1.default.equal((0, dayEndService_1.evaluateSweetAlertForDayEnd)("Day ended successfully", "", "2026-12-06").action, "complete");
    });
    (0, node_test_1.it)("clicks Yes and then OK only when the actual visible button and message match", () => {
        let count = 0;
        const title = { textContent: "Are you sure you want to perform Day End for 06-12-2026?" };
        const btn = { textContent: "Yes", getBoundingClientRect: () => ({ width: 10, height: 10 }), click: () => { count++; btn.textContent = "OK"; title.textContent = "Day End Process is initialized"; } };
        const sw = { getBoundingClientRect: () => ({ width: 10, height: 10 }), querySelector: (s) => s.startsWith("h2") ? title : s.startsWith("button.confirm") ? btn : null };
        const env = { document: { querySelector: () => sw }, window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }) } };
        strict_1.default.equal(node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsClickSweetAlertConfirm)("OK", title.textContent), env), false);
        const originalTitle = title.textContent;
        strict_1.default.equal(node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsClickSweetAlertConfirm)("Yes", originalTitle), env), true);
        strict_1.default.equal(node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsClickSweetAlertConfirm)("Yes", originalTitle), env), false);
        strict_1.default.equal(node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsClickSweetAlertConfirm)("OK", title.textContent), env), true);
        strict_1.default.equal(count, 2);
    });
    (0, node_test_1.it)("blocks missing balances, unreadable pending counts and fractional voucher counts", () => {
        for (const input of [{ receipts: null }, { payments: "" }, { pendingGeneral: "N/A" }, { pendingSales: "0.5" }]) {
            strict_1.default.equal((0, validation_1.buildDayEndData)(makeValidRaw(input)).canExecuteDayEnd, false);
        }
    });
    function monitorContext(fetcher) {
        class MockXhr {
            open() { }
            send() { }
        }
        const window = {};
        const calls = [];
        const env = { window, XMLHttpRequest: MockXhr, document: { querySelector: () => null },
            fetch: (...args) => { calls.push(args); return fetcher ? fetcher(...args) : Promise.reject(Error("offline")); } };
        node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsInstallDayEndMonitor)(), env);
        return { monitor: window.__pacsMonitor, env, calls };
    }
    (0, node_test_1.it)("parses delayed completion, wrapped JSON, ShowMessage and audit status", () => {
        const { monitor } = monitorContext();
        const first = monitor.parse(200, JSON.stringify({ Messages: [{ IsDayEndCompleted: false }], ShowMessage: false }), "normal");
        strict_1.default.equal(first.ok, true);
        strict_1.default.equal(first.completed, false);
        const next = monitor.parse(200, JSON.stringify(JSON.stringify({ Messages: [{ IsDayEndCompleted: true }], ShowMessage: true, CAMSReadyforAudit: true })), "normal");
        strict_1.default.equal(next.completed, true);
        strict_1.default.equal(next.showMessage, true);
        strict_1.default.equal(next.cams, true);
    });
    (0, node_test_1.it)("rejects invalid JSON, malformed payloads, expired sessions, and failed HTTP", () => {
        const { monitor } = monitorContext();
        for (const [status, body, error] of [
            [200, "{", "invalid_monitoring_response"],
            [200, '{"Messages":[],"ShowMessage":"maybe"}', "invalid_monitoring_response"],
            [200, "<html>login</html>", "session_expired"],
            [401, "Unauthorized", "session_expired"],
            [503, "", "HTTP 503"],
            [0, "", "network_interruption"],
        ]) {
            const r = monitor.parse(status, body, "normal");
            strict_1.default.equal(r.ok, false);
            strict_1.default.equal(r.completed, false);
            strict_1.default.equal(r.error, error);
        }
    });
    (0, node_test_1.it)("polls one GET at a time and recovers from network interruption", async () => {
        let reject;
        const { monitor, env, calls } = monitorContext(() => new Promise((_res, rej) => { reject = rej; }));
        strict_1.default.equal(node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsReadOnlyMonitor)("normal", "06-12-2026"), env), true);
        strict_1.default.equal(node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsReadOnlyMonitor)("normal", "06-12-2026"), env), false);
        strict_1.default.equal(calls.length, 1);
        strict_1.default.equal(calls[0][0], "/FAS/DayEndMoniter/GetMessages");
        reject(Error("offline"));
        await new Promise(resolve => setImmediate(resolve));
        strict_1.default.equal(monitor.last.error, "network_interruption");
        strict_1.default.equal(monitor.busy, false);
        strict_1.default.equal(node_vm_1.default.runInNewContext((0, dayEndScripts_2.jsReadOnlyMonitor)("hangfire", "06-12-2026"), env), true);
        strict_1.default.equal(calls[1][0], "/FAS/DayEndDetails/GetMessagesDayEnd?Dayenddate=06-12-2026");
        reject(Error("offline"));
    });
    (0, node_test_1.it)("only accepts Hangfire completion when both explicit signals are true", () => {
        const { monitor } = monitorContext();
        strict_1.default.equal(monitor.parse(200, JSON.stringify({ Messages: "True", ShowMessage: false }), "hangfire").completed, false);
        strict_1.default.equal(monitor.parse(200, JSON.stringify({ Messages: "True", ShowMessage: true }), "hangfire").completed, true);
    });
    (0, node_test_1.it)("uses a read-only test mode and persists submission before confirming in both implementations", () => {
        const base = node_path_1.default.resolve(__dirname, "../..");
        const native = node_fs_1.default.readFileSync(node_path_1.default.join(base, "plugins/withDayEndScheduler.js"), "utf8");
        const manual = node_fs_1.default.readFileSync(node_path_1.default.join(base, "src/erp/ErpProvider.tsx"), "utf8");
        const settings = node_fs_1.default.readFileSync(node_path_1.default.join(base, "app/settings.tsx"), "utf8");
        strict_1.default.ok(settings.includes('runTestAction("test_dayend")'));
        strict_1.default.ok(native.includes('if (mode == "auto_dayend") "test_dayend" else mode'));
        strict_1.default.ok(native.includes('if (mode == "test_dayend")'));
        strict_1.default.ok(native.includes('if (executionOwner != null) return null'));
        strict_1.default.ok(native.includes('if (record.optBoolean("submitted")) return false'));
        strict_1.default.ok(native.indexOf('DayEndAlarmScheduler.markSubmitted(this, "native")') < native.indexOf('jsClickSweetAlertConfirm("Yes", text)'));
        strict_1.default.ok(manual.indexOf('scheduler.markExecutionSubmitted()') < manual.indexOf('jsClickSweetAlertConfirm("Yes"'));
        strict_1.default.ok(manual.includes("if (!submitted) {"));
    });
});
(0, node_test_1.describe)("ERP 11-state session inspection and CAPTCHA readiness", () => {
    function runInspect(opts) {
        const mkEl = (visible = true, extra = {}) => ({
            style: {},
            classList: { contains: () => false },
            getBoundingClientRect: () => (visible ? { width: 100, height: 30 } : { width: 0, height: 0 }),
            querySelector: () => null,
            ...extra,
        });
        let confirmed = false;
        const swConfirm = opts.swalText
            ? mkEl(true, {
                textContent: opts.swalConfirmText || "Yes",
                click: () => {
                    confirmed = true;
                },
            })
            : null;
        const swPopup = opts.swalText
            ? mkEl(true, {
                textContent: opts.swalText,
                querySelector: (s) => (s.includes("confirm") ? swConfirm : null),
            })
            : null;
        const selectors = {
            'a[href="/Account/signout"]': opts.signOut ? mkEl(true) : null,
            "#UserName": opts.loginForm ? mkEl(true) : null,
            'button[value="Login"]': opts.loginForm ? mkEl(true) : null,
            "#imgCaptcha": opts.captchaSrc !== undefined || opts.loginForm
                ? mkEl(true, {
                    src: opts.captchaSrc ?? "https://mp.uniteerp.in/Account/ShowCaptchaImage",
                    currentSrc: opts.captchaSrc ?? "https://mp.uniteerp.in/Account/ShowCaptchaImage",
                    complete: opts.captchaComplete ?? true,
                    naturalWidth: opts.captchaWidth ?? 120,
                })
                : null,
            "#Captcha": opts.hiddenCaptcha !== undefined ? mkEl(false, { value: opts.hiddenCaptcha }) : null,
            ".error-msg": opts.errorText ? mkEl(true, { textContent: opts.errorText }) : null,
            ".sweet-alert.visible, .swal2-popup": swPopup,
            'li[id="2"]': opts.fasVisible ? mkEl(true) : null,
        };
        const env = {
            navigator: { onLine: opts.online ?? true },
            window: {
                location: {
                    href: `https://mp.uniteerp.in${opts.pathname ?? "/"}${opts.search ?? ""}`,
                    pathname: opts.pathname ?? "/",
                    search: opts.search ?? "",
                },
                getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
                __erpNet: 0,
                __erpAlerts: [],
            },
            document: {
                readyState: opts.readyState ?? "complete",
                title: opts.title ?? "MP Unite ERP",
                body: { innerText: opts.bodyText ?? "" },
                getElementById: () => null,
                querySelector: (sel) => selectors[sel] ?? null,
                querySelectorAll: (sel) => (selectors[sel] ? [selectors[sel]] : []),
            },
        };
        env.window.window = env.window;
        const raw = node_vm_1.default.runInNewContext((0, injectedJs_1.jsInspectErpSession)("#imgCaptcha", "#Captcha"), env);
        const parsed = JSON.parse(raw);
        const multiRaw = node_vm_1.default.runInNewContext((0, injectedJs_1.jsConfirmMultipleLoginIfPrompted)(), env);
        return { parsed, multi: JSON.parse(multiRaw), confirmed };
    }
    (0, node_test_1.it)("classifies network_unavailable, server_unavailable, multiple_login_confirm, and invalid_credentials", () => {
        strict_1.default.equal(runInspect({ online: false }).parsed.state, "network_unavailable");
        strict_1.default.equal(runInspect({ title: "Service Unavailable", bodyText: "503 Service Unavailable" }).parsed.state, "server_unavailable");
        const multi = runInspect({
            swalText: "User is already logged in on another browser. Terminate existing session?",
            swalConfirmText: "Yes",
        });
        strict_1.default.equal(multi.parsed.state, "multiple_login_confirm");
        strict_1.default.equal(multi.multi.confirmed, true);
        strict_1.default.equal(multi.confirmed, true);
        strict_1.default.equal(runInspect({ loginForm: true, errorText: "Invalid password or username" }).parsed.state, "invalid_credentials");
    });
    (0, node_test_1.it)("classifies dashboard_available, active_session, captcha_loading, login_form, session_expired, homepage_loading", () => {
        strict_1.default.equal(runInspect({ signOut: true, fasVisible: true }).parsed.state, "dashboard_available");
        strict_1.default.equal(runInspect({ signOut: true, fasVisible: false }).parsed.state, "active_session");
        strict_1.default.equal(runInspect({ loginForm: true, captchaComplete: false, captchaWidth: 0, captchaSrc: "about:blank" }).parsed.state, "captcha_loading");
        strict_1.default.equal(runInspect({ loginForm: true, captchaComplete: true, captchaWidth: 140, hiddenCaptcha: "AB12CD" }).parsed.state, "login_form");
        strict_1.default.equal(runInspect({ pathname: "/Account/Login", search: "?ReturnUrl=%2FWorkFlow%2FIndex" }).parsed.state, "session_expired");
        strict_1.default.equal(runInspect({ pathname: "/", signOut: false, loginForm: false }).parsed.state, "homepage_loading");
    });
    (0, node_test_1.it)("checks DOM complete, image.complete, image.naturalWidth > 0, valid src, and hidden #Captcha sync", () => {
        const mkEnv = (opts) => ({
            window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }) },
            document: {
                readyState: opts.readyState,
                querySelector: (sel) => sel === "#imgCaptcha"
                    ? { complete: opts.complete, naturalWidth: opts.width, currentSrc: opts.src, src: opts.src }
                    : sel === "#Captcha"
                        ? { value: opts.hidden }
                        : null,
                querySelectorAll: () => [],
            },
        });
        const loading = JSON.parse(node_vm_1.default.runInNewContext((0, injectedJs_1.jsCheckCaptchaReady)("#imgCaptcha", "#Captcha"), mkEnv({ readyState: "complete", complete: true, width: 0, src: "https://mp.uniteerp.in/c.png", hidden: "" })));
        strict_1.default.equal(loading.ready, false);
        strict_1.default.equal(loading.reason, "captcha_loading");
        const ready = JSON.parse(node_vm_1.default.runInNewContext((0, injectedJs_1.jsCheckCaptchaReady)("#imgCaptcha", "#Captcha"), mkEnv({ readyState: "complete", complete: true, width: 140, src: "https://mp.uniteerp.in/c.png", hidden: "X7Y8" })));
        strict_1.default.equal(ready.ready, true);
        strict_1.default.equal(ready.hiddenSynced, true);
        strict_1.default.equal(ready.naturalWidth, 140);
    });
});
(0, node_test_1.describe)("OEM battery guidance and Android native reliability upgrade invariants", () => {
    (0, node_test_1.it)("provides tailored English and Hindi guidance for major OEM vendors", () => {
        for (const vendor of ["Infinix", "motorola", "Xiaomi", "Samsung", "vivo", "OPPO", "realme", "Pixel"]) {
            const g = (0, schedulerHelpers_1.getOemBatteryGuidance)(vendor);
            strict_1.default.ok(g.vendor.length > 0);
            strict_1.default.ok(g.stepsEn.length > 20);
            strict_1.default.ok(g.stepsHi.length > 20);
        }
    });
    (0, node_test_1.it)("verifies native channels, User-Agent parity, overlay/WorkManager/guards, and Settings diagnostics", () => {
        const base = node_path_1.default.resolve(__dirname, "../..");
        const native = node_fs_1.default.readFileSync(node_path_1.default.join(base, "plugins/withDayEndScheduler.js"), "utf8");
        const settings = node_fs_1.default.readFileSync(node_path_1.default.join(base, "app/settings.tsx"), "utf8");
        const appJson = node_fs_1.default.readFileSync(node_path_1.default.join(base, "app.json"), "utf8");
        // 5 channels without setBypassDnd(true)
        for (const ch of [
            "pacs_dayend_progress",
            "pacs_dayend_reminders",
            "pacs_dayend_success",
            "pacs_dayend_failed",
            "pacs_dayend_attention",
        ]) {
            strict_1.default.ok(native.includes(ch), `Missing notification channel ${ch}`);
        }
        strict_1.default.equal(/setBypassDnd\s*\(\s*true\s*\)/.test(native), false);
        // WebView User-Agent parity and no cookie wipe on startup
        strict_1.default.equal(native.includes("PacsDayEndScheduler/1.0"), false);
        strict_1.default.ok(native.includes("CookieManager.getInstance()"));
        strict_1.default.ok(native.includes("CookieManager.getInstance().flush()"));
        // Overlay, WorkManager fallback, reboot/time receivers, delayed cross-day & duplicate date guards
        strict_1.default.ok(native.includes("Settings.canDrawOverlays"));
        strict_1.default.ok(native.includes("ACTION_MANAGE_OVERLAY_PERMISSION"));
        strict_1.default.ok(native.includes("TYPE_APPLICATION_OVERLAY"));
        strict_1.default.ok(native.includes("DayEndRescheduleWorker"));
        strict_1.default.ok(native.includes("android.intent.action.TIME_SET"));
        strict_1.default.ok(native.includes("android.intent.action.TIMEZONE_CHANGED"));
        strict_1.default.ok(native.includes("delayedCrossDay"));
        strict_1.default.ok(native.includes("isWorkingDateAlreadyCompleted"));
        strict_1.default.ok(native.includes("recordCompletedWorkingDate"));
        strict_1.default.ok(native.includes("SimpleDateFormat(\"HH:mm:ss\""));
        strict_1.default.ok(native.includes("updateSessionDiagnostics(patchJson: String, promise: Promise)"));
        strict_1.default.ok(native.includes('put("timestamp", System.currentTimeMillis())'));
        // App permissions in app.json
        strict_1.default.ok(appJson.includes("SYSTEM_ALERT_WINDOW"));
        strict_1.default.ok(appJson.includes("ACCESS_NETWORK_STATE"));
        // All 5 diagnostic buttons present in Settings
        for (const tid of [
            "diag-test-notification-btn",
            "diag-test-service-btn",
            "diag-test-session-btn",
            "diag-test-captcha-btn",
            "diag-test-readiness-btn",
        ]) {
            strict_1.default.ok(settings.includes(tid), `Missing Settings diagnostic button ${tid}`);
        }
    });
});
