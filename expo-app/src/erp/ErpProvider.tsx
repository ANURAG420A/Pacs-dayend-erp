import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type WebView from "react-native-webview";
import type { WebViewNavigation } from "react-native-webview";
import { Ionicons } from "@react-native-vector-icons/ionicons";

import ErpWebView from "./ErpWebView";
import { makeStyles, useTheme } from "@/src/theme";
import { storage } from "@/src/utils/storage";
import { IsUserActive, getTodayIsoIst } from "@/src/utils/subscription";
import {
  isDayEndDoneForToday,
  type LastScheduledRun,
  type SchedulerJobMode,
} from "@/src/utils/schedulerHelpers";
import { scheduler } from "@/src/utils/scheduler";
import { devLog } from "@/src/utils/logger";
import { canStartExecution, isOperationActive } from "@/src/utils/validation";
import {
  DAY_END_URL,
  DASHBOARD_URL,
  DEFAULT_NAVIGATION_TIMEOUT_MS,
  DEFAULT_OPERATION_TIMEOUT_MS,
  ENGLISH_LANG_VALUE,
  ERP_ORIGIN,
  LOGIN_URL,
  SEL,
} from "./constants";
import { buildDayEndFixtureHtml, LOGIN_FIXTURE_HTML } from "./fixtures";
import * as J from "./injectedJs";
import * as DE from "./dayEndScripts";
import {
  evaluateSweetAlertForDayEnd,
  parseExtractedPayload,
  verifyWorkingDateAdvancement,
} from "./dayEndService";
import {
  isIdle,
  parseJson,
  sanitizeLog,
  type ActivityEntry,
  type Alert,
  type LogKey,
  type Watch,
} from "./replies";
import type {
  ConnectionStatus,
  DayEndData,
  DayEndExecutionResult,
  DayEndStatus,
  ErpEvalResult,
  ExecutionPhase,
  RawExtractedDayEnd,
} from "./types";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Target =
  | { kind: "url"; url: string }
  | { kind: "fixture"; which: "login" | "dayend"; fixtureDate?: string };

export type ErpContextValue = {
  pageUrl: string;
  pageReady: boolean;
  loadSeq: number;
  netError: string | null;
  showOriginal: boolean;
  websiteSeq: number;
  testMode: boolean;
  sessionExpired: boolean;
  dayEndStatus: DayEndStatus;
  connectionStatus: ConnectionStatus;
  dayEndData: DayEndData | null;
  lastError: string | null;
  lastExecutionResult: DayEndExecutionResult | null;
  loggedInUser: string | null;
  activity: ActivityEntry[];
  setTestMode: (on: boolean) => void;
  setShowOriginal: (v: boolean) => void;
  resetSessionExpired: () => void;
  reload: () => void;
  clearSession: () => Promise<void>;
  goLogin: () => Promise<void>;
  prepareLogin: (
    username: string,
    password: string,
  ) => Promise<{ ok: boolean; hasLoginForm: boolean; captcha: string | null; hiddenCaptcha: string | null }>;
  login: (u: string, p: string, captcha: string) => Promise<ErpEvalResult>;
  autoLoginWithCaptcha: (u: string, p: string) => Promise<ErpEvalResult>;
  refreshCaptcha: () => Promise<string | null>;
  getCaptcha: () => Promise<string | null>;
  getHiddenCaptcha: () => Promise<string | null>;
  navigateAndLoadDayEnd: () => Promise<{ ok: boolean; data?: DayEndData; error?: string }>;
  refreshDayEndData: () => Promise<{ ok: boolean; data?: DayEndData; error?: string }>;
  executeDayEnd: (
    originalWorkingDate: string,
    timeoutMs?: number,
  ) => Promise<DayEndExecutionResult>;
  verifyResumeState: () => Promise<void>;
  setConfirmingState: (active: boolean) => void;
  runScheduledJobInWebView: (
    mode: SchedulerJobMode,
    username: string,
    password: string,
  ) => Promise<LastScheduledRun>;
};

const ErpContext = createContext<ErpContextValue | null>(null);

export function useErp(): ErpContextValue {
  const v = useContext(ErpContext);
  if (!v) throw new Error("useErp must be used inside ErpProvider");
  return v;
}

