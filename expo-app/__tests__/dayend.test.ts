import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { formatINR, parseErpNumber } from "../src/utils/currency";
import { compareNormalizedDates, formatDisplayDate, normalizeErpDate } from "../src/utils/date";
import { buildDayEndData } from "../src/utils/validation";
import {
  IsUserActive,
  isSubscriptionRecordActive,
  normalizeSubscriptionUsername,
  parseFirestoreSubscriptionDoc,
} from "../src/utils/subscription";
import { evaluateSweetAlertForDayEnd, verifyWorkingDateAdvancement } from "../src/erp/dayEndService";
import { jsClickExecuteDayEndButton, jsInspectDayEndDialogs } from "../src/erp/dayEndScripts";
import { SEL } from "../src/erp/constants";
import { LOGIN_FIXTURE_HTML } from "../src/erp/fixtures";
import {
  jsCheckCaptchaReady,
  jsConfirmMultipleLoginIfPrompted,
  jsInspectErpSession,
  jsLoginState,
  jsReadHiddenCaptcha,
} from "../src/erp/injectedJs";
import {
  computeNextAlarmTimestamp,
  formatTime12h,
  getOemBatteryGuidance,
  isDayEndDoneForToday,
} from "../src/utils/schedulerHelpers";
import type { RawExtractedDayEnd } from "../src/erp/types";

