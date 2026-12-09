import { NativeModules, PermissionsAndroid, Platform, Vibration } from "react-native";
import { FIREBASE_PUBLIC_CONFIG } from "../firebaseConfig";
import { storage } from "./storage";
import {
  DEFAULT_SCHEDULER_CONFIG,
  computeNextAlarmTimestamp,
  formatTime12h,
  getOemBatteryGuidance,
  isDayEndDoneForToday,
  type BackgroundDiagnosticsSnapshot,
  type LastScheduledRun,
  type NativeServiceRunMode,
  type OemGuidance,
  type PendingBackgroundOperation,
  type SchedulerConfig,
  type SchedulerJobMode,
  type UrgentAlertPayload,
} from "./schedulerHelpers";

export {
  DEFAULT_SCHEDULER_CONFIG,
  computeNextAlarmTimestamp,
  formatTime12h,
  getOemBatteryGuidance,
  isDayEndDoneForToday,
  type BackgroundDiagnosticsSnapshot,
  type LastScheduledRun,
  type NativeServiceRunMode,
  type OemGuidance,
  type PendingBackgroundOperation,
  type SchedulerConfig,
  type SchedulerJobMode,
  type UrgentAlertPayload,
};

export interface SchedulerPermissionStatus {
  nativeModuleAvailable: boolean;
  notificationsGranted: boolean;
  lockScreenNotificationsAvailable: boolean;
  exactAlarmGranted: boolean;
  batteryOptimizationIgnored: boolean;
  backgroundRestricted: boolean;
  overlayGranted: boolean;
  manufacturer: string;
  androidSdk: number;
}

const CONFIG_STORAGE_KEY = "pacs_scheduler_config";
const LAST_RUN_STORAGE_KEY = "pacs_scheduler_last_run";
const DIAG_STORAGE_KEY = "pacs_scheduler_diagnostics";

type ExecutionRecord = { date: string; kind: "normal" | "hangfire"; submitted: boolean };
interface NativeSchedulerBridge {
  acquireExecution(date: string, kind: string, account: string): Promise<string | null>;
  getPendingExecution(): Promise<string | null>;
  markExecutionSubmitted(): Promise<boolean>;
  recordExecutionPhase(phase: string): Promise<boolean>;
  releaseExecution(verified: boolean): Promise<boolean>;
  saveSchedule(configJson: string): Promise<boolean>;
  saveCredentials(username: string, password: string): Promise<boolean>;
  clearCredentials(): Promise<boolean>;
  flushCookies?(): Promise<boolean>;
  getPermissionStatus(): Promise<{
    notificationsGranted: boolean;
    lockScreenNotificationsAvailable?: boolean;
    exactAlarmGranted: boolean;
    batteryOptimizationIgnored: boolean;
    backgroundRestricted?: boolean;
    overlayGranted?: boolean;
    manufacturer?: string;
    androidSdk?: number;
  }>;
  openExactAlarmSettings(): Promise<boolean>;
  requestIgnoreBatteryOptimization(): Promise<boolean>;
  openOverlaySettings?(): Promise<boolean>;
  openAutostartOrBatterySettings?(): Promise<boolean>;
  openAppSettings(): Promise<boolean>;
  getLastRunState(): Promise<string | null>;
  getBackgroundDiagnostics?(): Promise<string | null>;
  updateSessionDiagnostics?(jsonStr: string): Promise<boolean>;
  sendTestNotification?(): Promise<boolean>;
  consumeInitialNotificationRoute?(): Promise<string | null>;
  getPendingBackgroundOperation?(): Promise<string | null>;
  clearPendingBackgroundOperation?(): Promise<boolean>;
  consumePendingAlert(): Promise<string | null>;
  triggerTestRun(mode: string): Promise<boolean>;
}

function getNativeBridge(): NativeSchedulerBridge | null {
  if (Platform.OS !== "android") return null;
  const mod = NativeModules?.DayEndScheduler as NativeSchedulerBridge | undefined;
  return mod && typeof mod.saveSchedule === "function" ? mod : null;
}

export function startUrgentVibration(): void {
  if (Platform.OS === "web") return;
  try {
    Vibration.vibrate([0, 750, 350, 750, 350, 950], true);
  } catch {
    // ignore
  }
}

export function stopUrgentVibration(): void {
  if (Platform.OS === "web") return;
  try {
    Vibration.cancel();
  } catch {
    // ignore
  }
}

