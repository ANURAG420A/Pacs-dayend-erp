import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { useToast } from "@/src/components/toast";
import { AppHeader, Banner, Card, PrimaryButton, TextField } from "@/src/components/ui";
import { SchedulerAlertModal } from "@/src/components/SchedulerAlertModal";
import { TimePickerModal } from "@/src/components/TimePickerModal";
import { useErp } from "@/src/erp/ErpProvider";
import { describeErpError } from "@/src/erp/errorMap";
import { credentials } from "@/src/utils/credentials";
import {
  DEFAULT_SCHEDULER_CONFIG,
  computeNextAlarmTimestamp,
  formatTime12h,
  getOemBatteryGuidance,
  scheduler,
  type BackgroundDiagnosticsSnapshot,
  type LastScheduledRun,
  type NativeServiceRunMode,
  type SchedulerConfig,
  type SchedulerJobMode,
  type SchedulerPermissionStatus,
  type UrgentAlertPayload,
} from "@/src/utils/scheduler";

export default function SettingsScreen() {
  const erp = useErp();
  const { t, lang, setLang } = useLang();
  const { colors } = useTheme();
  const styles = useStyles();
  const router = useRouter();
  const toast = useToast();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);

  const [schedConfig, setSchedConfig] = useState<SchedulerConfig>(DEFAULT_SCHEDULER_CONFIG);
  const [perms, setPerms] = useState<SchedulerPermissionStatus>({
    nativeModuleAvailable: false,
    notificationsGranted: false,
    lockScreenNotificationsAvailable: false,
    exactAlarmGranted: false,
    batteryOptimizationIgnored: false,
    backgroundRestricted: false,
    overlayGranted: false,
    manufacturer: "Android",
    androidSdk: 0,
  });
  const [diagnostics, setDiagnostics] = useState<BackgroundDiagnosticsSnapshot>({
    erpSessionStatus: "unknown",
    captchaStatus: "idle",
    serviceStatus: "idle",
    lastError: null,
    lastUpdatedAt: null,
    lastDailyCheck: null,
    lastAutoDayEnd: null,
    nextDailyCheckAt: null,
    nextAutoDayEndAt: null,
    pendingOperation: null,
    lastDiagnosticResult: null,
  });
  const [lastRun, setLastRun] = useState<LastScheduledRun | null>(null);
  const [pickerTarget, setPickerTarget] = useState<"check" | "auto" | null>(null);
  const [testAlert, setTestAlert] = useState<UrgentAlertPayload | null>(null);
  const [runningTest, setRunningTest] = useState(false);
  const [runningDiag, setRunningDiag] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadSchedulerState = useCallback(async () => {
    const [cfg, p, lr, diag] = await Promise.all([
      scheduler.getConfig(),
      scheduler.getPermissionStatus(),
      scheduler.getLastRunState(),
      scheduler.getBackgroundDiagnostics(),
    ]);
    if (!mountedRef.current) return;
    setSchedConfig(cfg);
    setPerms(p);
    setLastRun(lr);
    setDiagnostics(diag);
  }, []);

  useEffect(() => {
    credentials.get().then((a) => {
      if (a) {
        setUsername(a.username);
        setPassword(a.password);
        setRemember(a.remember);
      }
    });
    void loadSchedulerState();
  }, [loadSchedulerState]);

  useFocusEffect(
    useCallback(() => {
      void loadSchedulerState();
    }, [loadSchedulerState]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void loadSchedulerState();
      }
    });
    return () => sub.remove();
  }, [loadSchedulerState]);

  const hasSavedPassword = Boolean(remember && username.trim() && password);

  const updateSchedule = async (patch: Partial<SchedulerConfig>) => {
    const next = await scheduler.saveConfig({ ...schedConfig, ...patch });
    setSchedConfig(next);
    toast.show(t.scheduler.scheduleSaved, "success");
  };

  const onSaveAccount = async () => {
    await credentials.save({
      username: username.trim(),
      password: remember ? password : "",
      remember,
    });
    toast.show(t.settings.saved, "success");
  };

  const onRemoveAccount = async () => {
    await credentials.remove();
    setUsername("");
    setPassword("");
    setRemember(false);
    if (schedConfig.checkEnabled || schedConfig.autoEnabled || schedConfig.autoLoginOnStart) {
      await updateSchedule({
        checkEnabled: false,
        autoEnabled: false,
        autoLoginOnStart: false,
      });
    }
    toast.show(t.settings.removed, "info");
  };

  const onToggleDailyCheck = async (enabled: boolean) => {
    if (enabled && !hasSavedPassword) {
      toast.show(t.scheduler.savedCredsRequired, "error");
      return;
    }
    if (enabled) {
      await credentials.save({ username: username.trim(), password, remember: true });
      await scheduler.requestNotificationPermission();
      const nextPerms = await scheduler.getPermissionStatus();
      setPerms(nextPerms);
    }
    await updateSchedule({ checkEnabled: enabled });
  };

  const onToggleAutoDayEnd = async (enabled: boolean) => {
    if (enabled && !hasSavedPassword) {
      toast.show(t.scheduler.savedCredsRequired, "error");
      return;
    }
    if (enabled) {
      await credentials.save({ username: username.trim(), password, remember: true });
      await scheduler.requestNotificationPermission();
      const nextPerms = await scheduler.getPermissionStatus();
      setPerms(nextPerms);
    }
    await updateSchedule({ autoEnabled: enabled });
  };

  const resolveCredsForRun = async (): Promise<{ username: string; password: string } | null> => {
    const u = username.trim();
    if (u && password) return { username: u, password };
    const saved = await credentials.get();
    if (saved?.username?.trim() && saved.password) {
      return { username: saved.username.trim(), password: saved.password };
    }
    return null;
  };

  const handleRunOutcome = async (run: LastScheduledRun) => {
    await scheduler.saveLastRunState(run);
    setLastRun(run);

    if (run.outcome === "test_ready") { toast.show(run.message, "success"); return; }
    if (run.outcome === "already_done") {
      toast.show(t.scheduler.alreadyDoneToast, "success");
      return;
    }
    if (run.outcome === "auto_success") {
      toast.show(
        run.workingDate
          ? `${t.dayend.successTitle} (${run.workingDate})`
          : t.dayend.successTitle,
        "success",
      );
      return;
    }
    if (run.outcome === "pending_alert") {
      setTestAlert({
        kind: "pending",
        title: t.scheduler.pendingAlertTitle,
        body: run.workingDate
          ? `${t.scheduler.pendingAlertBody} (${run.workingDate})`
          : t.scheduler.pendingAlertBody,
        vibrate: true,
        timestamp: Date.now(),
      });
      return;
    }
    if (run.outcome === "uncertain") {
      setTestAlert({
        kind: "uncertain",
        title: t.dayend.uncertainTitle,
        body: describeErpError(run.message, t),
        vibrate: true,
        timestamp: Date.now(),
      });
      return;
    }
    setTestAlert({
      kind: "failed",
      title: t.dayend.failedTitle,
      body: describeErpError(run.message, t),
      vibrate: true,
      timestamp: Date.now(),
    });
  };

  const runTestAction = async (mode: SchedulerJobMode) => {
    const creds = await resolveCredsForRun();
    if (!creds) {
      toast.show(t.scheduler.savedCredsRequired, "error");
      return;
    }

    setRunningTest(true);
    try {
      if (perms.nativeModuleAvailable) {
        await credentials.save({
          username: creds.username,
          password: creds.password,
          remember: true,
        });
        await scheduler.saveConfig(schedConfig);
        const beforeTs = (await scheduler.getLastRunState())?.timestamp ?? 0;
        if (!(await scheduler.triggerNativeBackgroundRun(mode))) { toast.show("Native test service unavailable", "error"); return; }
        toast.show(
          mode === "test_dayend"
            ? t.scheduler.autoDayEndTitle
            : t.scheduler.dailyCheckTitle,
          "info",
        );

        const deadline = Date.now() + 45_000;
        while (mountedRef.current && Date.now() < deadline) {
          await new Promise<void>((r) => setTimeout(r, 1400));
          if (!mountedRef.current) break;
          const latest = await scheduler.getLastRunState();
          if (!mountedRef.current) break;
          if (latest && latest.timestamp > beforeTs) {
            setLastRun(latest);
            const pendingAlert = await scheduler.consumePendingAlert();
            if (!mountedRef.current) break;
            if (pendingAlert) {
              setTestAlert(pendingAlert);
            } else if (latest.outcome === "already_done") {
              toast.show(t.scheduler.alreadyDoneToast, "success");
            } else if (latest.outcome === "test_ready") {
              toast.show(latest.message, "success");
            } else if (latest.mode === "test_dayend") {
              toast.show(latest.message, "error");
            } else if (latest.outcome === "auto_success") {
              toast.show(t.dayend.successTitle, "success");
            }
            break;
          }
        }
        return;
      }

      const run = await erp.runScheduledJobInWebView(
        mode,
        creds.username,
        creds.password,
      );
      if (!mountedRef.current) return;
      await handleRunOutcome(run);
    } finally {
      if (mountedRef.current) setRunningTest(false);
    }
  };

  const onTestCheckNow = () => runTestAction("daily_check");

  const onTestAutoNow = () => runTestAction("test_dayend");

  const recordDiagOutcome = async (kind: string, ok: boolean, message: string) => {
    await scheduler.updateSessionDiagnostics({
      lastDiagnosticResult: { kind, ok, message, timestamp: Date.now() },
      lastError: ok ? null : message,
    });
    if (mountedRef.current) {
      await loadSchedulerState();
      toast.show(message, ok ? "success" : "error");
    }
  };

  const onTestNotification = async () => {
    setRunningDiag("notification");
    try {
      if (perms.nativeModuleAvailable) {
        const sent = await scheduler.sendTestNotification();
        await recordDiagOutcome(
          "notification",
          sent,
          sent
            ? "Test notification posted (lock-screen safe)."
            : "Could not post notification. Check notification permission.",
        );
      } else {
        setTestAlert({
          kind: "info",
          title: "PACS Day End Test Notification",
          body: "In-app alert preview works cleanly.",
          vibrate: true,
          timestamp: Date.now(),
        });
        await recordDiagOutcome("notification", true, "In-app test alert displayed.");
      }
    } finally {
      if (mountedRef.current) setRunningDiag(null);
    }
  };

  const onTestBackgroundService = async () => {
    setRunningDiag("service");
    try {
      if (!perms.nativeModuleAvailable) {
        await recordDiagOutcome(
          "service",
          false,
          "Native Android service requires installed Android APK build.",
        );
        return;
      }
      const beforeTs = (await scheduler.getLastRunState())?.timestamp ?? 0;
      const started = await scheduler.triggerNativeBackgroundRun("diag_service" as NativeServiceRunMode);
      if (!started) {
        await recordDiagOutcome("service", false, "Failed to start foreground background service.");
        return;
      }
      const deadline = Date.now() + 15_000;
      let finishedDiag = false;
      while (mountedRef.current && Date.now() < deadline) {
        await new Promise<void>((r) => setTimeout(r, 800));
        const latest = await scheduler.getLastRunState();
        if (latest && latest.timestamp > beforeTs) {
          finishedDiag = true;
          await recordDiagOutcome("service", true, latest.message || "Background service verified.");
          break;
        }
      }
      if (!finishedDiag) {
        await recordDiagOutcome("service", false, "Background service diagnostic timed out.");
      }
    } finally {
      if (mountedRef.current) setRunningDiag(null);
    }
  };

  const onTestErpSession = async () => {
    setRunningDiag("session");
    try {
      const res = await erp.testErpSessionNonDestructive();
      await recordDiagOutcome("session", res.ok, res.message);
    } finally {
      if (mountedRef.current) setRunningDiag(null);
    }
  };

  const onTestCaptchaLoading = async () => {
    setRunningDiag("captcha");
    try {
      const res = await erp.testCaptchaLoadingNonDestructive();
      await recordDiagOutcome("captcha", res.ok, res.message);
    } finally {
      if (mountedRef.current) setRunningDiag(null);
    }
  };

  const onClearSession = async () => {
    await erp.clearSession();
    toast.show(t.settings.cleared, "info");
    router.replace("/login");
  };

  const oemGuidance = getOemBatteryGuidance(perms.manufacturer);
  const nextCheckText = schedConfig.checkEnabled
    ? new Date(
        diagnostics.nextDailyCheckAt ||
          computeNextAlarmTimestamp(schedConfig.checkHour, schedConfig.checkMinute),
      ).toLocaleString()
    : t.scheduler.diagNotScheduled;
  const nextAutoText = schedConfig.autoEnabled
    ? new Date(
        diagnostics.nextAutoDayEndAt ||
          computeNextAlarmTimestamp(schedConfig.autoHour, schedConfig.autoMinute),
      ).toLocaleString()
    : t.scheduler.diagNotScheduled;

  return (
    <View style={styles.screen}>
      <AppHeader
        title={t.settings.title}
        subtitle={t.settings.subtitle}
        onBack={() => router.back()}
        showWebsiteButton={false}
        showActivity={false}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card testID="settings-account-card">
          <Text style={styles.sectionTitle}>{t.settings.accountTitle}</Text>
          <TextField
            label={t.settings.username}
            value={username}
            onChangeText={setUsername}
            placeholder={t.settings.username}
            testID="settings-username-input"
          />
          <TextField
            label={t.settings.password}
            value={password}
            onChangeText={setPassword}
            placeholder={t.settings.password}
            secure
            testID="settings-password-input"
          />
          <Text style={styles.hint}>{t.settings.passwordHint}</Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t.settings.remember}</Text>
            <Switch
              testID="settings-remember-switch"
              value={remember}
              onValueChange={setRemember}
              trackColor={{ false: colors.border, true: colors.brandPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <PrimaryButton
            label={t.settings.save}
            onPress={onSaveAccount}
            testID="settings-save-btn"
          />
          <PrimaryButton
            label={t.settings.remove}
            onPress={onRemoveAccount}
            variant="outline"
            testID="settings-remove-btn"
          />
        </Card>

        <Card testID="settings-scheduler-card">
          <Text style={styles.sectionTitle}>{t.scheduler.title}</Text>
          <Text style={styles.hint}>{t.scheduler.subtitle}</Text>

          {!hasSavedPassword ? (
            <Banner kind="warning" text={t.scheduler.savedCredsRequired} />
          ) : null}

          <View style={styles.switchRow}>
            <View style={styles.switchMeta}>
              <Text style={styles.switchLabel}>{t.scheduler.autoFillCaptcha}</Text>
            </View>
            <Switch
              testID="settings-autofill-captcha-switch"
              value={schedConfig.autoFillHiddenCaptcha}
              onValueChange={(v) => void updateSchedule({ autoFillHiddenCaptcha: v })}
              trackColor={{ false: colors.border, true: colors.brandPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchMeta}>
              <Text style={styles.switchLabel}>{t.scheduler.autoLoginStart}</Text>
            </View>
            <Switch
              testID="settings-autologin-switch"
              value={schedConfig.autoLoginOnStart}
              onValueChange={(v) => {
                if (v && !hasSavedPassword) {
                  toast.show(t.scheduler.savedCredsRequired, "error");
                  return;
                }
                void updateSchedule({ autoLoginOnStart: v });
              }}
              trackColor={{ false: colors.border, true: colors.brandPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.divider} />

          {/* Daily Check Alarm (Default 8:00 PM) */}
          <View style={styles.switchRow}>
            <View style={styles.switchMeta}>
              <Text style={styles.switchLabel}>{t.scheduler.dailyCheckTitle}</Text>
              <Text style={styles.hint}>{t.scheduler.dailyCheckDesc}</Text>
            </View>
            <Switch
              testID="settings-daily-check-switch"
              value={schedConfig.checkEnabled}
              onValueChange={(v) => void onToggleDailyCheck(v)}
              trackColor={{ false: colors.border, true: colors.brandPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <Pressable
            testID="settings-check-time-btn"
            onPress={() => setPickerTarget("check")}
            style={styles.timeRow}
          >
            <View style={styles.timeLeft}>
              <Ionicons name="alarm-outline" size={18} color={colors.brandSecondary} />
              <Text style={styles.switchLabel}>{t.scheduler.checkTime}</Text>
            </View>
            <View style={styles.timeBadge}>
              <Text style={styles.timeBadgeText}>
                {formatTime12h(schedConfig.checkHour, schedConfig.checkMinute)}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.brandSecondary} />
            </View>
          </Pressable>

          <View style={styles.divider} />

          {/* Auto Day End Execution (Default 10:00 PM) */}
          <View style={styles.switchRow}>
            <View style={styles.switchMeta}>
              <Text style={styles.switchLabel}>{t.scheduler.autoDayEndTitle}</Text>
              <Text style={styles.hint}>{t.scheduler.autoDayEndDesc}</Text>
            </View>
            <Switch
              testID="settings-auto-dayend-switch"
              value={schedConfig.autoEnabled}
              onValueChange={(v) => void onToggleAutoDayEnd(v)}
              trackColor={{ false: colors.border, true: colors.brandPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>

          <Pressable
            testID="settings-auto-time-btn"
            onPress={() => setPickerTarget("auto")}
            style={styles.timeRow}
          >
            <View style={styles.timeLeft}>
              <Ionicons name="time-outline" size={18} color={colors.brandSecondary} />
              <Text style={styles.switchLabel}>{t.scheduler.autoTime}</Text>
            </View>
            <View style={styles.timeBadge}>
              <Text style={styles.timeBadgeText}>
                {formatTime12h(schedConfig.autoHour, schedConfig.autoMinute)}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.brandSecondary} />
            </View>
          </Pressable>

          <View style={styles.divider} />

          {/* Background Permissions Checklist */}
          <Text style={styles.subSectionTitle}>{t.scheduler.permsTitle}</Text>
          {!perms.nativeModuleAvailable ? (
            <Text style={styles.hint}>{t.scheduler.nativeBuildRequired}</Text>
          ) : null}

          <View style={styles.permRow}>
            <Text style={styles.permLabel}>{t.scheduler.permNotifications}</Text>
            <Pressable
              onPress={async () => {
                await scheduler.requestNotificationPermission();
                await loadSchedulerState();
              }}
              style={[
                styles.permBtn,
                perms.notificationsGranted ? styles.permBtnOk : styles.permBtnWarn,
              ]}
            >
              <Text
                style={[
                  styles.permBtnText,
                  { color: perms.notificationsGranted ? colors.success : colors.warning },
                ]}
              >
                {perms.notificationsGranted ? t.scheduler.permGranted : t.scheduler.grantBtn}
              </Text>
            </Pressable>
          </View>

          <View style={styles.permRow}>
            <Text style={styles.permLabel}>{t.scheduler.permLockScreen}</Text>
            <Pressable
              onPress={() => void scheduler.openAppSettings()}
              style={[
                styles.permBtn,
                perms.lockScreenNotificationsAvailable ? styles.permBtnOk : styles.permBtnWarn,
              ]}
            >
              <Text
                style={[
                  styles.permBtnText,
                  {
                    color: perms.lockScreenNotificationsAvailable ? colors.success : colors.warning,
                  },
                ]}
              >
                {perms.lockScreenNotificationsAvailable
                  ? t.scheduler.permGranted
                  : t.scheduler.permMissing}
              </Text>
            </Pressable>
          </View>

          <View style={styles.permRow}>
            <Text style={styles.permLabel}>{t.scheduler.permOverlay}</Text>
            <Pressable
              testID="settings-overlay-perm-btn"
              onPress={() => void scheduler.openOverlaySettings()}
              style={[
                styles.permBtn,
                perms.overlayGranted ? styles.permBtnOk : styles.permBtnWarn,
              ]}
            >
              <Text
                style={[
                  styles.permBtnText,
                  { color: perms.overlayGranted ? colors.success : colors.warning },
                ]}
              >
                {perms.overlayGranted ? t.scheduler.permGranted : t.scheduler.grantBtn}
              </Text>
            </Pressable>
          </View>

          <View style={styles.permRow}>
            <Text style={styles.permLabel}>{t.scheduler.permExactAlarm}</Text>
            <Pressable
              onPress={() => void scheduler.openExactAlarmSettings()}
              style={[
                styles.permBtn,
                perms.exactAlarmGranted ? styles.permBtnOk : styles.permBtnWarn,
              ]}
            >
              <Text
                style={[
                  styles.permBtnText,
                  { color: perms.exactAlarmGranted ? colors.success : colors.warning },
                ]}
              >
                {perms.exactAlarmGranted ? t.scheduler.permGranted : t.scheduler.grantBtn}
              </Text>
            </Pressable>
          </View>

          <View style={styles.permRow}>
            <Text style={styles.permLabel}>{t.scheduler.permBattery}</Text>
            <Pressable
              onPress={() => void scheduler.requestIgnoreBatteryOptimization()}
              style={[
                styles.permBtn,
                perms.batteryOptimizationIgnored ? styles.permBtnOk : styles.permBtnWarn,
              ]}
            >
              <Text
                style={[
                  styles.permBtnText,
                  { color: perms.batteryOptimizationIgnored ? colors.success : colors.warning },
                ]}
              >
                {perms.batteryOptimizationIgnored ? t.scheduler.permGranted : t.scheduler.grantBtn}
              </Text>
            </Pressable>
          </View>

          <View style={styles.permRow}>
            <Text style={styles.permLabel}>{t.scheduler.permBgRestricted}</Text>
            <Pressable
              onPress={() => void scheduler.openAutostartOrBatterySettings()}
              style={[
                styles.permBtn,
                !perms.backgroundRestricted ? styles.permBtnOk : styles.permBtnWarn,
              ]}
            >
              <Text
                style={[
                  styles.permBtnText,
                  { color: !perms.backgroundRestricted ? colors.success : colors.warning },
                ]}
              >
                {perms.backgroundRestricted
                  ? t.scheduler.permRestrictedYes
                  : t.scheduler.permRestrictedNo}
              </Text>
            </Pressable>
          </View>

          <View style={styles.oemCard}>
            <Text style={styles.lastRunTitle}>{oemGuidance.vendor}</Text>
            <Text style={styles.hint}>{lang === "hi" ? oemGuidance.stepsHi : oemGuidance.stepsEn}</Text>
          </View>

          {perms.nativeModuleAvailable ? (
            <View style={styles.testActions}>
              <PrimaryButton
                label={t.scheduler.openOemSettings}
                onPress={() => void scheduler.openAutostartOrBatterySettings()}
                variant="outline"
                testID="settings-open-oem-settings-btn"
              />
              <PrimaryButton
                label={t.scheduler.openAppSettings}
                onPress={() => void scheduler.openAppSettings()}
                variant="outline"
                testID="settings-open-app-settings-btn"
              />
            </View>
          ) : null}

          <View style={styles.divider} />

          {/* Test Controls & Last Run */}
          <View style={styles.testActions}>
            <PrimaryButton
              label={t.scheduler.testCheckNow}
              onPress={() => void onTestCheckNow()}
              loading={runningTest}
              variant="outline"
              testID="settings-test-check-btn"
            />
            <PrimaryButton
              label={t.scheduler.testAutoNow}
              onPress={() => void onTestAutoNow()}
              loading={runningTest}
              variant="outline"
              testID="settings-test-auto-btn"
            />
            <PrimaryButton
              label={t.scheduler.testAlertBtn}
              onPress={() =>
                setTestAlert({
                  kind: "pending",
                  title: t.scheduler.pendingAlertTitle,
                  body: t.scheduler.pendingAlertBody,
                  vibrate: true,
                  timestamp: Date.now(),
                })
              }
              variant="outline"
              testID="settings-test-alert-btn"
            />
          </View>

          <View style={styles.lastRunBox}>
            <Text style={styles.lastRunTitle}>{t.scheduler.lastRunTitle}</Text>
            {lastRun ? (
              <>
                <Text style={styles.lastRunMeta}>
                  {new Date(lastRun.timestamp).toLocaleString()} · {lastRun.outcome}
                  {lastRun.workingDate ? ` · ${lastRun.workingDate}` : ""}
                </Text>
                <Text style={styles.hint}>{lastRun.message}</Text>
                {lastRun.logs && lastRun.logs.length > 0 ? (
                  <View style={styles.logList}>
                    {lastRun.logs.slice(-8).map((line, i) => (
                      <Text key={`${i}-${line}`} style={styles.logLine}>
                        {line}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </>
            ) : (
              <Text style={styles.hint}>{t.scheduler.noRunsYet}</Text>
            )}
          </View>
        </Card>

        <Card testID="settings-diagnostics-card">
          <Text style={styles.sectionTitle}>{t.scheduler.diagTitle}</Text>
          <Text style={styles.hint}>{t.scheduler.diagSubtitle}</Text>

          <View style={styles.diagGrid}>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagDevice}</Text>
              <Text style={styles.diagVal}>{oemGuidance.vendor}</Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.permNotifications}</Text>
              <Text style={styles.diagVal}>
                {perms.notificationsGranted ? t.scheduler.permGranted : t.scheduler.permMissing}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.permLockScreen}</Text>
              <Text style={styles.diagVal}>
                {perms.lockScreenNotificationsAvailable
                  ? t.scheduler.permGranted
                  : t.scheduler.permMissing}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.permOverlay}</Text>
              <Text style={styles.diagVal}>
                {perms.overlayGranted ? t.scheduler.permGranted : t.scheduler.permMissing}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.permBattery}</Text>
              <Text style={styles.diagVal}>
                {perms.batteryOptimizationIgnored ? t.scheduler.permGranted : t.scheduler.permMissing}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.permExactAlarm}</Text>
              <Text style={styles.diagVal}>
                {perms.exactAlarmGranted ? t.scheduler.permGranted : t.scheduler.permMissing}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagSessionStatus}</Text>
              <Text style={styles.diagVal}>
                {diagnostics.erpSessionStatus !== "unknown"
                  ? diagnostics.erpSessionStatus
                  : erp.erpSessionState}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagCaptchaStatus}</Text>
              <Text style={styles.diagVal}>
                {diagnostics.captchaStatus !== "idle"
                  ? diagnostics.captchaStatus
                  : erp.captchaStatus}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagServiceStatus}</Text>
              <Text style={styles.diagVal}>{diagnostics.serviceStatus}</Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagLastDailyCheck}</Text>
              <Text style={styles.diagVal}>
                {diagnostics.lastDailyCheck
                  ? `${diagnostics.lastDailyCheck.outcome} (${new Date(diagnostics.lastDailyCheck.timestamp).toLocaleTimeString()})`
                  : t.scheduler.diagNone}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagLastAutoDayEnd}</Text>
              <Text style={styles.diagVal}>
                {diagnostics.lastAutoDayEnd
                  ? `${diagnostics.lastAutoDayEnd.outcome} (${new Date(diagnostics.lastAutoDayEnd.timestamp).toLocaleTimeString()})`
                  : t.scheduler.diagNone}
              </Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagNextCheck}</Text>
              <Text style={styles.diagVal}>{nextCheckText}</Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagNextAuto}</Text>
              <Text style={styles.diagVal}>{nextAutoText}</Text>
            </View>
            <View style={styles.diagRow}>
              <Text style={styles.diagKey}>{t.scheduler.diagLastError}</Text>
              <Text style={[styles.diagVal, diagnostics.lastError ? { color: colors.error } : null]}>
                {diagnostics.lastError || t.scheduler.diagNone}
              </Text>
            </View>
          </View>

          {diagnostics.lastDiagnosticResult ? (
            <Banner
              kind={diagnostics.lastDiagnosticResult.ok ? "info" : "warning"}
              text={diagnostics.lastDiagnosticResult.message}
              testID="settings-diag-result-banner"
            />
          ) : null}

          <View style={styles.testActions}>
            <PrimaryButton
              label={t.scheduler.diagTestNotification}
              onPress={() => void onTestNotification()}
              loading={runningDiag === "notification"}
              variant="outline"
              testID="diag-test-notification-btn"
            />
            <PrimaryButton
              label={t.scheduler.diagTestService}
              onPress={() => void onTestBackgroundService()}
              loading={runningDiag === "service"}
              variant="outline"
              testID="diag-test-service-btn"
            />
            <PrimaryButton
              label={t.scheduler.diagTestSession}
              onPress={() => void onTestErpSession()}
              loading={runningDiag === "session"}
              variant="outline"
              testID="diag-test-session-btn"
            />
            <PrimaryButton
              label={t.scheduler.diagTestCaptcha}
              onPress={() => void onTestCaptchaLoading()}
              loading={runningDiag === "captcha"}
              variant="outline"
              testID="diag-test-captcha-btn"
            />
            <PrimaryButton
              label={t.scheduler.diagTestReadiness}
              onPress={() => void onTestAutoNow()}
              loading={runningTest}
              variant="outline"
              testID="diag-test-readiness-btn"
            />
          </View>
        </Card>

        <Card testID="settings-prefs-card">
          <Text style={styles.sectionTitle}>{t.settings.prefsTitle}</Text>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{t.settings.language}</Text>
            <View style={styles.langGroup}>
              <Pressable
                testID="settings-lang-en"
                onPress={() => setLang("en")}
                style={[styles.langBtn, lang === "en" && styles.langBtnActive]}
              >
                <Text style={[styles.langText, lang === "en" && styles.langTextActive]}>
                  English
                </Text>
              </Pressable>
              <Pressable
                testID="settings-lang-hi"
                onPress={() => setLang("hi")}
                style={[styles.langBtn, lang === "hi" && styles.langBtnActive]}
              >
                <Text style={[styles.langText, lang === "hi" && styles.langTextActive]}>
                  हिंदी
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchMeta}>
              <Text style={styles.switchLabel}>{t.settings.testMode}</Text>
              <Text style={styles.hint}>{t.settings.testModeDesc}</Text>
            </View>
            <Switch
              testID="settings-testmode-switch"
              value={erp.testMode}
              onValueChange={(v) => erp.setTestMode(v)}
              trackColor={{ false: colors.border, true: colors.brandPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>
        </Card>

        <Card testID="settings-session-card">
          <Text style={styles.sectionTitle}>{t.settings.sessionTitle}</Text>
          {erp.loggedInUser ? (
            <View style={styles.userRow}>
              <Ionicons name="person-circle-outline" size={20} color={colors.brandSecondary} />
              <Text style={styles.userText}>{erp.loggedInUser}</Text>
            </View>
          ) : null}
          <PrimaryButton
            label={t.settings.clearSession}
            onPress={onClearSession}
            variant="danger"
            testID="settings-clear-session-btn"
          />
        </Card>
      </ScrollView>

      <TimePickerModal
        visible={pickerTarget !== null}
        title={pickerTarget === "auto" ? t.scheduler.autoTime : t.scheduler.checkTime}
        hour24={pickerTarget === "auto" ? schedConfig.autoHour : schedConfig.checkHour}
        minute={pickerTarget === "auto" ? schedConfig.autoMinute : schedConfig.checkMinute}
        onCancel={() => setPickerTarget(null)}
        onConfirm={(hour, minute) => {
          const target = pickerTarget;
          setPickerTarget(null);
          if (target === "auto") {
            void updateSchedule({ autoHour: hour, autoMinute: minute });
          } else if (target === "check") {
            void updateSchedule({ checkHour: hour, checkMinute: minute });
          }
        }}
      />

      <SchedulerAlertModal
        alert={testAlert}
        onDismiss={() => setTestAlert(null)}
        onOpenDayEnd={() => router.replace("/dayend")}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.surface,
  },
  scroll: {
    padding: 16,
    gap: 16,
    paddingBottom: 36,
  },
  sectionTitle: {
    color: c.onSurface,
    fontSize: 16,
    fontWeight: "700",
  },
  subSectionTitle: {
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "700",
  },
  hint: {
    color: c.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  switchMeta: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  timeLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  timeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  timeBadgeText: {
    color: c.brandSecondary,
    fontSize: 14,
    fontWeight: "700",
  },
  permRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  permLabel: {
    flex: 1,
    color: c.onSurface,
    fontSize: 13,
    fontWeight: "600",
  },
  permBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  permBtnOk: {
    backgroundColor: c.successBg,
    borderColor: c.success,
  },
  permBtnWarn: {
    backgroundColor: c.warningBg,
    borderColor: c.warning,
  },
  permBtnText: {
    fontSize: 12,
    fontWeight: "700",
  },
  testActions: {
    gap: 8,
  },
  lastRunBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    gap: 4,
  },
  lastRunTitle: {
    color: c.onSurface,
    fontSize: 13,
    fontWeight: "700",
  },
  lastRunMeta: {
    color: c.brandSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  logList: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: c.divider,
    gap: 2,
  },
  logLine: {
    color: c.muted,
    fontSize: 11,
    lineHeight: 15,
  },
  langGroup: {
    flexDirection: "row",
    backgroundColor: c.surfaceTertiary,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    padding: 3,
    gap: 4,
  },
  langBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  langBtnActive: {
    backgroundColor: c.brandPrimary,
  },
  langText: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  langTextActive: {
    color: "#FFFFFF",
  },
  divider: {
    height: 1,
    backgroundColor: c.divider,
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  userText: {
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
  oemCard: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    gap: 4,
  },
  diagGrid: {
    gap: 6,
    padding: 10,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  diagRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  diagKey: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
  },
  diagVal: {
    color: c.onSurface,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    flexShrink: 1,
  },
}));