function makeValidRaw(overrides: Partial<RawExtractedDayEnd> = {}): RawExtractedDayEnd {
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

describe("Currency formatting and parsing", () => {
  it("parses Indian currency strings and rejects invalid strings", () => {
    assert.equal(parseErpNumber("₹1,12,238.00"), 112238);
    assert.equal(parseErpNumber("  "), null);
    assert.equal(parseErpNumber("N/A"), null);
  });

  it("formats Indian Rupee commas accurately", () => {
    assert.equal(formatINR(112238), "₹1,12,238");
    assert.equal(formatINR(1234567.5), "₹12,34,567.50");
    assert.equal(formatINR(null), "—");
  });
});

describe("Date normalization and advancement", () => {
  it("normalizes dd-MM-yyyy and yyyy-MM-dd", () => {
    assert.equal(normalizeErpDate("06-12-2026")?.iso, "2026-12-06");
    assert.equal(normalizeErpDate("2026-12-06")?.iso, "2026-12-06");
    assert.equal(normalizeErpDate("31-02-2026"), null);
  });

  it("compares dates accurately", () => {
    assert.equal(compareNormalizedDates("2026-12-06", "2026-12-07"), "advanced");
    assert.equal(compareNormalizedDates("2026-12-06", "2026-12-06"), "unchanged");
    assert.equal(compareNormalizedDates("2026-12-06", "2026-12-05"), "backwards");
  });

  it("formats display dates in English and Hindi", () => {
    assert.equal(formatDisplayDate("2026-12-06", "en"), "06 December 2026");
    assert.equal(formatDisplayDate("2026-12-06", "hi"), "06 दिसंबर 2026");
  });
});

describe("Day End validation and verification", () => {
  it("allows Day End when balanced and all 5 pending fields are zero", () => {
    const data = buildDayEndData(makeValidRaw());
    assert.equal(data.canExecuteDayEnd, true);
    assert.deepEqual(data.blockingReasons, []);
  });

  it("blocks Day End when any pending voucher field is positive", () => {
    const data = buildDayEndData(makeValidRaw({ pendingSales: "1" }));
    assert.equal(data.canExecuteDayEnd, false);
    assert.ok(data.blockingReasons.includes("pending_vouchers_found"));
  });

  it("blocks Day End when cash reconciliation fails", () => {
    const data = buildDayEndData(makeValidRaw({ closingBalance: "140000.00" }));
    assert.equal(data.canExecuteDayEnd, false);
    assert.ok(data.blockingReasons.includes("reconciliation_failed"));
  });

  it("blocks Day End when denomination is required and missing", () => {
    const data = buildDayEndData(makeValidRaw({ isDenominationRequired: true, denominationTotal: "" }));
    assert.equal(data.canExecuteDayEnd, false);
    assert.ok(data.blockingReasons.includes("denomination_required"));
  });

  it("verifies working date advancement after reload", () => {
    const nextData = buildDayEndData(makeValidRaw({ workingDate: "2026-12-07" }));
    const okOutcome = verifyWorkingDateAdvancement("2026-12-06", nextData);
    assert.equal(okOutcome.verified, true);
    assert.equal(okOutcome.status, "success");

    const sameData = buildDayEndData(makeValidRaw({ workingDate: "2026-12-06" }));
    const unchangedOutcome = verifyWorkingDateAdvancement("2026-12-06", sameData);
    assert.equal(unchangedOutcome.verified, false);
    assert.equal(unchangedOutcome.status, "unchanged");
  });

  it("classifies ERP SweetAlert confirmation and completion messages", () => {
    const confirm = evaluateSweetAlertForDayEnd(
      "Are you sure you want to perform Day End for 06-12-2026 ?",
      "",
      "2026-12-06",
    );
    assert.equal(confirm.action, "confirm_yes");

    const done = evaluateSweetAlertForDayEnd("Day ended successfully", "", "2026-12-06");
    assert.equal(done.action, "complete");
  });
});

describe("ERP WebView automation scripts", () => {
  it("targets #btnexecuteprocess and //a[@id='btnexecuteprocess'] and clicks via getElementById", () => {
    const script = jsClickExecuteDayEndButton();
    assert.ok(script.includes("document.getElementById('btnexecuteprocess')"));
    assert.ok(script.includes("//a[@id='btnexecuteprocess']"));
    assert.ok(script.includes("document.getElementById('btnexecuteprocess').click()"));
    assert.ok(script.includes("dayend_button_not_visible"));
    assert.ok(script.includes("dayend_button_disabled"));
  });

  it("monitors #divdayendmonitor status and completion", () => {
    const script = jsInspectDayEndDialogs();
    assert.ok(script.includes("#divdayendmonitor"));
    assert.ok(script.includes("hasFailure"));
    assert.ok(script.includes("isCompleted"));
  });
});

describe("Fail-closed username subscription allowlist", () => {
  it("normalizes usernames case-insensitively", () => {
    assert.equal(normalizeSubscriptionUsername("  PACS_SEC_01 "), "pacs_sec_01");
  });

  it("enforces active flag and expiry date", () => {
    assert.equal(isSubscriptionRecordActive({ active: true, expiresAt: "" }, "2026-12-06"), true);
    assert.equal(isSubscriptionRecordActive({ active: true, expiresAt: "2026-12-31" }, "2026-12-06"), true);
    assert.equal(isSubscriptionRecordActive({ active: true, expiresAt: "2026-12-05" }, "2026-12-06"), false);
    assert.equal(isSubscriptionRecordActive({ active: false, expiresAt: "2026-12-31" }, "2026-12-06"), false);
  });

  it("parses Firestore REST subscription documents strictly", () => {
    const parsed = parseFirestoreSubscriptionDoc({
      fields: {
        username: { stringValue: "PACS_SEC_01" },
        active: { booleanValue: true },
        expiresAt: { stringValue: "2027-03-31" },
      },
    });
    assert.deepEqual(parsed, {
      username: "PACS_SEC_01",
      active: true,
      expiresAt: "2027-03-31",
    });
    assert.equal(parseFirestoreSubscriptionDoc({ fields: {} }), null);
  });

  it("denies empty or malformed usernames without network", async () => {
    assert.equal(await IsUserActive(""), false);
    assert.equal(await IsUserActive("invalid user!"), false);
  });
});

describe("Hidden #Captcha auto-login support", () => {
  it("targets #Captcha hidden input in constants and login fixture", () => {
    assert.ok(SEL.hiddenCaptcha.includes("#Captcha"));
    assert.ok(LOGIN_FIXTURE_HTML.includes('id="Captcha"'));
    const script = jsReadHiddenCaptcha(SEL.hiddenCaptcha);
    assert.ok(script.includes("#Captcha"));
    assert.ok(script.includes(".value"));
  });

  it("includes WaitLoader checks for .loading-container and #resultLoading in login state", () => {
    const loginStateScript = jsLoginState();
    assert.ok(loginStateScript.includes("div.loading-container"));
    assert.ok(loginStateScript.includes("resultLoading"));
    assert.ok(loginStateScript.includes("idle"));
  });
});

describe("Daily Check & Auto Day End scheduler helpers", () => {
  it("formats 24-hour times into 12-hour AM/PM labels", () => {
    assert.equal(formatTime12h(0, 5), "12:05 AM");
    assert.equal(formatTime12h(12, 0), "12:00 PM");
    assert.equal(formatTime12h(20, 0), "08:00 PM");
    assert.equal(formatTime12h(22, 30), "10:30 PM");
  });

  it("treats ERP working date > today as done and <= today as pending", () => {
    assert.equal(isDayEndDoneForToday("2026-12-07", "2026-12-06"), "done");
    assert.equal(isDayEndDoneForToday("2026-12-06", "2026-12-06"), "pending");
    assert.equal(isDayEndDoneForToday("2026-12-05", "2026-12-06"), "pending");
    assert.equal(isDayEndDoneForToday(null, "2026-12-06"), "unknown");
  });

  it("schedules next daily alarm today if upcoming or tomorrow if past", () => {
    const morning = new Date(2026, 11, 6, 10, 0, 0).getTime();
    const sameDay = computeNextAlarmTimestamp(20, 0, morning);
    assert.equal(new Date(sameDay).getDate(), 6);
    assert.equal(new Date(sameDay).getHours(), 20);

    const lateNight = new Date(2026, 11, 6, 21, 0, 0).getTime();
    const nextDay = computeNextAlarmTimestamp(20, 0, lateNight);
    assert.equal(new Date(nextDay).getDate(), 7);
    assert.equal(new Date(nextDay).getHours(), 20);
  });
});

describe("Native Android DayEndForegroundService navigation sequence", () => {
  it("navigates via homepage -> /WorkFlow/Index -> li[id=2] -> Day End menu without direct DAY_END_URL loading", () => {
    const pluginPath = path.resolve(__dirname, "../../plugins/withDayEndScheduler.js");
    const src = fs.readFileSync(pluginPath, "utf8");

    assert.ok(src.includes('HOMEPAGE_URL = "https://mp.uniteerp.in/"'));
    assert.equal(src.includes("DAY_END_URL"), false);
    assert.equal(/loadUrl\([^)]*DayEndDetails/i.test(src), false);
    assert.ok(src.includes("MAX_LOGIN_ATTEMPTS = 2"));
    assert.ok(src.includes("OVERALL_TIMEOUT_MS = 900_000L"));
    assert.ok(src.includes('li[id="2"]'));
    assert.ok(src.includes("li.wf-20040 a"));
    assert.ok(src.includes('a[href*="/FAS/DayEndDetails/DayEndDetails"]'));
    assert.ok(src.includes("document.getElementById('btnexecuteprocess').click()"));
    assert.ok(src.includes("verifyingAfterExecution"));
  });

  it("does not self-block executeDayEnd pre-check with operation_in_progress before clicking #btnexecuteprocess", () => {
    const erpProviderPath = path.resolve(__dirname, "../../src/erp/ErpProvider.tsx");
    const src = fs.readFileSync(erpProviderPath, "utf8");

    assert.ok(src.includes("checkExecuting: false"));
    assert.ok(src.includes("updateUiStatus: false"));

    const blockedIfExecuting = buildDayEndData(makeValidRaw(), {
      sessionAuthenticated: true,
      dayEndPageLoaded: true,
      isExecuting: true,
    });
    assert.equal(blockedIfExecuting.canExecuteDayEnd, false);
    assert.ok(blockedIfExecuting.blockingReasons.includes("operation_in_progress"));

    const preCheckAllowed = buildDayEndData(makeValidRaw(), {
      sessionAuthenticated: true,
      dayEndPageLoaded: true,
      isExecuting: false,
    });
    assert.equal(preCheckAllowed.canExecuteDayEnd, true);

    const clickScript = jsClickExecuteDayEndButton();
    assert.ok(clickScript.includes("scrollIntoView"));
    assert.ok(clickScript.includes('[id="btnexecuteprocess"]'));
    const inspectScript = jsInspectDayEndDialogs();
    assert.ok(inspectScript.includes(".swal2-popup"));
    assert.ok(inspectScript.includes("window.__erpAlerts"));
  });
});




import vm from "node:vm";
import { jsClickSweetAlertConfirm, jsInstallDayEndMonitor, jsReadOnlyMonitor } from "../src/erp/dayEndScripts";

describe("Mocked ERP Day End execution evidence", () => {
  it("rejects wrong, absent and malformed confirmation dates", () => {
    for (const suffix of ["", "7/12/2026", "31/02/2026"]) {
      assert.notEqual(evaluateSweetAlertForDayEnd("Are you sure you want to perform Day End for " + suffix, "", "2026-12-06").action, "confirm_yes");
    }
    assert.equal(evaluateSweetAlertForDayEnd("Are you sure you want to perform Day End for 6/12/2026", "", "2026-12-06").action, "confirm_yes");
  });

  it("treats started and CAMS popups separately from success", () => {
    assert.equal(evaluateSweetAlertForDayEnd("Day End Process is initialized", "", "2026-12-06").action, "dismiss_continue");
    assert.equal(evaluateSweetAlertForDayEnd("Day End process started", "", "2026-12-06").action, "dismiss_continue");
    assert.equal(evaluateSweetAlertForDayEnd("The audit request has been sent to CAMS.", "", "2026-12-06").action, "dismiss_continue");
    assert.equal(evaluateSweetAlertForDayEnd("ERP Error: unavailable", "", "2026-12-06").action, "fail");
    assert.equal(evaluateSweetAlertForDayEnd("Day ended successfully", "", "2026-12-06").action, "complete");
  });

  it("clicks Yes and then OK only when the actual visible button and message match", () => {
    let count = 0;
    const title = { textContent: "Are you sure you want to perform Day End for 06-12-2026?" };
    const btn = { textContent: "Yes", getBoundingClientRect: () => ({ width: 10, height: 10 }), click: () => { count++; btn.textContent = "OK"; title.textContent = "Day End Process is initialized"; } };
    const sw = { getBoundingClientRect: () => ({ width: 10, height: 10 }), querySelector: (s: string) => s.startsWith("h2") ? title : s.startsWith("button.confirm") ? btn : null };
    const env = { document: { querySelector: () => sw }, window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }) } };
    assert.equal(vm.runInNewContext(jsClickSweetAlertConfirm("OK", title.textContent), env), false);
    const originalTitle = title.textContent;
    assert.equal(vm.runInNewContext(jsClickSweetAlertConfirm("Yes", originalTitle), env), true);
    assert.equal(vm.runInNewContext(jsClickSweetAlertConfirm("Yes", originalTitle), env), false);
    assert.equal(vm.runInNewContext(jsClickSweetAlertConfirm("OK", title.textContent), env), true);
    assert.equal(count, 2);
  });

  it("blocks missing balances, unreadable pending counts and fractional voucher counts", () => {
    for (const input of [{ receipts: null }, { payments: "" }, { pendingGeneral: "N/A" }, { pendingSales: "0.5" }]) {
      assert.equal(buildDayEndData(makeValidRaw(input)).canExecuteDayEnd, false);
    }
  });

  function monitorContext(fetcher?: (...args: any[]) => Promise<any>) {
    class MockXhr { open() {} send() {} }
    const window: any = {};
    const calls: any[] = [];
    const env = { window, XMLHttpRequest: MockXhr, document: { querySelector: () => null },
      fetch: (...args: any[]) => { calls.push(args); return fetcher ? fetcher(...args) : Promise.reject(Error("offline")); } };
    vm.runInNewContext(jsInstallDayEndMonitor(), env);
    return { monitor: window.__pacsMonitor, env, calls };
  }

  it("parses delayed completion, wrapped JSON, ShowMessage and audit status", () => {
    const { monitor } = monitorContext();
    const first = monitor.parse(200, JSON.stringify({ Messages: [{ IsDayEndCompleted: false }], ShowMessage: false }), "normal");
    assert.equal(first.ok, true);
    assert.equal(first.completed, false);
    const next = monitor.parse(200, JSON.stringify(JSON.stringify({ Messages: [{ IsDayEndCompleted: true }], ShowMessage: true, CAMSReadyforAudit: true })), "normal");
    assert.equal(next.completed, true);
    assert.equal(next.showMessage, true);
    assert.equal(next.cams, true);
  });

  it("rejects invalid JSON, malformed payloads, expired sessions, and failed HTTP", () => {
    const { monitor } = monitorContext();
    for (const [status, body, error] of [
      [200, "{", "invalid_monitoring_response"],
      [200, '{"Messages":[],"ShowMessage":"maybe"}', "invalid_monitoring_response"],
      [200, "<html>login</html>", "session_expired"],
      [401, "Unauthorized", "session_expired"],
      [503, "", "HTTP 503"],
      [0, "", "network_interruption"],
    ] as const) {
      const r = monitor.parse(status, body, "normal");
      assert.equal(r.ok, false);
      assert.equal(r.completed, false);
      assert.equal(r.error, error);
    }
  });

  it("polls one GET at a time and recovers from network interruption", async () => {
    let reject!: (reason: Error) => void;
    const { monitor, env, calls } = monitorContext(() => new Promise((_res, rej) => { reject = rej; }));
    assert.equal(vm.runInNewContext(jsReadOnlyMonitor("normal", "06-12-2026"), env), true);
    assert.equal(vm.runInNewContext(jsReadOnlyMonitor("normal", "06-12-2026"), env), false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "/FAS/DayEndMoniter/GetMessages");
    reject(Error("offline"));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(monitor.last.error, "network_interruption");
    assert.equal(monitor.busy, false);
    assert.equal(vm.runInNewContext(jsReadOnlyMonitor("hangfire", "06-12-2026"), env), true);
    assert.equal(calls[1][0], "/FAS/DayEndDetails/GetMessagesDayEnd?Dayenddate=06-12-2026");
    reject(Error("offline"));
  });

  it("only accepts Hangfire completion when both explicit signals are true", () => {
    const { monitor } = monitorContext();
    assert.equal(monitor.parse(200, JSON.stringify({ Messages: "True", ShowMessage: false }), "hangfire").completed, false);
    assert.equal(monitor.parse(200, JSON.stringify({ Messages: "True", ShowMessage: true }), "hangfire").completed, true);
  });

  it("uses a read-only test mode and persists submission before confirming in both implementations", () => {
    const base = path.resolve(__dirname, "../..");
    const native = fs.readFileSync(path.join(base, "plugins/withDayEndScheduler.js"), "utf8");
    const manual = fs.readFileSync(path.join(base, "src/erp/ErpProvider.tsx"), "utf8");
    const settings = fs.readFileSync(path.join(base, "app/settings.tsx"), "utf8");
    assert.ok(settings.includes('runTestAction("test_dayend")'));
    assert.ok(native.includes('if (mode == "auto_dayend") "test_dayend" else mode'));
    assert.ok(native.includes('if (mode == "test_dayend")'));
    assert.ok(native.includes('if (executionOwner != null) return null'));
    assert.ok(native.includes('if (record.optBoolean("submitted")) return false'));
    assert.ok(native.indexOf('DayEndAlarmScheduler.markSubmitted(this, "native")') < native.indexOf('jsClickSweetAlertConfirm("Yes", text)'));
    assert.ok(manual.indexOf('scheduler.markExecutionSubmitted()') < manual.indexOf('jsClickSweetAlertConfirm("Yes"'));
    assert.ok(manual.includes("if (!submitted) {"));
  });
});