export const scheduler = {
  async acquireExecution(date: string, kind: "normal" | "hangfire", account: string): Promise<ExecutionRecord | null> {
    try { const raw = await getNativeBridge()?.acquireExecution(date, kind, account); return raw ? JSON.parse(raw) : null; } catch { return null; }
  },
  async getPendingExecution(): Promise<ExecutionRecord | null> {
    try { const raw = await getNativeBridge()?.getPendingExecution(); return raw ? JSON.parse(raw) : null; } catch { return null; }
  },
  async markExecutionSubmitted(): Promise<boolean> {
    try { return await getNativeBridge()?.markExecutionSubmitted() === true; } catch { return false; }
  },
  async recordExecutionPhase(phase: string): Promise<void> {
    try { await getNativeBridge()?.recordExecutionPhase(phase); } catch { /* original submission marker stays intact */ }
  },
  async releaseExecution(verified: boolean): Promise<void> {
    try { await getNativeBridge()?.releaseExecution(verified); } catch { /* persisted marker remains fail-closed */ }
  },
  async getConfig(): Promise<SchedulerConfig> {
    const saved = await storage.getItem<Partial<SchedulerConfig> | null>(CONFIG_STORAGE_KEY, null);
    return {
      ...DEFAULT_SCHEDULER_CONFIG,
      ...(saved ?? {}),
    };
  },

  async saveConfig(next: SchedulerConfig): Promise<SchedulerConfig> {
    const normalized: SchedulerConfig = {
      checkEnabled: Boolean(next.checkEnabled),
      checkHour: Math.max(0, Math.min(23, Math.floor(next.checkHour))),
      checkMinute: Math.max(0, Math.min(59, Math.floor(next.checkMinute))),
      autoEnabled: Boolean(next.autoEnabled),
      autoHour: Math.max(0, Math.min(23, Math.floor(next.autoHour))),
      autoMinute: Math.max(0, Math.min(59, Math.floor(next.autoMinute))),
      autoFillHiddenCaptcha: Boolean(next.autoFillHiddenCaptcha),
      autoLoginOnStart: Boolean(next.autoLoginOnStart),
      monitoringTimeoutMs: Math.max(60000, Math.min(1800000, next.monitoringTimeoutMs ?? 900000)),
    };
    await storage.setItem(CONFIG_STORAGE_KEY, normalized);

    const bridge = getNativeBridge();
    if (bridge) {
      try {
        await bridge.saveSchedule(
          JSON.stringify({
            ...normalized,
            subscriptionProjectId: FIREBASE_PUBLIC_CONFIG.projectId,
            subscriptionApiKey: FIREBASE_PUBLIC_CONFIG.apiKey,
            subscriptionDatabaseId: FIREBASE_PUBLIC_CONFIG.firestoreDatabaseId,
          }),
        );
      } catch {
        // native bridge may be unavailable in Expo Go
      }
    }
    return normalized;
  },

  async syncNativeCredentials(username: string, password: string, rememberPassword: boolean): Promise<void> {
    const bridge = getNativeBridge();
    if (!bridge) return;
    try {
      if (rememberPassword && username.trim() && password) {
        await bridge.saveCredentials(username.trim(), password);
      } else {
        await bridge.clearCredentials();
      }
    } catch {
      // ignore
    }
  },

  async clearNativeCredentials(): Promise<void> {
    const bridge = getNativeBridge();
    if (!bridge) return;
    try {
      await bridge.clearCredentials();
    } catch {
      // ignore
    }
  },

  async flushCookies(): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge?.flushCookies) return false;
    try {
      return await bridge.flushCookies();
    } catch {
      return false;
    }
  },

  async getPermissionStatus(): Promise<SchedulerPermissionStatus> {
    const bridge = getNativeBridge();
    if (!bridge) {
      return {
        nativeModuleAvailable: false,
        notificationsGranted: Platform.OS === "web",
        lockScreenNotificationsAvailable: Platform.OS === "web",
        exactAlarmGranted: false,
        batteryOptimizationIgnored: false,
        backgroundRestricted: false,
        overlayGranted: false,
        manufacturer: Platform.OS,
        androidSdk: 0,
      };
    }
    try {
      const nativeStatus = await bridge.getPermissionStatus();
      return {
        nativeModuleAvailable: true,
        notificationsGranted: Boolean(nativeStatus.notificationsGranted),
        lockScreenNotificationsAvailable:
          nativeStatus.lockScreenNotificationsAvailable !== undefined
            ? Boolean(nativeStatus.lockScreenNotificationsAvailable)
            : Boolean(nativeStatus.notificationsGranted),
        exactAlarmGranted: Boolean(nativeStatus.exactAlarmGranted),
        batteryOptimizationIgnored: Boolean(nativeStatus.batteryOptimizationIgnored),
        backgroundRestricted: Boolean(nativeStatus.backgroundRestricted),
        overlayGranted: Boolean(nativeStatus.overlayGranted),
        manufacturer: String(nativeStatus.manufacturer || "Android"),
        androidSdk: Number(nativeStatus.androidSdk || 0),
      };
    } catch {
      return {
        nativeModuleAvailable: false,
        notificationsGranted: false,
        lockScreenNotificationsAvailable: false,
        exactAlarmGranted: false,
        batteryOptimizationIgnored: false,
        backgroundRestricted: false,
        overlayGranted: false,
        manufacturer: "Android",
        androidSdk: 0,
      };
    }
  },

  async requestNotificationPermission(): Promise<boolean> {
    if (Platform.OS !== "android") return false;
    if (typeof Platform.Version === "number" && Platform.Version >= 33) {
      try {
        const res = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        return res === PermissionsAndroid.RESULTS.GRANTED;
      } catch {
        return false;
      }
    }
    return true;
  },

  async openExactAlarmSettings(): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge) return false;
    try {
      return await bridge.openExactAlarmSettings();
    } catch {
      return false;
    }
  },

  async requestIgnoreBatteryOptimization(): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge) return false;
    try {
      return await bridge.requestIgnoreBatteryOptimization();
    } catch {
      return false;
    }
  },

  async openOverlaySettings(): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge?.openOverlaySettings) return false;
    try {
      return await bridge.openOverlaySettings();
    } catch {
      return false;
    }
  },

  async openAutostartOrBatterySettings(): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge) return false;
    try {
      if (bridge.openAutostartOrBatterySettings) {
        return await bridge.openAutostartOrBatterySettings();
      }
      return await bridge.openAppSettings();
    } catch {
      return false;
    }
  },

  async openAppSettings(): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge) return false;
    try {
      return await bridge.openAppSettings();
    } catch {
      return false;
    }
  },

  async getLastRunState(): Promise<LastScheduledRun | null> {
    const bridge = getNativeBridge();
    if (bridge) {
      try {
        const raw = await bridge.getLastRunState();
        if (raw) {
          const parsed = JSON.parse(raw) as LastScheduledRun;
          await storage.setItem(LAST_RUN_STORAGE_KEY, parsed);
          return parsed;
        }
      } catch {
        // fallback to storage
      }
    }
    return storage.getItem<LastScheduledRun | null>(LAST_RUN_STORAGE_KEY, null);
  },

  async saveLastRunState(run: LastScheduledRun): Promise<void> {
    await storage.setItem(LAST_RUN_STORAGE_KEY, run);
  },

  async getBackgroundDiagnostics(): Promise<BackgroundDiagnosticsSnapshot> {
    const fallback: BackgroundDiagnosticsSnapshot = {
      erpSessionStatus: "unknown",
      captchaStatus: "idle",
      serviceStatus: "idle",
      lastError: null,
      lastUpdatedAt: null,
      lastDailyCheck: null,
      lastAutoDayEnd: null,
      pendingOperation: null,
      lastDiagnosticResult: null,
    };
    const bridge = getNativeBridge();
    if (bridge?.getBackgroundDiagnostics) {
      try {
        const raw = await bridge.getBackgroundDiagnostics();
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<BackgroundDiagnosticsSnapshot>;
          const merged = { ...fallback, ...parsed };
          await storage.setItem(DIAG_STORAGE_KEY, merged);
          return merged;
        }
      } catch {
        // fallback to storage
      }
    }
    const stored = await storage.getItem<Partial<BackgroundDiagnosticsSnapshot> | null>(
      DIAG_STORAGE_KEY,
      null,
    );
    return { ...fallback, ...(stored ?? {}) };
  },

  async updateSessionDiagnostics(patch: {
    erpSessionStatus?: string;
    captchaStatus?: string;
    serviceStatus?: string;
    lastError?: string | null;
    lastDiagnosticResult?: {
      kind: string;
      ok: boolean;
      message: string;
      timestamp: number;
    } | null;
  }): Promise<void> {
    const cur = await scheduler.getBackgroundDiagnostics();
    const next: BackgroundDiagnosticsSnapshot = {
      ...cur,
      ...patch,
      lastUpdatedAt: Date.now(),
    };
    await storage.setItem(DIAG_STORAGE_KEY, next);
    const bridge = getNativeBridge();
    if (bridge?.updateSessionDiagnostics) {
      try {
        await bridge.updateSessionDiagnostics(JSON.stringify(patch));
      } catch {
        // ignore
      }
    }
  },

  async sendTestNotification(): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge?.sendTestNotification) return false;
    try {
      return await bridge.sendTestNotification();
    } catch {
      return false;
    }
  },

  async consumeInitialNotificationRoute(): Promise<string | null> {
    const bridge = getNativeBridge();
    if (!bridge?.consumeInitialNotificationRoute) return null;
    try {
      return await bridge.consumeInitialNotificationRoute();
    } catch {
      return null;
    }
  },

  async getPendingBackgroundOperation(): Promise<PendingBackgroundOperation | null> {
    const bridge = getNativeBridge();
    if (!bridge?.getPendingBackgroundOperation) return null;
    try {
      const raw = await bridge.getPendingBackgroundOperation();
      return raw ? (JSON.parse(raw) as PendingBackgroundOperation) : null;
    } catch {
      return null;
    }
  },

  async clearPendingBackgroundOperation(): Promise<void> {
    const bridge = getNativeBridge();
    if (!bridge?.clearPendingBackgroundOperation) return;
    try {
      await bridge.clearPendingBackgroundOperation();
    } catch {
      // ignore
    }
  },

  async consumePendingAlert(): Promise<UrgentAlertPayload | null> {
    const bridge = getNativeBridge();
    if (!bridge) return null;
    try {
      const raw = await bridge.consumePendingAlert();
      if (!raw) return null;
      return JSON.parse(raw) as UrgentAlertPayload;
    } catch {
      return null;
    }
  },

  async triggerNativeBackgroundRun(mode: NativeServiceRunMode): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge) return false;
    try {
      return await bridge.triggerTestRun(mode);
    } catch {
      return false;
    }
  },
};