export function ErpProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useStyles();

  const webRef = useRef<WebView>(null);
  const pending = useRef(new Map<number, { resolve: (v: ErpEvalResult) => void }>());
  const evalSeq = useRef(0);
  const busyRef = useRef(false);
  const executingRef = useRef(false);
  const flowActiveRef = useRef(false);
  const schedJobRef = useRef(false);
  const testModeRef = useRef(false);
  const fixtureAdvancedRef = useRef(false);
  const targetRef = useRef<Target>({ kind: "url", url: LOGIN_URL });
  const pageUrlRef = useRef<string>(LOGIN_URL);
  const fixtureSeq = useRef(0);
  const statusRef = useRef<DayEndStatus>("disconnected");
  const phaseRef = useRef<ExecutionPhase>("IDLE");

  const [pageUrl, setPageUrl] = useState<string>(LOGIN_URL);
  const [pageReady, setPageReady] = useState(false);
  const [netError, setNetError] = useState<string | null>(null);
  const [showOriginal, setShowOriginalState] = useState(false);
  const [testMode, setTestModeState] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [dayEndStatus, setDayEndStatusState] = useState<DayEndStatus>("disconnected");
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  const [dayEndData, setDayEndData] = useState<DayEndData | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastExecutionResult, setLastExecutionResult] = useState<DayEndExecutionResult | null>(null);
  const [loggedInUser, setLoggedInUser] = useState<string | null>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [fixtureKey, setFixtureKey] = useState(0);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [websiteSeq, setWebsiteSeq] = useState(0);
  const [loadSeq, setLoadSeq] = useState(0);
  const loadSeqRef = useRef(0);

  const updateStatus = useCallback((next: DayEndStatus) => {
    statusRef.current = next;
    const phase: Partial<Record<DayEndStatus, ExecutionPhase>> = {
      disconnected: "CONNECTING", logging_in: "LOGGING_IN", navigating: "NAVIGATING_TO_FAS",
      loading_data: "READING_LIVE_DATA", ready: "READY", blocked: "BLOCKED", confirming: "WAITING_FOR_CONFIRMATION",
      verifying: "VERIFYING_NEW_DATE", success: "SUCCESS", uncertain: "VERIFICATION_PENDING", failed: "FAILED",
    };
    if (phase[next]) phaseRef.current = phase[next]!;
    setDayEndStatusState(next);
  }, []);

  useEffect(() => {
    devLog("ERP", "WebView initialized");
    storage.getItem("erp_test_mode", false as boolean).then((v) => {
      if (v === true) {
        testModeRef.current = true;
        fixtureAdvancedRef.current = false;
        targetRef.current = { kind: "fixture", which: "login" };
        fixtureSeq.current += 1;
        setFixtureKey(fixtureSeq.current);
        setTestModeState(true);
        setPageUrl(LOGIN_URL);
        pageUrlRef.current = LOGIN_URL;
      }
    });
  }, []);

  const evalJs = useCallback((expr: string, timeoutMs = 20000): Promise<ErpEvalResult> => {
    return new Promise((resolve) => {
      const id = ++evalSeq.current;
      const timer = setTimeout(() => {
        const p = pending.current.get(id);
        if (p) {
          pending.current.delete(id);
          resolve({ ok: false, error: "timeout" });
        }
      }, timeoutMs);
      pending.current.set(id, {
        resolve: (v: ErpEvalResult) => {
          clearTimeout(timer);
          resolve(v);
        },
      });
      const script =
        "(async function(){var __id=" +
        id +
        ";try{var __r=await (" +
        expr +
        ");window.ReactNativeWebView.postMessage(JSON.stringify({__erpId:__id,ok:true,result:__r===undefined?null:__r}));}catch(e){window.ReactNativeWebView.postMessage(JSON.stringify({__erpId:__id,ok:false,error:String(e&&e.message||e)}));}})();true;";
      webRef.current?.injectJavaScript(script);
    });
  }, []);

  const waitForJs = useCallback(
    async (expr: string, timeoutMs = 30000, intervalMs = 600): Promise<ErpEvalResult> => {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        const r = await evalJs(expr, intervalMs + 8000);
        if (r.ok && r.result) return r;
        if (Date.now() < end) await sleep(intervalMs);
      }
      return { ok: false, error: "timeout" };
    },
    [evalJs],
  );

  const withBusy = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> => {
    if (busyRef.current) return { ok: false, error: "busy" };
    busyRef.current = true;
    try {
      return await fn();
    } finally {
      busyRef.current = false;
    }
  }, []);

  const navigate = useCallback((url: string) => {
    if (!url.startsWith(ERP_ORIGIN)) {
      devLog("NAVIGATION", "Blocked untrusted navigation target");
      return;
    }
    setNetError(null);
    setPageReady(false);
    pageUrlRef.current = url;
    setPageUrl(url);
    targetRef.current = { kind: "url", url };
    webRef.current?.injectJavaScript("window.location.href=" + JSON.stringify(url) + ";true;");
  }, []);

  const loadFixture = useCallback((which: "login" | "dayend") => {
    setNetError(null);
    setPageReady(false);
    fixtureSeq.current += 1;
    setFixtureKey(fixtureSeq.current);
    const url = which === "login" ? LOGIN_URL : DAY_END_URL;
    pageUrlRef.current = url;
    setPageUrl(url);
    targetRef.current = {
      kind: "fixture",
      which,
      fixtureDate: fixtureAdvancedRef.current ? "2026-12-07" : "2026-12-06",
    };
  }, []);

  const reload = useCallback(() => {
    setNetError(null);
    if (targetRef.current.kind === "fixture") {
      loadFixture(targetRef.current.which);
    } else {
      setPageReady(false);
      webRef.current?.reload();
    }
  }, [loadFixture]);

  const handleShouldLoad = useCallback((req: { url?: string }) => {
    const u = req.url || "";
    return (
      u.startsWith(ERP_ORIGIN) ||
      u.startsWith("data:") ||
      u.startsWith("about:") ||
      u.startsWith("blob:")
    );
  }, []);

  const handleNav = useCallback(
    (nav: WebViewNavigation) => {
      if (nav.url) {
        pageUrlRef.current = nav.url;
        setPageUrl(nav.url);
      }
      setCanGoBack(!!nav.canGoBack);
      setCanGoForward(!!nav.canGoForward);

      if (
        !testModeRef.current &&
        flowActiveRef.current &&
        nav.url &&
        nav.url.startsWith(ERP_ORIGIN) &&
        !nav.url.includes("/WorkFlow") &&
        !nav.url.includes("/FAS")
      ) {
        flowActiveRef.current = false;
        setSessionExpired(true);
        setConnectionStatus("session_expired");
        updateStatus("session_expired");
      }
    },
    [updateStatus],
  );

  const handleLoadEnd = useCallback((e: any) => {
    const url: string = e?.nativeEvent?.url || "";
    if (url && targetRef.current.kind === "url") {
      pageUrlRef.current = url;
      setPageUrl(url);
    }
    setPageReady(true);
    setNetError(null);
    loadSeqRef.current += 1;
    setLoadSeq(loadSeqRef.current);
  }, []);

  const handleError = useCallback((e: any) => {
    const desc = e?.nativeEvent?.description;
    if (desc) {
      setNetError(String(desc));
      setConnectionStatus("failed");
    }
  }, []);

  const handleRenderGone = useCallback(() => {
    webRef.current?.reload();
  }, []);

  const handleMessage = useCallback((e: any) => {
    let data: any;
    try {
      data = JSON.parse(String(e?.nativeEvent?.data ?? ""));
    } catch {
      return;
    }
    if (data && typeof data.__erpId === "number") {
      const p = pending.current.get(data.__erpId);
      if (p) {
        pending.current.delete(data.__erpId);
        p.resolve(
          data.ok
            ? { ok: true, result: data.result }
            : { ok: false, error: String(data.error || "error") },
        );
      }
    }
  }, []);

  const log = useCallback(
    (key: LogKey, kind: ActivityEntry["kind"] = "info", detail?: string) => {
      const clean = detail ? sanitizeLog(detail).slice(0, 160) : undefined;
      setActivity((a) => [{ at: Date.now(), key, kind, detail: clean }, ...a].slice(0, 20));
    },
    [],
  );

  const expired = useCallback((): { ok: false; error: "session_expired" } => {
    flowActiveRef.current = false;
    setSessionExpired(true);
    setConnectionStatus("session_expired");
    updateStatus("session_expired");
    log("sessionExpired", "error");
    return { ok: false, error: "session_expired" };
  }, [log, updateStatus]);

  const startWatch = useCallback(
    async (clearErrors: boolean): Promise<Watch> => {
      await evalJs(J.jsInstallHooks(), 5000);
      if (clearErrors) await evalJs(J.jsClearErrors(), 5000);
      const s = parseJson(await evalJs(J.jsMessages(), 6000));
      return {
        seq: Number(s?.seq || 0),
        before: new Set<string>((s?.texts as string[]) || []),
      };
    },
    [evalJs],
  );

  const waitIdle = useCallback(
    async (timeoutMs: number) => {
      await evalJs(J.jsInstallHooks(), 5000);
      const end = Date.now() + timeoutMs;
      let idleReads = 0;
      while (Date.now() < end) {
        const st = parseJson(await evalJs(J.jsMessages(), 6000));
        idleReads = st && isIdle(st) ? idleReads + 1 : 0;
        if (idleReads >= 2) return true;
        await sleep(350);
      }
      return false;
    },
    [evalJs],
  );

  const verifyLoggedInSubscription = useCallback(async (): Promise<{
    ok: boolean;
    username?: string;
    error?: string;
  }> => {
    const userRes = await evalJs(J.jsExtractLoggedInUsername(), 8000);
    const uname =
      userRes.ok && typeof userRes.result === "string" ? userRes.result.trim() : "";

    if (!uname) {
      return { ok: false, error: "user_verify_failed" };
    }
    setLoggedInUser(uname);
    const active = await IsUserActive(uname);
    if (!active) {
      setDayEndData(null);
      return { ok: false, error: "subscription_inactive" };
    }
    return { ok: true, username: uname };
  }, [evalJs]);

  const getCaptcha = useCallback(async (): Promise<string | null> => {
    const r = await evalJs(J.jsCaptchaDataUrl(SEL.captchaImg), 15000);
    return r.ok && typeof r.result === "string" ? r.result : null;
  }, [evalJs]);

  const getHiddenCaptcha = useCallback(async (): Promise<string | null> => {
    const r = await evalJs(J.jsReadHiddenCaptcha(SEL.hiddenCaptcha), 6000);
    const val = r.ok && typeof r.result === "string" ? r.result.trim() : "";
    return val || null;
  }, [evalJs]);

  const prepareLogin = useCallback(
    async (username: string, password: string) => {
      const w = await waitForJs(
        "(function(){return !!document.querySelector('" + SEL.userName + "');})()",
        10000,
        500,
      );
      if (!w.ok) {
        const st = parseJson(await evalJs(J.jsLoginState(), 8000));
        if (st && st.ready && !st.form) {
          return { ok: true as const, hasLoginForm: false, captcha: null, hiddenCaptcha: null };
        }
        return { ok: false as const, hasLoginForm: false, captcha: null, hiddenCaptcha: null };
      }
      await waitIdle(10000);
      if (username) await evalJs(J.jsSetInput(SEL.userName, username));
      if (password) await evalJs(J.jsSetInput(SEL.password, password));
      await evalJs(J.jsSetInput(SEL.language, ENGLISH_LANG_VALUE));
      const [captcha, hiddenCaptcha] = await Promise.all([getCaptcha(), getHiddenCaptcha()]);
      return { ok: true as const, hasLoginForm: true, captcha, hiddenCaptcha };
    },
    [evalJs, getCaptcha, getHiddenCaptcha, waitForJs, waitIdle],
  );

  const refreshCaptcha = useCallback(async (): Promise<string | null> => {
    await evalJs(J.jsRefreshCaptcha(SEL.captchaImg, SEL.captchaRefresh), 12000);
    return getCaptcha();
  }, [evalJs, getCaptcha]);

  const setAndNext = useCallback(
    async (sel: string, value: string, idleMs = 15000) => {
      await evalJs(J.jsInstallHooks(), 5000);
      const r = parseJson(await evalJs(J.jsSetInputAndNext(sel, value)));
      if (!r?.ok) return false;
      await waitIdle(idleMs);
      return true;
    },
    [evalJs, waitIdle],
  );

  const login = useCallback(
    (u: string, p: string, captcha: string) =>
      withBusy(async (): Promise<ErpEvalResult> => {
        updateStatus("logging_in");
        setConnectionStatus("connecting");
        devLog("LOGIN", "Authentication started");

        const active = await IsUserActive(u);
        if (!active) {
          updateStatus("disconnected");
          setConnectionStatus("failed");
          return { ok: false, error: "subscription_inactive" };
        }

        const resolvedCaptcha = captcha.trim() || (await getHiddenCaptcha()) || "";
        await waitIdle(10000);
        const w = await startWatch(true);
        await setAndNext(SEL.userName, u, 8000);
        await setAndNext(SEL.password, p, 8000);
        await setAndNext(SEL.language, ENGLISH_LANG_VALUE, 6000);
        if (resolvedCaptcha) await setAndNext(SEL.captchaInput, resolvedCaptcha, 6000);
        await waitIdle(6000);

        const click = await evalJs(J.jsClick(SEL.loginButton));
        if (!click.ok || !click.result) {
          log("stepFailed", "error", SEL.loginButton);
          updateStatus("disconnected");
          setConnectionStatus("failed");
          return { ok: false, error: "login_button_missing" };
        }
        log("loggingIn");

        const end = Date.now() + 45000;
        while (Date.now() < end) {
          await sleep(750);
          const st = parseJson(await evalJs(J.jsLoginState(), 6000));
          if (!st) continue;
          const alerts = ((st.alerts as Alert[]) || [])
            .filter((a) => a.s > w.seq)
            .map((a) => a.t.trim())
            .filter(Boolean);
          const err = String(st.error || "") || alerts[0];
          if (err) {
            log("loginFailed", "error", err);
            updateStatus("disconnected");
            setConnectionStatus("failed");
            return { ok: false, error: err };
          }
          if (st.ready && !st.form && (!st.idle || isIdle(st.idle))) {
            await waitIdle(10000);
            devLog("LOGIN", "Authentication successful");
            log("loginOk", "success");
            flowActiveRef.current = true;
            setSessionExpired(false);
            setLoggedInUser(u.trim());
            return { ok: true };
          }
        }
        log("loginFailed", "error", "timeout");
        updateStatus("disconnected");
        setConnectionStatus("failed");
        return { ok: false, error: "login_timeout" };
      }),
    [evalJs, getHiddenCaptcha, log, setAndNext, startWatch, updateStatus, waitIdle, withBusy],
  );

  const autoLoginWithCaptcha = useCallback(
    async (u: string, p: string): Promise<ErpEvalResult> => {
      const hidden = await getHiddenCaptcha();
      if (!hidden) {
        return { ok: false, error: "captcha_missing" };
      }
      return login(u, p, hidden);
    },
    [getHiddenCaptcha, login],
  );

  const extractCurrentDayEndPage = useCallback(
    async (opts?: {
      checkExecuting?: boolean;
      updateUiStatus?: boolean;
    }): Promise<{
      ok: boolean;
      data?: DayEndData;
      error?: string;
    }> => {
      const checkExecuting = opts?.checkExecuting ?? true;
      const updateUiStatus = opts?.updateUiStatus ?? true;

      const readyWait = await waitForJs(
        `(function(){
        var r=${DE.jsIsDayEndPageReady()};
        var p=JSON.parse(r);
        if(p.loginForm)return 'login';
        return p.ready?'ready':false;
      })()`,
        DEFAULT_NAVIGATION_TIMEOUT_MS,
        500,
      );

      if (!readyWait.ok) {
        return { ok: false, error: "dayend_page_missing" };
      }
      if (readyWait.result === "login") {
        return expired();
      }

      await waitIdle(12000);

      const sub = await verifyLoggedInSubscription();
      if (!sub.ok) {
        return { ok: false, error: sub.error };
      }

      const raw = parseJson(
        await evalJs(DE.jsExtractDayEndData(), 10000),
      ) as RawExtractedDayEnd | null;

      const env = parseExtractedPayload(raw, {
        sessionAuthenticated: true,
        dayEndPageLoaded: true,
        isExecuting: checkExecuting ? executingRef.current : false,
      });

      if (!env.ok || !env.data) {
        if (env.error === "session_expired") return expired();
        return { ok: false, error: env.error || "extraction_failed" };
      }

      devLog("DATA", "Working date extracted", { date: env.data.workingDate });
      log("dataExtracted", "success");
      const pending = checkExecuting && !testModeRef.current ? await scheduler.getPendingExecution() : null;
      const displayData = pending?.submitted ? { ...env.data, canExecuteDayEnd: false, blockingReasons: ["verification_pending", ...env.data.blockingReasons] } : env.data;
      setDayEndData(displayData);
      setLastError(null);
      setConnectionStatus("connected");
      if (updateUiStatus) {
        updateStatus(pending?.submitted ? "uncertain" : env.data.canExecuteDayEnd ? "ready" : "blocked");
      }
      return { ok: true, data: displayData };
    },
    [evalJs, expired, log, updateStatus, verifyLoggedInSubscription, waitForJs, waitIdle],
  );

  const navigateAndLoadDayEnd = useCallback(
    () =>
      withBusy(async (): Promise<{ ok: boolean; data?: DayEndData; error?: string }> => {
        setSessionExpired(false);
        setLastError(null);
        updateStatus("navigating");
        setConnectionStatus("loading_day_end");

        if (testModeRef.current) {
          log("openingDashboard");
          await sleep(300);
          log("clickingFas");
          await sleep(300);
          log("openingDayEnd");
          loadFixture("dayend");
          await sleep(500);
          updateStatus("loading_data");
          return extractCurrentDayEndPage();
        }

        if (pageUrlRef.current.includes("/FAS/DayEndDetails/DayEndDetails")) {
          updateStatus("loading_data");
          return extractCurrentDayEndPage();
        }

        if (!pageUrlRef.current.toLowerCase().includes("/workflow/")) {
          navigate(DASHBOARD_URL);
          await waitIdle(12000);
        }
        const dashReady = await waitForJs(
          `(function(){
            if(document.querySelector('#UserName') && window.getComputedStyle(document.querySelector('#UserName')).display!=='none')return 'login';
            if(document.querySelector('li[accesskey="B"] a[name="FAS"]')||document.querySelector('a[name="FAS"]'))return 'dash';
            return false;
          })()`,
          DEFAULT_NAVIGATION_TIMEOUT_MS,
          500,
        );

        if (dashReady.result === "login") return expired();

        let menuNavSucceeded = false;
        if (dashReady.ok && dashReady.result === "dash") {
          devLog("NAVIGATION", "Dashboard detected");
          log("openingDashboard");

          const sub = await verifyLoggedInSubscription();
          if (!sub.ok) {
            setConnectionStatus("failed");
            updateStatus("failed");
            return { ok: false, error: sub.error };
          }

          const fasClick = parseJson(await evalJs(DE.jsClickFasMenu(), 8000));
          if (fasClick?.ok) {
            phaseRef.current = "NAVIGATING_TO_FAS";
            log("clickingFas");
            await waitIdle(8000);
            const menuReady = await waitForJs(DE.jsIsDayEndMenuAvailable(), 8000, 350);
            if (menuReady.ok) {
              const deClick = parseJson(await evalJs(DE.jsClickDayEndMenu(), 8000));
              if (deClick?.ok) {
                phaseRef.current = "OPENING_DAY_END";
                log("openingDayEnd");
                await waitIdle(12000);
                menuNavSucceeded = true;
              }
            }
          }
        }

        if (!menuNavSucceeded) {
          updateStatus("failed");
          setLastError("dayend_menu_missing");
          return { ok: false, error: "dayend_menu_missing" };
        }

        updateStatus("loading_data");
        const res = await extractCurrentDayEndPage();
        if (!res.ok) {
          setLastError(res.error ?? "dayend_page_missing");
          if (res.error !== "session_expired") {
            setConnectionStatus("failed");
            updateStatus("failed");
          }
        } else {
          flowActiveRef.current = true;
        }
        return res;
      }),
    [
      evalJs,
      expired,
      extractCurrentDayEndPage,
      loadFixture,
      log,
      navigate,
      updateStatus,
      verifyLoggedInSubscription,
      waitForJs,
      withBusy,
    ],
  );

  const refreshDayEndData = useCallback(
    () =>
      withBusy(async (): Promise<{ ok: boolean; data?: DayEndData; error?: string }> => {
        if (executingRef.current || isOperationActive(statusRef.current)) {
          return { ok: false, error: "busy" };
        }
        updateStatus("loading_data");
        setConnectionStatus("loading_day_end");
        reload();
        await sleep(600);
        const res = await extractCurrentDayEndPage();
        if (!res.ok) {
          setLastError(res.error ?? "extraction_failed");
          if (res.error !== "session_expired") {
            setConnectionStatus("failed");
            updateStatus("failed");
          }
        }
        return res;
      }),
    [extractCurrentDayEndPage, reload, updateStatus, withBusy],
  );

  const setConfirmingState = useCallback(
    (active: boolean) => {
      if (executingRef.current) return;
      if (active) {
        updateStatus("confirming");
      } else if (dayEndData) {
        updateStatus(dayEndData.canExecuteDayEnd ? "ready" : "blocked");
      }
    },
    [dayEndData, updateStatus],
  );

  const waitForNextLoad = useCallback(async (prevSeq: number, timeoutMs: number): Promise<boolean> => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (loadSeqRef.current > prevSeq) return true;
      await sleep(250);
    }
    return false;
  }, []);

  const executeDayEnd = useCallback(
    async (originalWorkingDate: string, timeoutMs = DEFAULT_OPERATION_TIMEOUT_MS): Promise<DayEndExecutionResult> => {
      const result = (status: DayEndExecutionResult["status"], message: string, errorCode?: string, newDate: string | null = null): DayEndExecutionResult => {
        const out = { ok: status === "success", status, previousWorkingDate: originalWorkingDate, newWorkingDate: newDate, message, errorCode };
        setLastExecutionResult(out);
        updateStatus(status === "success" ? "success" : status === "failed" ? "failed" : status === "session_expired" ? "session_expired" : "uncertain");
        return out;
      };
      if (busyRef.current || executingRef.current) return { ok: false, status: "failed", previousWorkingDate: originalWorkingDate, newWorkingDate: null, message: "Operation already running", errorCode: "busy" };
      busyRef.current = true;
      executingRef.current = true;
      let lock: { date: string; kind: "normal" | "hangfire"; submitted: boolean } | null = null;
      let verified = false;
      const mock = testModeRef.current;
      let account = "";
      let submitted = false;
      const phase = async (next: ExecutionPhase) => {
        if (phaseRef.current === next) return;
        phaseRef.current = next;
        if (lock && !mock) await scheduler.recordExecutionPhase(next);
      };
      try {
        updateStatus("executing");
        log("validating", "info", "READING_LIVE_DATA");
        const live = await extractCurrentDayEndPage({ checkExecuting: false, updateUiStatus: false });
        if (!live.ok || !live.data) return result(live.error === "session_expired" ? "session_expired" : "failed", live.error || "extraction_failed");
        const kind = (await evalJs(DE.jsReadExecutionKind(), 5000)).result === "hangfire" ? "hangfire" : "normal";
        const accountResult = await evalJs(J.jsExtractLoggedInUsername(), 5000);
        account = typeof accountResult.result === "string" ? accountResult.result.trim().toLowerCase() : "";
        lock = mock ? { date: originalWorkingDate, kind, submitted: false } : await scheduler.acquireExecution(originalWorkingDate, kind, account);
        if (!lock) return result("failed", "Day End is locked or native execution guard is unavailable", "busy");
        originalWorkingDate = lock.date;
        submitted = lock.submitted;
        if (submitted && verifyWorkingDateAdvancement(originalWorkingDate, live.data).verified) {
          verified = true;
          log("verifyOk", "success", live.data.workingDate);
          return result("success", "Day End verified successfully", undefined, live.data.workingDate);
        }
        if (live.data.workingDate !== originalWorkingDate) return result("uncertain", "Working date changed unexpectedly", "date_unexpected");
        await evalJs(DE.jsInstallDayEndMonitor(), 5000);
        if (!submitted) {
          if (!canStartExecution("ready", live.data)) return result("failed", live.data.blockingReasons[0] || "erp_button_unavailable");
          await phase("VALIDATING_VOUCHERS");
          log("validating", "success", "VALIDATING_VOUCHERS completed");
          updateStatus("executing");
          const click = parseJson(await evalJs(DE.jsClickExecuteDayEndButton(), 8000));
          if (!click?.ok) return result("failed", click?.error || "dayend_button_missing");
          await phase("WAITING_FOR_CONFIRMATION");
          log("confirming", "info", "WAITING_FOR_CONFIRMATION");
          const confirmDeadline = Date.now() + 25000;
          while (Date.now() < confirmDeadline) {
            const ui = parseJson(await evalJs(DE.jsInspectDayEndDialogs(), 8000));
            if (ui?.loginForm) { expired(); return result("session_expired", "Session expired"); }
            if (ui?.bootstrapModal?.visible && /danger|warning|validation/.test(ui.bootstrapModal.id)) return result("failed", ui.bootstrapModal.body || ui.bootstrapModal.title);
            if (ui?.sweetAlert?.visible) {
              const sw = evaluateSweetAlertForDayEnd(ui.sweetAlert.title, ui.sweetAlert.text, originalWorkingDate);
              if (sw.action !== "confirm_yes" || ui.sweetAlert.confirmText.toLowerCase() !== "yes") {
                return result("failed", sw.message || "Unexpected ERP confirmation");
              }
              // Persist intent before Yes; a lost response must never cause a second submission.
              if (!mock && !(await scheduler.markExecutionSubmitted())) return result("failed", "Unable to persist execution state");
              submitted = true;
              await phase("SUBMITTING");
              log("executing", "info", "SUBMITTING: Day End confirmation detected");
              const yes = await evalJs(DE.jsClickSweetAlertConfirm("Yes", sw.message), 5000);
              if (!yes.ok || yes.result !== true) return result("uncertain", "Confirmation click unverified; check ERP before retrying");
              break;
            }
            await sleep(400);
          }
          if (!submitted) return result("failed", "Expected Day End confirmation not found");
        } else {
          log("monitoring", "info", "Resuming previous submission; never submitting again");
        }

        let completed = false;
        let completedAt = 0;
        let processStarted = lock.submitted;
        let lastPollAt = 0;
        let lastSequence = -1;
        const cfg = await scheduler.getConfig();
        const deadline = Date.now() + Math.max(15000, timeoutMs === DEFAULT_OPERATION_TIMEOUT_MS ? cfg.monitoringTimeoutMs ?? timeoutMs : timeoutMs);
        while (Date.now() < deadline) {
          const ui = parseJson(await evalJs(DE.jsInspectDayEndDialogs(), 8000));
          if (ui?.loginForm) { expired(); return result("session_expired", "Session expired; execution saved for verification"); }
          if (ui?.bootstrapModal?.visible && /danger|warning|validation/.test(ui.bootstrapModal.id)) return result("failed", ui.bootstrapModal.body || ui.bootstrapModal.title);
          if (ui?.sweetAlert?.visible) {
            const sw = evaluateSweetAlertForDayEnd(ui.sweetAlert.title, ui.sweetAlert.text, originalWorkingDate);
            log("monitoring", sw.action === "fail" ? "error" : "info", "Server response: " + sw.message);
            if (sw.action === "fail" || ui.sweetAlert.errorIcon) return result("failed", sw.message);
            if (ui.sweetAlert.confirmText.toLowerCase() !== "ok" || ui.sweetAlert.hasCancel || sw.action === "confirm_yes") {
              return result("uncertain", "Unexpected ERP dialog: " + sw.message);
            }
            if (sw.action === "complete") { completed = true; await phase("HANDLING_SUCCESS_POPUP"); log("monitoring", "success", "HANDLING_SUCCESS_POPUP"); }
            else if (sw.action === "unexpected" && processStarted && !ui.monitor?.visible && !ui.hangfire?.visible) return result("uncertain", sw.message);
            // ERP supplies a dynamic startup message. An unknown, non-error OK is not completion.
            const ok = await evalJs(DE.jsClickSweetAlertConfirm("OK", sw.message), 5000);
            if (!ok.ok || ok.result !== true) { await sleep(350); continue; }
            if (!processStarted) { await phase("PROCESS_STARTED"); log("monitoring", "info", "PROCESS_STARTED: " + sw.message); }
            processStarted = true;
            await sleep(400);
            continue; // inspect any chained CAMS popup before closing monitor
          }
          if (ui?.monitor?.hasFailure) return result("failed", ui.monitor.completedText || ui.monitor.tableText);
          const monitor = parseJson(await evalJs(DE.jsReadDayEndMonitor(), 5000));
          const response = monitor?.last;
          if (response && response.sequence !== lastSequence) {
            lastSequence = response.sequence;
            if (!response.ok) {
              log("monitoring", "error", response.error);
              if (response.error === "session_expired") { expired(); return result("session_expired", "Session expired; verification pending"); }
            } else {
              await phase("MONITORING_PROGRESS");
              log("monitoring", "info", "MONITORING_PROGRESS" + (response.cams ? "; CAMS ready" : ""));
              if (response.kind === lock.kind && response.completed) completed = true;
            }
          }
          if (lock.kind === "normal" && ui?.monitor?.visible && ui.monitor.isCompleted) completed = true;
          if (lock.kind === "hangfire" && ui?.hangfire?.visible && ui.hangfire.closeVisible) completed = true;
          if (completed && !completedAt) { completedAt = Date.now(); await phase("ERP_COMPLETED"); }
          const canClose = ui?.monitor?.closeVisible || ui?.hangfire?.closeVisible;
          const modalVisible = ui?.monitor?.visible || ui?.hangfire?.visible;
          if (completed && Date.now() - completedAt >= 1500 && (canClose || !modalVisible || Date.now() - completedAt >= 5000)) {
            log("monitoring", "success", "ERP_COMPLETED");
            if (ui?.monitor?.closeVisible || ui?.hangfire?.closeVisible) {
              await evalJs(DE.jsCloseDayEndMonitor(lock.kind === "hangfire"), 5000);
              log("monitoring", "info", "Close button clicked");
            }
            break;
          }
          if (!monitor?.busy && Date.now() - lastPollAt >= 3000 && (processStarted || ui?.monitor?.visible || ui?.hangfire?.visible)) {
            lastPollAt = Date.now();
            await evalJs(DE.jsReadOnlyMonitor(lock.kind, live.data.rawWorkingDate || originalWorkingDate, !!ui?.monitor?.statusLinkVisible), 5000);
          }
          await sleep(500);
        }
        if (mock && completed) fixtureAdvancedRef.current = true;
        await phase("VERIFYING_NEW_DATE");
        updateStatus("verifying");
        log("verifying", "info", "VERIFYING_NEW_DATE");
        // Even a monitoring timeout can mean ERP completed; never replay the POST.
        for (let attempt = 0; attempt < 3; attempt++) {
          const prev = loadSeqRef.current;
          if (mock) loadFixture("dayend"); else navigate(DAY_END_URL);
          if (!(await waitForNextLoad(prev, DEFAULT_NAVIGATION_TIMEOUT_MS))) continue;
          const reloaded = await extractCurrentDayEndPage({ checkExecuting: false, updateUiStatus: false });
          if (reloaded.error === "session_expired") return result("session_expired", "Session expired; verification pending");
          const newUser = await evalJs(J.jsExtractLoggedInUsername(), 5000);
          if (!mock && (typeof newUser.result !== "string" || newUser.result.trim().toLowerCase() !== account)) return result("uncertain", "ERP account mismatch; verification pending");
          const check = verifyWorkingDateAdvancement(originalWorkingDate, reloaded.data || null);
          if (check.verified && check.newWorkingDate) {
            verified = true;
            log("verifyOk", "success", check.newWorkingDate);
            return result("success", "Day End verified successfully", undefined, check.newWorkingDate);
          }
          if (attempt < 2) await sleep(3000);
        }
        log("verifyUnchanged", "error", "VERIFICATION_PENDING");
        return result("uncertain", completed ? "Day End completed — date verification pending." : "Monitoring timeout — date verification pending.", completed ? "date_unchanged" : "timeout");
      } catch (e) {
        return result(submitted ? "uncertain" : "failed", submitted ? "Network or execution interrupted — verification pending" : "Day End could not start");
      } finally {
        if (lock && !mock) await scheduler.releaseExecution(verified);
        executingRef.current = false;
        busyRef.current = false;
      }
    },
    [evalJs, expired, extractCurrentDayEndPage, loadFixture, log, navigate, updateStatus, waitForNextLoad],
  );

  const verifyResumeState = useCallback(async () => {
    if (executingRef.current) return;
    if (
      statusRef.current === "disconnected" ||
      statusRef.current === "logging_in" ||
      statusRef.current === "session_expired"
    ) {
      return;
    }
    const live = await refreshDayEndData();
    const pending = testModeRef.current ? null : await scheduler.getPendingExecution();
    if (live.ok && live.data && pending?.submitted) await executeDayEnd(pending.date);
  }, [refreshDayEndData, executeDayEnd]);

  const goLogin = useCallback(async () => {
    flowActiveRef.current = false;
    setDayEndData(null);
    setLastError(null);
    setLastExecutionResult(null);
    updateStatus("disconnected");
    setConnectionStatus("connecting");
    if (testModeRef.current) loadFixture("login");
    else navigate(LOGIN_URL);
  }, [loadFixture, navigate, updateStatus]);

  const setTestMode = useCallback(
    (on: boolean) => {
      testModeRef.current = on;
      fixtureAdvancedRef.current = false;
      storage.setItem("erp_test_mode", on);
      setTestModeState(on);
      flowActiveRef.current = false;
      setSessionExpired(false);
      setDayEndData(null);
      setLastError(null);
      setLastExecutionResult(null);
      updateStatus("disconnected");
      setConnectionStatus("connecting");
      if (on) loadFixture("login");
      else navigate(LOGIN_URL);
    },
    [loadFixture, navigate, updateStatus],
  );

  const setShowOriginal = useCallback(
    (v: boolean) => {
      setShowOriginalState((was) => {
        if (v && !was) log("websiteOpened");
        if (!v && was) {
          log("websiteClosed");
          setWebsiteSeq((n) => n + 1);
        }
        return v;
      });
    },
    [log],
  );

  const resetSessionExpired = useCallback(() => setSessionExpired(false), []);

  const clearSession = useCallback(async () => {
    flowActiveRef.current = false;
    executingRef.current = false;
    fixtureAdvancedRef.current = false;
    setSessionExpired(false);
    setDayEndData(null);
    setLastError(null);
    setLastExecutionResult(null);
    setLoggedInUser(null);
    setActivity([]);
    updateStatus("disconnected");
    setConnectionStatus("connecting");
    try {
      (webRef.current as any)?.clearCookies?.();
      (webRef.current as any)?.clearCache?.(true);
    } catch {}
    if (testModeRef.current) loadFixture("login");
    else navigate(LOGIN_URL);
  }, [loadFixture, navigate, updateStatus]);

  const runScheduledJobInWebView = useCallback(
    async (
      mode: SchedulerJobMode,
      rawUsername: string,
      password: string,
    ): Promise<LastScheduledRun> => {
      const finishRun = (
        outcome: LastScheduledRun["outcome"],
        workingDate: string | null,
        message: string,
      ): LastScheduledRun => ({
        timestamp: Date.now(),
        mode,
        outcome,
        workingDate,
        message,
      });

      const username = rawUsername.trim();
      if (!username || !password) {
        return finishRun("no_credentials", null, "no_credentials");
      }

      if (schedJobRef.current || busyRef.current || executingRef.current) {
        return finishRun("failed", null, "busy");
      }
      schedJobRef.current = true;

      try {
        if (mode === "auto_dayend" && !(await scheduler.getConfig()).autoEnabled) return finishRun("blocked", null, "Automatic Day End is disabled in Settings");
        const active = await IsUserActive(username);
        if (!active) {
          return finishRun("subscription_inactive", null, "subscription_inactive");
        }

        const maybeAuthenticatedUrl =
          pageUrlRef.current.includes("/WorkFlow") || pageUrlRef.current.includes("/FAS/");
        let navRes: { ok: boolean; data?: DayEndData; error?: string } | null = null;

        if (maybeAuthenticatedUrl && !sessionExpired) {
          navRes = await navigateAndLoadDayEnd();
        }

        if (!navRes || !navRes.ok) {
          const needLogin =
            !navRes ||
            navRes.error === "session_expired" ||
            navRes.error === "dayend_page_missing" ||
            navRes.error === "working_date_missing";

          if (needLogin) {
            const onLoginPageAlready =
              !pageUrlRef.current.includes("/WorkFlow") &&
              !pageUrlRef.current.includes("/FAS/") &&
              pageReady;

            if (!onLoginPageAlready) {
              const prevSeq = loadSeqRef.current;
              flowActiveRef.current = false;
              setDayEndData(null);
              setLastError(null);
              setLastExecutionResult(null);
              updateStatus("disconnected");
              setConnectionStatus("connecting");
              if (testModeRef.current) loadFixture("login");
              else navigate(LOGIN_URL);
              await waitForNextLoad(prevSeq, 12000);
            }

            const prep = await prepareLogin(username, password);
            if (!prep.ok) {
              return finishRun("failed", null, "page_error");
            }

            if (prep.hasLoginForm) {
              const captcha = prep.hiddenCaptcha || (await getHiddenCaptcha());
              if (!captcha) {
                return finishRun("failed", null, "captcha_missing");
              }
              const loginRes = await login(username, password, captcha);
              if (!loginRes.ok) {
                return finishRun("failed", null, loginRes.error || "login_failed");
              }
            }

            navRes = await navigateAndLoadDayEnd();
          }
        }

        if (!navRes || !navRes.ok || !navRes.data) {
          return finishRun(
            "failed",
            null,
            navRes?.error || "dayend_page_missing",
          );
        }

        const data = navRes.data;
        if (mode === "test_dayend") {
          await evalJs(DE.jsInstallDayEndMonitor(), 5000);
          const kind = (await evalJs(DE.jsReadExecutionKind(), 5000)).result === "hangfire" ? "hangfire" : "normal";
          await evalJs(DE.jsReadOnlyMonitor(kind, data.workingDate), 5000);
          let monitorOk = false;
          for (let i = 0; i < 15; i++) {
            const check = parseJson(await evalJs(DE.jsReadDayEndMonitor(), 5000));
            if (check?.last) { monitorOk = check.last.ok === true; break; }
            await sleep(500);
          }
          return finishRun(data.canExecuteDayEnd && monitorOk ? "test_ready" : "blocked", data.workingDate,
            "Read-only test: login and navigation OK; " + (data.canExecuteDayEnd ? "ERP data ready" : data.blockingReasons.join(", ")) +
            "; monitoring " + (monitorOk ? "available" : "unavailable") + "; native service unavailable (WebView fallback). No submission.");
        }
        const todayIso = getTodayIsoIst();
        const doneStatus = isDayEndDoneForToday(data.workingDate, todayIso);

        if (doneStatus === "done") {
          return finishRun(
            "already_done",
            data.workingDate,
            `Today's Day End is already completed. ERP Working Date is ${data.workingDate}.`,
          );
        }

        if (mode === "daily_check") {
          return finishRun(
            "pending_alert",
            data.workingDate,
            `ERP Working Date is still ${data.workingDate}. Please run Day End now.`,
          );
        }

        if (!data.canExecuteDayEnd) {
          const reason = data.blockingReasons[0] || "erp_button_unavailable";
          return finishRun("blocked", data.workingDate, reason);
        }

        const execRes = await executeDayEnd(data.workingDate);
        if (execRes.ok) {
          return finishRun(
            "auto_success",
            execRes.newWorkingDate ?? data.workingDate,
            `Day End completed and verified. New ERP Working Date: ${execRes.newWorkingDate ?? data.workingDate}.`,
          );
        }
        if (execRes.status === "uncertain") {
          return finishRun(
            "uncertain",
            execRes.newWorkingDate ?? data.workingDate,
            execRes.errorCode || execRes.message,
          );
        }
        return finishRun(
          "failed",
          data.workingDate,
          execRes.errorCode || execRes.message,
        );
      } finally {
        schedJobRef.current = false;
      }
    },
    [
      evalJs,
      executeDayEnd,
      getHiddenCaptcha,
      loadFixture,
      login,
      navigate,
      navigateAndLoadDayEnd,
      pageReady,
      prepareLogin,
      sessionExpired,
      updateStatus,
      waitForNextLoad,
    ],
  );

  const value = useMemo<ErpContextValue>(
    () => ({
      pageUrl,
      pageReady,
      loadSeq,
      netError,
      showOriginal,
      websiteSeq,
      testMode,
      sessionExpired,
      dayEndStatus,
      connectionStatus,
      dayEndData,
      lastError,
      lastExecutionResult,
      loggedInUser,
      activity,
      setTestMode,
      setShowOriginal,
      resetSessionExpired,
      reload,
      clearSession,
      goLogin,
      prepareLogin,
      login,
      autoLoginWithCaptcha,
      refreshCaptcha,
      getCaptcha,
      getHiddenCaptcha,
      navigateAndLoadDayEnd,
      refreshDayEndData,
      executeDayEnd,
      verifyResumeState,
      setConfirmingState,
      runScheduledJobInWebView,
    }),
    [
      pageUrl,
      pageReady,
      loadSeq,
      netError,
      showOriginal,
      websiteSeq,
      testMode,
      sessionExpired,
      dayEndStatus,
      connectionStatus,
      dayEndData,
      lastError,
      lastExecutionResult,
      loggedInUser,
      activity,
      setTestMode,
      setShowOriginal,
      resetSessionExpired,
      reload,
      clearSession,
      goLogin,
      prepareLogin,
      login,
      autoLoginWithCaptcha,
      refreshCaptcha,
      getCaptcha,
      getHiddenCaptcha,
      navigateAndLoadDayEnd,
      refreshDayEndData,
      executeDayEnd,
      verifyResumeState,
      setConfirmingState,
      runScheduledJobInWebView,
    ],
  );

  const source: any =
    targetRef.current.kind === "fixture"
      ? {
          html:
            targetRef.current.which === "login"
              ? LOGIN_FIXTURE_HTML
              : buildDayEndFixtureHtml({ workingDate: targetRef.current.fixtureDate }),
          baseUrl: targetRef.current.which === "login" ? LOGIN_URL : DAY_END_URL,
        }
      : { uri: targetRef.current.url };

  return (
    <ErpContext.Provider value={value}>
      {children}
      <View
        style={
          showOriginal
            ? [styles.siteWrap, { paddingTop: insets.top, paddingBottom: insets.bottom }]
            : styles.hiddenWrap
        }
        pointerEvents={showOriginal ? "auto" : "none"}
      >
        {showOriginal && (
          <View style={styles.siteBar}>
            <Pressable
              testID="website-close-btn"
              onPress={() => setShowOriginal(false)}
              style={styles.siteBtn}
              hitSlop={8}
            >
              <Ionicons name="close" size={22} color={colors.onBrandPrimary} />
            </Pressable>
            <Text style={styles.siteTitle} numberOfLines={1}>
              Original Website
            </Text>
            <Pressable testID="website-reload-btn" onPress={reload} style={styles.siteBtn} hitSlop={8}>
              <Ionicons name="refresh" size={20} color={colors.onBrandPrimary} />
            </Pressable>
          </View>
        )}
        <ErpWebView
          key={fixtureKey}
          ref={webRef}
          source={source}
          style={{ flex: 1, opacity: showOriginal ? 1 : 0.01, backgroundColor: colors.surface }}
          originWhitelist={[ERP_ORIGIN, "about:*", "data:*", "blob:*"]}
          onMessage={handleMessage}
          onLoadEnd={handleLoadEnd}
          onNavigationStateChange={handleNav}
          onShouldStartLoadWithRequest={handleShouldLoad as any}
          onError={handleError}
          onRenderProcessGone={handleRenderGone}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          setSupportMultipleWindows={false}
          webviewDebuggingEnabled={typeof __DEV__ !== "undefined" ? __DEV__ : false}
          allowsBackForwardNavigationGestures={false}
          overScrollMode="never"
          keyboardDisplayRequiresUserAction={false}
          testID="erp-webview"
        />
        {showOriginal && (
          <View style={styles.siteBar}>
            <Pressable
              testID="website-back-btn"
              onPress={() => webRef.current?.goBack()}
              style={[styles.siteBtn, !canGoBack && { opacity: 0.4 }]}
              hitSlop={8}
            >
              <Ionicons name="arrow-back" size={20} color={colors.onBrandPrimary} />
            </Pressable>
            <Text style={[styles.siteTitle, { flex: 1, textAlign: "center" }]} numberOfLines={1}>
              {pageUrl}
            </Text>
            <Pressable
              testID="website-forward-btn"
              onPress={() => webRef.current?.goForward()}
              style={[styles.siteBtn, !canGoForward && { opacity: 0.4 }]}
              hitSlop={8}
            >
              <Ionicons name="arrow-forward" size={20} color={colors.onBrandPrimary} />
            </Pressable>
          </View>
        )}
      </View>
    </ErpContext.Provider>
  );
}

const useStyles = makeStyles((c) => ({
  hiddenWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.01,
    overflow: "hidden",
  },
  siteWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: c.surface,
    zIndex: 50,
    elevation: 50,
  },
  siteBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.brandTertiary,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 8,
  },
  siteBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  siteTitle: {
    color: c.onBrandPrimary,
    fontSize: 14,
    flexShrink: 1,
  },
}));