describe("ERP 11-state session inspection and CAPTCHA readiness", () => {
  function runInspect(opts: {
    online?: boolean;
    readyState?: string;
    title?: string;
    bodyText?: string;
    pathname?: string;
    search?: string;
    signOut?: boolean;
    loginForm?: boolean;
    fasVisible?: boolean;
    captchaComplete?: boolean;
    captchaWidth?: number;
    captchaSrc?: string;
    hiddenCaptcha?: string;
    errorText?: string;
    swalText?: string;
    swalConfirmText?: string;
  }) {
    const mkEl = (visible = true, extra: Record<string, any> = {}) => ({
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
          querySelector: (s: string) => (s.includes("confirm") ? swConfirm : null),
        })
      : null;
    const selectors: Record<string, any> = {
      'a[href="/Account/signout"]': opts.signOut ? mkEl(true) : null,
      "#UserName": opts.loginForm ? mkEl(true) : null,
      'button[value="Login"]': opts.loginForm ? mkEl(true) : null,
      "#imgCaptcha":
        opts.captchaSrc !== undefined || opts.loginForm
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
    const env: any = {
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
        querySelector: (sel: string) => selectors[sel] ?? null,
        querySelectorAll: (sel: string) => (selectors[sel] ? [selectors[sel]] : []),
      },
    };
    env.window.window = env.window;
    const raw = vm.runInNewContext(jsInspectErpSession("#imgCaptcha", "#Captcha"), env);
    const parsed = JSON.parse(raw);
    const multiRaw = vm.runInNewContext(jsConfirmMultipleLoginIfPrompted(), env);
    return { parsed, multi: JSON.parse(multiRaw), confirmed };
  }

  it("classifies network_unavailable, server_unavailable, multiple_login_confirm, and invalid_credentials", () => {
    assert.equal(runInspect({ online: false }).parsed.state, "network_unavailable");
    assert.equal(
      runInspect({ title: "Service Unavailable", bodyText: "503 Service Unavailable" }).parsed.state,
      "server_unavailable",
    );
    const multi = runInspect({
      swalText: "User is already logged in on another browser. Terminate existing session?",
      swalConfirmText: "Yes",
    });
    assert.equal(multi.parsed.state, "multiple_login_confirm");
    assert.equal(multi.multi.confirmed, true);
    assert.equal(multi.confirmed, true);
    assert.equal(
      runInspect({ loginForm: true, errorText: "Invalid password or username" }).parsed.state,
      "invalid_credentials",
    );
  });

  it("classifies dashboard_available, active_session, captcha_loading, login_form, session_expired, homepage_loading", () => {
    assert.equal(runInspect({ signOut: true, fasVisible: true }).parsed.state, "dashboard_available");
    assert.equal(runInspect({ signOut: true, fasVisible: false }).parsed.state, "active_session");
    assert.equal(
      runInspect({ loginForm: true, captchaComplete: false, captchaWidth: 0, captchaSrc: "about:blank" }).parsed.state,
      "captcha_loading",
    );
    assert.equal(
      runInspect({ loginForm: true, captchaComplete: true, captchaWidth: 140, hiddenCaptcha: "AB12CD" }).parsed.state,
      "login_form",
    );
    assert.equal(
      runInspect({ pathname: "/Account/Login", search: "?ReturnUrl=%2FWorkFlow%2FIndex" }).parsed.state,
      "session_expired",
    );
    assert.equal(runInspect({ pathname: "/", signOut: false, loginForm: false }).parsed.state, "homepage_loading");
  });

  it("checks DOM complete, image.complete, image.naturalWidth > 0, valid src, and hidden #Captcha sync", () => {
    const mkEnv = (opts: { readyState: string; complete: boolean; width: number; src: string; hidden: string }) => ({
      window: { getComputedStyle: () => ({ display: "block", visibility: "visible" }) },
      document: {
        readyState: opts.readyState,
        querySelector: (sel: string) =>
          sel === "#imgCaptcha"
            ? { complete: opts.complete, naturalWidth: opts.width, currentSrc: opts.src, src: opts.src }
            : sel === "#Captcha"
              ? { value: opts.hidden }
              : null,
        querySelectorAll: () => [],
      },
    });
    const loading = JSON.parse(
      vm.runInNewContext(
        jsCheckCaptchaReady("#imgCaptcha", "#Captcha"),
        mkEnv({ readyState: "complete", complete: true, width: 0, src: "https://mp.uniteerp.in/c.png", hidden: "" }),
      ),
    );
    assert.equal(loading.ready, false);
    assert.equal(loading.reason, "captcha_loading");

    const ready = JSON.parse(
      vm.runInNewContext(
        jsCheckCaptchaReady("#imgCaptcha", "#Captcha"),
        mkEnv({ readyState: "complete", complete: true, width: 140, src: "https://mp.uniteerp.in/c.png", hidden: "X7Y8" }),
      ),
    );
    assert.equal(ready.ready, true);
    assert.equal(ready.hiddenSynced, true);
    assert.equal(ready.naturalWidth, 140);
  });
});

