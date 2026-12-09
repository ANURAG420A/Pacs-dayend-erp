import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { Banner, PrimaryButton } from "@/src/components/ui";
import { ActivityStrip } from "@/src/components/activity";
import { ConnectionStatusHeader } from "@/src/components/ConnectionStatus";
import { WorkingDateCard } from "@/src/components/WorkingDateCard";
import { BalanceSummaryGrid } from "@/src/components/BalanceCard";
import { PendingVoucherCard } from "@/src/components/PendingVoucherCard";
import { DayEndButton } from "@/src/components/DayEndButton";
import { ProcessingOverlay } from "@/src/components/ProcessingOverlay";
import { ResultDialog, type DialogState } from "@/src/components/ResultDialog";
import { useErp } from "@/src/erp/ErpProvider";
import { describeErpError } from "@/src/erp/errorMap";
import { canStartExecution, isOperationActive, type BlockingReasonCode } from "@/src/utils/validation";

export default function DayEndDashboardScreen() {
  const erp = useErp();
  const { t } = useLang();
  const { colors } = useTheme();
  const styles = useStyles();
  const router = useRouter();

  const [refreshing, setRefreshing] = useState(false);
  const [dialog, setDialog] = useState<DialogState>({ kind: "none" });
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    void erp.navigateAndLoadDayEnd().then(() => erp.verifyResumeState());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev?.match(/inactive|background/) && nextState === "active") {
        erp.verifyResumeState();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const seenWebsiteSeq = useRef(erp.websiteSeq);
  useEffect(() => {
    if (erp.websiteSeq === seenWebsiteSeq.current) return;
    seenWebsiteSeq.current = erp.websiteSeq;
    erp.navigateAndLoadDayEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erp.websiteSeq]);

  const onPullRefresh = useCallback(async () => {
    if (isOperationActive(erp.dayEndStatus)) return;
    setRefreshing(true);
    await erp.verifyResumeState();
    setRefreshing(false);
  }, [erp]);

  const translateBlockingReason = (code: string): string => {
    if (code.startsWith("erp_note:")) {
      return code.slice("erp_note:".length);
    }
    const dictMap = t.reasons as Record<string, string>;
    return dictMap[code as BlockingReasonCode] || code;
  };

  const readiness = (() => {
    const data = erp.dayEndData;
    if (!data) {
      return {
        kind: "waiting" as const,
        text: t.dayend.waitingForData,
      };
    }
    if (erp.dayEndStatus === "uncertain") return { kind: "waiting" as const, text: "Day End verification pending. Recheck status; do not submit again." };
    if (data.canExecuteDayEnd) {
      return {
        kind: "ready" as const,
        text: t.dayend.readyForDayEnd,
      };
    }
    const first = data.blockingReasons[0];
    if (first === "pending_vouchers_found") {
      return {
        kind: "blocked" as const,
        text: t.dayend.blockedPending,
      };
    }
    if (
      first === "financial_data_missing" ||
      first === "working_date_missing" ||
      first === "pending_vouchers_unknown"
    ) {
      return {
        kind: "waiting" as const,
        text: translateBlockingReason(first),
      };
    }
    return {
      kind: "blocked" as const,
      text: first ? translateBlockingReason(first) : t.dayend.blockedGeneric,
    };
  })();

  const onPressDayEnd = () => {
    if (!erp.dayEndData || !canStartExecution(erp.dayEndStatus, erp.dayEndData)) return;
    erp.setConfirmingState(true);
    setDialog({ kind: "confirm", workingDate: erp.dayEndData.workingDate });
  };

  const onCancelConfirm = () => {
    setDialog({ kind: "none" });
    erp.setConfirmingState(false);
  };

  const onConfirmExecute = async () => {
    if (dialog.kind !== "confirm") return;
    const originalDate = dialog.workingDate;
    setDialog({ kind: "none" });

    const res = await erp.executeDayEnd(originalDate);
    if (res.ok && res.status === "success" && res.newWorkingDate) {
      setDialog({
        kind: "success",
        previousWorkingDate: res.previousWorkingDate,
        newWorkingDate: res.newWorkingDate,
      });
    } else if (res.status === "session_expired") {
      router.replace("/login");
    } else if (res.status === "uncertain") {
      setDialog({
        kind: "uncertain",
        message:
          res.errorCode === "date_unchanged"
            ? t.dayend.uncertainUnchanged
            : describeErpError(res.errorCode || res.message, t),
      });
    } else {
      setDialog({
        kind: "failed",
        message:
          res.errorCode === "date_backwards"
            ? t.dayend.dateBackwards
            : describeErpError(res.errorCode || res.message, t),
      });
    }
  };

  const processingVisible =
    erp.dayEndStatus === "navigating" ||
    erp.dayEndStatus === "loading_data" ||
    erp.dayEndStatus === "executing" ||
    erp.dayEndStatus === "verifying";

  const processingMessage =
    erp.dayEndStatus === "navigating"
      ? t.dayend.navigating
      : erp.dayEndStatus === "loading_data"
        ? t.dayend.loadingData
        : erp.dayEndStatus === "verifying"
          ? t.dayend.verifyingDate
          : erp.activity[0]?.detail || t.dayend.processing;

  const canPressExecute = canStartExecution(erp.dayEndStatus, erp.dayEndData);

  return (
    <View style={styles.screen}>
      <ConnectionStatusHeader
        status={erp.connectionStatus}
        onPressSettings={() => router.push("/settings")}
      />

      <ActivityStrip />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onPullRefresh}
            tintColor={colors.brandSecondary}
          />
        }
      >
        {erp.testMode ? (
          <Banner kind="warning" text={t.dayend.testModeBanner} testID="dayend-test-banner" />
        ) : null}

        {erp.sessionExpired ? (
          <Banner
            kind="error"
            text={t.errors.sessionExpired}
            actionLabel={t.common.loginAgain}
            onAction={() => {
              erp.goLogin();
              router.replace("/login");
            }}
            testID="dayend-session-banner"
          />
        ) : null}

        {erp.lastError ? (
          <Banner
            kind="error"
            text={describeErpError(erp.lastError, t)}
            actionLabel={t.dayend.recheckStatus}
            onAction={() => erp.navigateAndLoadDayEnd()}
            secondaryLabel={t.common.showWebsite}
            onSecondary={() => erp.setShowOriginal(true)}
            testID="dayend-error-banner"
          />
        ) : null}

        <WorkingDateCard workingDate={erp.dayEndData?.workingDate} />

        <BalanceSummaryGrid data={erp.dayEndData} />

        <PendingVoucherCard data={erp.dayEndData} />

        <View
          testID="readiness-banner"
          style={[
            styles.readinessRow,
            readiness.kind === "ready"
              ? styles.readinessReady
              : readiness.kind === "blocked"
                ? styles.readinessBlocked
                : styles.readinessWaiting,
          ]}
        >
          <Ionicons
            name={
              readiness.kind === "ready"
                ? "checkmark-circle"
                : readiness.kind === "blocked"
                  ? "alert-circle"
                  : "time-outline"
            }
            size={20}
            color={
              readiness.kind === "ready"
                ? colors.success
                : readiness.kind === "blocked"
                  ? colors.error
                  : colors.warning
            }
          />
          <Text style={styles.readinessText}>{readiness.text}</Text>
        </View>

        <DayEndButton
          disabled={!canPressExecute}
          loading={erp.dayEndStatus === "executing" || erp.dayEndStatus === "verifying"}
          onPress={onPressDayEnd}
        />

        <View style={styles.secondaryActions}>
          <PrimaryButton
            label={t.dayend.recheckStatus}
            onPress={() => erp.verifyResumeState()}
            variant="outline"
            disabled={isOperationActive(erp.dayEndStatus)}
            testID="dayend-refresh-btn"
          />
          <PrimaryButton
            label={t.common.showWebsite}
            onPress={() => erp.setShowOriginal(true)}
            variant="outline"
            testID="dayend-website-btn"
          />
        </View>
      </ScrollView>

      <ProcessingOverlay visible={processingVisible} message={processingMessage} />

      <ResultDialog
        state={dialog}
        onCancelConfirm={onCancelConfirm}
        onConfirmExecute={onConfirmExecute}
        onDismissResult={() => setDialog({ kind: "none" })}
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
    gap: 14,
    paddingBottom: 36,
  },
  readinessRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  readinessReady: {
    backgroundColor: c.successBg,
    borderColor: c.success,
  },
  readinessBlocked: {
    backgroundColor: c.errorBg,
    borderColor: c.error,
  },
  readinessWaiting: {
    backgroundColor: c.warningBg,
    borderColor: c.warning,
  },
  readinessText: {
    flex: 1,
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "700",
  },
  secondaryActions: {
    gap: 10,
    marginTop: 4,
  },
}));
