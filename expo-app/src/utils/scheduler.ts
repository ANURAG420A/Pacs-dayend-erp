import { NativeModules, PermissionsAndroid, Platform, Vibration } from "react-native";
import { FIREBASE_PUBLIC_CONFIG } from "../firebaseConfig";
import { storage } from "./storage";
import {
  DEFAULT_SCHEDULER_CONFIG,
  computeNextAlarmTimestamp,
  formatTime12h,
  isDayEndDoneForToday,
  type LastScheduledRun,
  type SchedulerConfig,
  type SchedulerJobMode,
  type UrgentAlertPayload,
} from "./schedulerHelpers";

export {
  DEFAULT_SCHEDULER_CONFIG,
  computeNextAlarmTimestamp,
  formatTime12h,
  isDayEndDoneForToday,
  type LastScheduledRun,
  type SchedulerConfig,
  type SchedulerJobMode,
  type UrgentAlertPayload,
};

export interface SchedulerPermissionStatus {
  nativeModuleAvailable: boolean;
  notificationsGranted: boolean;
  exactAlarmGranted: boolean;
  batteryOptimizationIgnored: boolean;
}

const CONFIG_STORAGE_KEY = "pacs_scheduler_config";
const LAST_RUN_STORAGE_KEY = "pacs_scheduler_last_run";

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
  getPermissionStatus(): Promise<{
    notificationsGranted: boolean;
    exactAlarmGranted: boolean;
    batteryOptimizationIgnored: boolean;
  }>;
  openExactAlarmSettings(): Promise<boolean>;
  requestIgnoreBatteryOptimization(): Promise<boolean>;
  openAppSettings(): Promise<boolean>;
  getLastRunState(): Promise<string | null>;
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

  async getPermissionStatus(): Promise<SchedulerPermissionStatus> {
    const bridge = getNativeBridge();
    if (!bridge) {
      return {
        nativeModuleAvailable: false,
        notificationsGranted: Platform.OS === "web",
        exactAlarmGranted: false,
        batteryOptimizationIgnored: false,
      };
    }
    try {
      const nativeStatus = await bridge.getPermissionStatus();
      return {
        nativeModuleAvailable: true,
        notificationsGranted: Boolean(nativeStatus.notificationsGranted),
        exactAlarmGranted: Boolean(nativeStatus.exactAlarmGranted),
        batteryOptimizationIgnored: Boolean(nativeStatus.batteryOptimizationIgnored),
      };
    } catch {
      return {
        nativeModuleAvailable: false,
        notificationsGranted: false,
        exactAlarmGranted: false,
        batteryOptimizationIgnored: false,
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

  async triggerNativeBackgroundRun(mode: SchedulerJobMode): Promise<boolean> {
    const bridge = getNativeBridge();
    if (!bridge) return false;
    try {
      return await bridge.triggerTestRun(mode);
    } catch {
      return false;
    }
  },
};