describe("OEM battery guidance and Android native reliability upgrade invariants", () => {
  it("provides tailored English and Hindi guidance for major OEM vendors", () => {
    for (const vendor of ["Infinix", "motorola", "Xiaomi", "Samsung", "vivo", "OPPO", "realme", "Pixel"]) {
      const g = getOemBatteryGuidance(vendor);
      assert.ok(g.vendor.length > 0);
      assert.ok(g.stepsEn.length > 20);
      assert.ok(g.stepsHi.length > 20);
    }
  });

  it("verifies native channels, User-Agent parity, overlay/WorkManager/guards, and Settings diagnostics", () => {
    const base = path.resolve(__dirname, "../..");
    const native = fs.readFileSync(path.join(base, "plugins/withDayEndScheduler.js"), "utf8");
    const settings = fs.readFileSync(path.join(base, "app/settings.tsx"), "utf8");
    const appJson = fs.readFileSync(path.join(base, "app.json"), "utf8");

    // 5 channels without setBypassDnd(true)
    for (const ch of [
      "pacs_dayend_progress",
      "pacs_dayend_reminders",
      "pacs_dayend_success",
      "pacs_dayend_failed",
      "pacs_dayend_attention",
    ]) {
      assert.ok(native.includes(ch), `Missing notification channel ${ch}`);
    }
    assert.equal(/setBypassDnd\s*\(\s*true\s*\)/.test(native), false);

    // WebView User-Agent parity and no cookie wipe on startup
    assert.equal(native.includes("PacsDayEndScheduler/1.0"), false);
    assert.ok(native.includes("CookieManager.getInstance()"));
    assert.ok(native.includes("CookieManager.getInstance().flush()"));

    // Overlay, WorkManager fallback, reboot/time receivers, delayed cross-day & duplicate date guards
    assert.ok(native.includes("Settings.canDrawOverlays"));
    assert.ok(native.includes("ACTION_MANAGE_OVERLAY_PERMISSION"));
    assert.ok(native.includes("TYPE_APPLICATION_OVERLAY"));
    assert.ok(native.includes("DayEndRescheduleWorker"));
    assert.ok(native.includes("android.intent.action.TIME_SET"));
    assert.ok(native.includes("android.intent.action.TIMEZONE_CHANGED"));
    assert.ok(native.includes("delayedCrossDay"));
    assert.ok(native.includes("isWorkingDateAlreadyCompleted"));
    assert.ok(native.includes("recordCompletedWorkingDate"));
    assert.ok(native.includes("SimpleDateFormat(\"HH:mm:ss\""));
    assert.ok(native.includes("updateSessionDiagnostics(patchJson: String, promise: Promise)"));
    assert.ok(native.includes('put("timestamp", System.currentTimeMillis())'));

    // App permissions in app.json
    assert.ok(appJson.includes("SYSTEM_ALERT_WINDOW"));
    assert.ok(appJson.includes("ACCESS_NETWORK_STATE"));

    // All 5 diagnostic buttons present in Settings
    for (const tid of [
      "diag-test-notification-btn",
      "diag-test-service-btn",
      "diag-test-session-btn",
      "diag-test-captcha-btn",
      "diag-test-readiness-btn",
    ]) {
      assert.ok(settings.includes(tid), `Missing Settings diagnostic button ${tid}`);
    }
  });
});

