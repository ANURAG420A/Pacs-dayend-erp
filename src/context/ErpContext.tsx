import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  ActivityEntry,
  ConnectionStatus,
  DayEndData,
  DayEndExecutionResult,
  DayEndStatus,
  ErpScenarioId,
  LogKey,
  MonitorServiceStep,
  RawExtractedDayEnd,
} from '@/src/types/dayend';
import { addDaysIso } from '@/src/utils/date';
import { parseExtractedPayload, verifyWorkingDateAdvancement } from '@/src/utils/dayEndService';
import { checkUsernameSubscription } from '@/src/utils/subscription';
import { canStartExecution, isOperationActive } from '@/src/utils/validation';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const CREDS_KEY = 'pacs_dayend_credentials';

export interface SavedCredentials {
  username: string;
  password: string;
  remember: boolean;
}

function loadSavedCredentials(): SavedCredentials | null {
  try {
    const raw = localStorage.getItem(CREDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.username === 'string') {
      return {
        username: parsed.username,
        password: typeof parsed.password === 'string' ? parsed.password : '',
        remember: Boolean(parsed.remember),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function generateCaptchaDataUrl(code: string): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 52;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle noise lines
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (i + 1) * 8);
    ctx.lineTo(canvas.width, ((i * 17) % 52));
    ctx.stroke();
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';

  const chars = code.split('');
  chars.forEach((ch, idx) => {
    ctx.save();
    const x = 24 + idx * 30;
    const y = 27 + (idx % 2 === 0 ? -2 : 2);
    ctx.translate(x, y);
    ctx.rotate((idx % 2 === 0 ? -1 : 1) * 0.08);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });

  return canvas.toDataURL('image/png');
}

function buildScenarioRaw(
  scenario: ErpScenarioId,
  workingDate: string,
  denominationOverride: string,
): RawExtractedDayEnd {
  const base: RawExtractedDayEnd = {
    loginForm: false,
    pageLoaded: true,
    workingDate,
    openingBalance: '112238.00',
    receipts: '48500.00',
    payments: '19250.00',
    closingBalance: '141488.00',
    pendingGeneral: '0',
    pendingSales: '0',
    pendingPurchase: '0',
    pendingSalesReturn: '0',
    pendingPurchaseReturn: '0',
    noOfReceipts: '14',
    noOfPayments: '6',
    openingAssets: '66467525.37',
    openingLiabilities: '66467525.37',
    closingAssets: '277232460.60',
    closingLiabilities: '277232460.60',
    isDenominationRequired: false,
    denominationTotal: denominationOverride,
    insuranceNote: null,
    erpButtonPresent: true,
    erpButtonVisible: true,
    erpButtonEnabled: true,
  };

  switch (scenario) {
    case 'pending_vouchers':
      return {
        ...base,
        pendingGeneral: '2',
        pendingSales: '1',
        erpButtonVisible: false,
        erpButtonEnabled: false,
      };
    case 'reconciliation_mismatch':
      return {
        ...base,
        closingBalance: '140000.00',
      };
    case 'denomination_required':
      return {
        ...base,
        isDenominationRequired: true,
      };
    case 'insurance_limit':
      return {
        ...base,
        openingBalance: '450000.00',
        closingBalance: '479250.00',
        insuranceNote: 'Cash balance cannot exceed insurance limit amount (₹3,00,000)',
        erpButtonEnabled: false,
      };
    case 'date_unchanged_uncertain':
    case 'ready_normal':
    default:
      return base;
  }
}

const INITIAL_MONITOR_STEPS: MonitorServiceStep[] = [
  { id: 's1', serviceName: 'Voucher & Scroll Posting Sync', status: 'Pending', startedAt: null, completedAt: null },
  { id: 's2', serviceName: 'Cash & Ledger Reconciliation', status: 'Pending', startedAt: null, completedAt: null },
  { id: 's3', serviceName: 'Member Saving / Loan Interest Accrual', status: 'Pending', startedAt: null, completedAt: null },
  { id: 's4', serviceName: 'CAMS Audit Request Dispatch', status: 'Pending', startedAt: null, completedAt: null },
  { id: 's5', serviceName: 'Working Date Rollover Commit', status: 'Pending', startedAt: null, completedAt: null },
];

export interface ErpContextValue {
  isAuthenticated: boolean;
  loggedInUser: string | null;
  savedCredentials: SavedCredentials | null;
  captchaCode: string;
  captchaImage: string;
  scenario: ErpScenarioId;
  workingDate: string;
  denominationOverride: string;
  dayEndStatus: DayEndStatus;
  connectionStatus: ConnectionStatus;
  dayEndData: DayEndData | null;
  rawExtracted: RawExtractedDayEnd | null;
  activity: ActivityEntry[];
  monitorSteps: MonitorServiceStep[];
  monitorOpen: boolean;
  lastExecutionResult: DayEndExecutionResult | null;
  refreshCaptcha: () => void;
  login: (username: string, password: string, captcha: string, rememberUsername: boolean) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  saveCredentials: (creds: SavedCredentials) => void;
  removeCredentials: () => void;
  setScenario: (s: ErpScenarioId) => void;
  setDenominationOverride: (val: string) => void;
  refreshDayEndData: () => Promise<void>;
  executeDayEnd: (originalWorkingDate: string) => Promise<DayEndExecutionResult>;
  setConfirmingState: (confirming: boolean) => void;
  clearExecutionResult: () => void;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export function ErpProvider({ children }: { children: ReactNode }) {
  const [savedCredentials, setSavedCredentials] = useState<SavedCredentials | null>(() => loadSavedCredentials());
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loggedInUser, setLoggedInUser] = useState<string | null>(null);

  const [captchaCode, setCaptchaCode] = useState('4827');
  const [captchaImage, setCaptchaImage] = useState(() => generateCaptchaDataUrl('4827'));

  const [scenario, setScenarioState] = useState<ErpScenarioId>('ready_normal');
  const [workingDate, setWorkingDate] = useState('2026-12-06');
  const [denominationOverride, setDenominationOverrideState] = useState('');

  const [dayEndStatus, setDayEndStatus] = useState<DayEndStatus>('disconnected');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [dayEndData, setDayEndData] = useState<DayEndData | null>(null);
  const [rawExtracted, setRawExtracted] = useState<RawExtractedDayEnd | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [monitorSteps, setMonitorSteps] = useState<MonitorServiceStep[]>(INITIAL_MONITOR_STEPS);
  const [monitorOpen, setMonitorOpen] = useState(false);
  const [lastExecutionResult, setLastExecutionResult] = useState<DayEndExecutionResult | null>(null);

  const executingRef = useRef(false);

  const pushLog = useCallback((key: LogKey, kind: ActivityEntry['kind'] = 'info', detail?: string) => {
    setActivity((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), key, kind, detail },
      ...prev,
    ].slice(0, 30));
  }, []);

  const refreshCaptcha = useCallback(() => {
    const next = String(Math.floor(1000 + Math.random() * 9000));
    setCaptchaCode(next);
    setCaptchaImage(generateCaptchaDataUrl(next));
  }, []);

  const extractAndSync = useCallback(
    (sc: ErpScenarioId, wDate: string, denomVal: string, ignoreExecuting = false) => {
      const raw = buildScenarioRaw(sc, wDate, denomVal);
      setRawExtracted(raw);
      const env = parseExtractedPayload(raw, {
        sessionAuthenticated: true,
        dayEndPageLoaded: true,
        isExecuting: ignoreExecuting ? false : executingRef.current,
      });
      if (env.ok && env.data) {
        setDayEndData(env.data);
        setConnectionStatus('connected');
        if (!executingRef.current) {
          setDayEndStatus(env.data.canExecuteDayEnd ? 'ready' : 'blocked');
        }
        return env.data;
      }
      return null;
    },
    [],
  );

  const login = useCallback(
    async (username: string, password: string, captcha: string, rememberUsername: boolean) => {
      const u = username.trim();
      if (!u || !password) {
        return { ok: false, error: 'invalidCredentials' };
      }
      if (captcha.trim() !== captchaCode) {
        pushLog('loginFailed', 'error', 'CAPTCHA mismatch');
        refreshCaptcha();
        return { ok: false, error: 'wrongCaptcha' };
      }

      setDayEndStatus('logging_in');
      setConnectionStatus('connecting');
      pushLog('loggingIn');

      const allowed = await checkUsernameSubscription(u);
      if (!allowed) {
        setDayEndStatus('disconnected');
        setConnectionStatus('failed');
        pushLog('loginFailed', 'error', 'Subscription inactive');
        return { ok: false, error: 'subscriptionInactive' };
      }

      await sleep(450);

      pushLog('loginOk', 'success', u);
      setIsAuthenticated(true);
      setLoggedInUser(u);

      if (rememberUsername) {
        const nextCreds: SavedCredentials = {
          username: u,
          password: savedCredentials?.remember ? password : '',
          remember: savedCredentials?.remember ?? false,
        };
        setSavedCredentials(nextCreds);
        try {
          localStorage.setItem(CREDS_KEY, JSON.stringify(nextCreds));
        } catch {
          // ignore
        }
      }

      setDayEndStatus('navigating');
      setConnectionStatus('loading_day_end');
      pushLog('openingDashboard');
      await sleep(260);
      pushLog('clickingFas');
      await sleep(220);
      pushLog('openingDayEnd');
      setDayEndStatus('loading_data');
      await sleep(280);

      extractAndSync(scenario, workingDate, denominationOverride);
      pushLog('dataExtracted', 'success', workingDate);
      return { ok: true };
    },
    [captchaCode, denominationOverride, extractAndSync, pushLog, refreshCaptcha, savedCredentials, scenario, workingDate],
  );

  const logout = useCallback(() => {
    executingRef.current = false;
    setIsAuthenticated(false);
    setLoggedInUser(null);
    setDayEndData(null);
    setRawExtracted(null);
    setDayEndStatus('disconnected');
    setConnectionStatus('connecting');
    setLastExecutionResult(null);
    setMonitorOpen(false);
    refreshCaptcha();
  }, [refreshCaptcha]);

  const saveCredentials = useCallback((creds: SavedCredentials) => {
    setSavedCredentials(creds);
    try {
      if (creds.remember || creds.username) {
        localStorage.setItem(CREDS_KEY, JSON.stringify(creds));
      } else {
        localStorage.removeItem(CREDS_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  const removeCredentials = useCallback(() => {
    setSavedCredentials(null);
    try {
      localStorage.removeItem(CREDS_KEY);
    } catch {
      // ignore
    }
  }, []);

  const setScenario = useCallback(
    (next: ErpScenarioId) => {
      if (executingRef.current) return;
      setScenarioState(next);
      setLastExecutionResult(null);
      if (isAuthenticated) {
        extractAndSync(next, workingDate, denominationOverride);
        pushLog('validating', 'info', next);
      }
    },
    [denominationOverride, extractAndSync, isAuthenticated, pushLog, workingDate],
  );

  const setDenominationOverride = useCallback(
    (val: string) => {
      setDenominationOverrideState(val);
      if (isAuthenticated && !executingRef.current) {
        extractAndSync(scenario, workingDate, val);
      }
    },
    [extractAndSync, isAuthenticated, scenario, workingDate],
  );

  const refreshDayEndData = useCallback(async () => {
    if (executingRef.current || isOperationActive(dayEndStatus)) return;
    setDayEndStatus('loading_data');
    setConnectionStatus('loading_day_end');
    await sleep(400);
    extractAndSync(scenario, workingDate, denominationOverride);
    pushLog('dataExtracted', 'success', workingDate);
  }, [dayEndStatus, denominationOverride, extractAndSync, pushLog, scenario, workingDate]);

  const setConfirmingState = useCallback(
    (confirming: boolean) => {
      if (executingRef.current) return;
      if (confirming) {
        setDayEndStatus('confirming');
        pushLog('confirming');
      } else if (dayEndData) {
        setDayEndStatus(dayEndData.canExecuteDayEnd ? 'ready' : 'blocked');
      }
    },
    [dayEndData, pushLog],
  );

  const executeDayEnd = useCallback(
    async (originalWorkingDate: string): Promise<DayEndExecutionResult> => {
      if (executingRef.current) {
        return {
          ok: false,
          status: 'failed',
          previousWorkingDate: originalWorkingDate,
          newWorkingDate: null,
          message: 'Operation already running',
          errorCode: 'busy',
        };
      }

      executingRef.current = true;
      setDayEndStatus('executing');
      pushLog('executing', 'info', originalWorkingDate);

      try {
        const preCheck = extractAndSync(scenario, workingDate, denominationOverride, true);
        if (!preCheck || !canStartExecution('ready', preCheck)) {
          const reason = preCheck?.blockingReasons[0] ?? 'erp_button_unavailable';
          setDayEndStatus('blocked');
          const res: DayEndExecutionResult = {
            ok: false,
            status: 'failed',
            previousWorkingDate: originalWorkingDate,
            newWorkingDate: null,
            message: reason,
            errorCode: reason,
          };
          setLastExecutionResult(res);
          return res;
        }

        // Open #divdayendmonitor and run each Hangfire service step
        setMonitorSteps(INITIAL_MONITOR_STEPS.map((s) => ({ ...s })));
        setMonitorOpen(true);
        pushLog('monitoring');

        for (let i = 0; i < INITIAL_MONITOR_STEPS.length; i++) {
          const nowStr = new Date().toTimeString().slice(0, 8);
          setMonitorSteps((prev) =>
            prev.map((step, idx) =>
              idx === i ? { ...step, status: 'Running', startedAt: nowStr } : step,
            ),
          );
          await sleep(420);
          const doneStr = new Date().toTimeString().slice(0, 8);
          setMonitorSteps((prev) =>
            prev.map((step, idx) =>
              idx === i ? { ...step, status: 'Completed', completedAt: doneStr } : step,
            ),
          );
        }

        await sleep(320);
        setMonitorOpen(false);

        // Mandatory Date-Based Success Verification via page reload
        setDayEndStatus('verifying');
        pushLog('verifying');
        await sleep(650);

        const nextErpDate =
          scenario === 'date_unchanged_uncertain'
            ? originalWorkingDate
            : addDaysIso(originalWorkingDate, 1);

        setWorkingDate(nextErpDate);
        const reloadedData = extractAndSync(scenario, nextErpDate, denominationOverride, true);
        const verification = verifyWorkingDateAdvancement(originalWorkingDate, reloadedData);

        if (verification.verified && verification.newWorkingDate) {
          pushLog('verifyOk', 'success', verification.newWorkingDate);
          setDayEndStatus('success');
          const successResult: DayEndExecutionResult = {
            ok: true,
            status: 'success',
            previousWorkingDate: originalWorkingDate,
            newWorkingDate: verification.newWorkingDate,
            message: 'Day End completed successfully',
          };
          setLastExecutionResult(successResult);
          return successResult;
        }

        if (verification.status === 'backwards') {
          pushLog('verifyFailed', 'error', 'date_backwards');
          setDayEndStatus('failed');
          const backRes: DayEndExecutionResult = {
            ok: false,
            status: 'failed',
            previousWorkingDate: originalWorkingDate,
            newWorkingDate: verification.newWorkingDate,
            message: 'date_backwards',
            errorCode: 'date_backwards',
          };
          setLastExecutionResult(backRes);
          return backRes;
        }

        pushLog('verifyUnchanged', 'error', originalWorkingDate);
        setDayEndStatus('uncertain');
        const uncertainRes: DayEndExecutionResult = {
          ok: false,
          status: 'uncertain',
          previousWorkingDate: originalWorkingDate,
          newWorkingDate: reloadedData?.workingDate ?? null,
          message: 'date_unchanged',
          errorCode: 'date_unchanged',
        };
        setLastExecutionResult(uncertainRes);
        return uncertainRes;
      } finally {
        executingRef.current = false;
      }
    },
    [denominationOverride, extractAndSync, pushLog, scenario, workingDate],
  );

  const clearExecutionResult = useCallback(() => {
    setLastExecutionResult(null);
    if (dayEndData) {
      setDayEndStatus(dayEndData.canExecuteDayEnd ? 'ready' : 'blocked');
    }
  }, [dayEndData]);

  const value = useMemo<ErpContextValue>(
    () => ({
      isAuthenticated,
      loggedInUser,
      savedCredentials,
      captchaCode,
      captchaImage,
      scenario,
      workingDate,
      denominationOverride,
      dayEndStatus,
      connectionStatus,
      dayEndData,
      rawExtracted,
      activity,
      monitorSteps,
      monitorOpen,
      lastExecutionResult,
      refreshCaptcha,
      login,
      logout,
      saveCredentials,
      removeCredentials,
      setScenario,
      setDenominationOverride,
      refreshDayEndData,
      executeDayEnd,
      setConfirmingState,
      clearExecutionResult,
    }),
    [
      isAuthenticated,
      loggedInUser,
      savedCredentials,
      captchaCode,
      captchaImage,
      scenario,
      workingDate,
      denominationOverride,
      dayEndStatus,
      connectionStatus,
      dayEndData,
      rawExtracted,
      activity,
      monitorSteps,
      monitorOpen,
      lastExecutionResult,
      refreshCaptcha,
      login,
      logout,
      saveCredentials,
      removeCredentials,
      setScenario,
      setDenominationOverride,
      refreshDayEndData,
      executeDayEnd,
      setConfirmingState,
      clearExecutionResult,
    ],
  );

  return <ErpContext.Provider value={value}>{children}</ErpContext.Provider>;
}

export function useErp() {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
