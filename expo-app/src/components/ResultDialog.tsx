import { Modal, Pressable, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { formatDisplayDate } from "@/src/utils/date";

export type DialogState =
  | { kind: "none" }
  | { kind: "confirm"; workingDate: string }
  | { kind: "success"; previousWorkingDate: string; newWorkingDate: string }
  | { kind: "uncertain"; message: string }
  | { kind: "failed"; message: string };

export function ResultDialog({
  state,
  onCancelConfirm,
  onConfirmExecute,
  onDismissResult,
}: {
  state: DialogState;
  onCancelConfirm: () => void;
  onConfirmExecute: () => void;
  onDismissResult: () => void;
}) {
  const { t, lang } = useLang();
  const { colors } = useTheme();
  const styles = useStyles();

  if (state.kind === "none") return null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop} testID="result-dialog-backdrop">
        <View style={styles.card} testID={`dialog-${state.kind}`}>
          {state.kind === "confirm" ? (
            <>
              <View style={[styles.iconCircle, { backgroundColor: colors.brandTertiary }]}>
                <Ionicons name="shield-checkmark-outline" size={34} color={colors.brandSecondary} />
              </View>
              <Text style={styles.title}>{t.dayend.confirmTitle}</Text>
              <Text style={styles.body}>{t.dayend.confirmMessage}</Text>
              <View style={styles.datePill}>
                <Text style={styles.datePillText}>
                  {formatDisplayDate(state.workingDate, lang)}
                </Text>
              </View>
              <Text style={styles.note}>{t.dayend.confirmNote}</Text>
              <View style={styles.btnRow}>
                <Pressable
                  testID="confirm-cancel-btn"
                  onPress={onCancelConfirm}
                  style={[styles.btn, styles.btnSecondary]}
                >
                  <Text style={styles.btnSecondaryText}>{t.common.cancel}</Text>
                </Pressable>
                <Pressable
                  testID="confirm-proceed-btn"
                  onPress={onConfirmExecute}
                  style={[styles.btn, styles.btnPrimary]}
                >
                  <Text style={styles.btnPrimaryText}>{t.dayend.confirmProceed}</Text>
                </Pressable>
              </View>
            </>
          ) : null}

          {state.kind === "success" ? (
            <>
              <View style={[styles.iconCircle, { backgroundColor: colors.successBg }]}>
                <Ionicons name="checkmark-circle" size={44} color={colors.success} />
              </View>
              <Text style={[styles.title, { color: colors.success }]}>
                {t.dayend.successTitle}
              </Text>
              <Text style={styles.body}>{t.dayend.successBody}</Text>
              <View style={styles.summaryBox}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>{t.dayend.previousWorkingDate}:</Text>
                  <Text style={styles.summaryValue}>
                    {formatDisplayDate(state.previousWorkingDate, lang)}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>{t.dayend.newWorkingDate}:</Text>
                  <Text style={[styles.summaryValue, { color: colors.success }]}>
                    {formatDisplayDate(state.newWorkingDate, lang)}
                  </Text>
                </View>
              </View>
              <Pressable
                testID="success-ok-btn"
                onPress={onDismissResult}
                style={[styles.btn, styles.btnPrimary, styles.btnFull]}
              >
                <Text style={styles.btnPrimaryText}>{t.common.ok}</Text>
              </Pressable>
            </>
          ) : null}

          {state.kind === "uncertain" ? (
            <>
              <View style={[styles.iconCircle, { backgroundColor: colors.warningBg }]}>
                <Ionicons name="alert-circle" size={40} color={colors.warning} />
              </View>
              <Text style={[styles.title, { color: colors.warning }]}>
                {t.dayend.uncertainTitle}
              </Text>
              <Text style={styles.body}>{state.message}</Text>
              <Text style={styles.note}>{t.dayend.uncertainInstructions}</Text>
              <Pressable
                testID="uncertain-ok-btn"
                onPress={onDismissResult}
                style={[styles.btn, styles.btnPrimary, styles.btnFull]}
              >
                <Text style={styles.btnPrimaryText}>{t.common.ok}</Text>
              </Pressable>
            </>
          ) : null}

          {state.kind === "failed" ? (
            <>
              <View style={[styles.iconCircle, { backgroundColor: colors.errorBg }]}>
                <Ionicons name="close-circle" size={40} color={colors.error} />
              </View>
              <Text style={[styles.title, { color: colors.error }]}>
                {t.dayend.failedTitle}
              </Text>
              <Text style={styles.body}>{state.message}</Text>
              <Pressable
                testID="failed-ok-btn"
                onPress={onDismissResult}
                style={[styles.btn, styles.btnPrimary, styles.btnFull]}
              >
                <Text style={styles.btnPrimaryText}>{t.common.ok}</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(16, 24, 39, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: c.surfaceSecondary,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.border,
    padding: 22,
    alignItems: "center",
    gap: 12,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: c.onSurface,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  body: {
    color: c.onSurface,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  note: {
    color: c.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  datePill: {
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  datePillText: {
    color: c.brandSecondary,
    fontSize: 18,
    fontWeight: "800",
  },
  summaryBox: {
    width: "100%",
    backgroundColor: c.surfaceTertiary,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    gap: 8,
  },
  summaryRow: {
    gap: 2,
  },
  summaryLabel: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  summaryValue: {
    color: c.onSurface,
    fontSize: 16,
    fontWeight: "700",
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
    marginTop: 6,
  },
  btn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  btnFull: {
    flex: 0,
    width: "100%",
    marginTop: 6,
  },
  btnPrimary: {
    backgroundColor: c.brandPrimary,
  },
  btnPrimaryText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  btnSecondary: {
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  btnSecondaryText: {
    color: c.onSurface,
    fontSize: 15,
    fontWeight: "600",
  },
}));
