import { useEffect } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import {
  startUrgentVibration,
  stopUrgentVibration,
  type UrgentAlertPayload,
} from "@/src/utils/scheduler";

interface SchedulerAlertModalProps {
  alert: UrgentAlertPayload | null;
  onDismiss: () => void;
  onOpenDayEnd?: () => void;
}

export function SchedulerAlertModal({
  alert,
  onDismiss,
  onOpenDayEnd,
}: SchedulerAlertModalProps) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = useStyles();

  useEffect(() => {
    if (alert && alert.vibrate) {
      startUrgentVibration();
    } else {
      stopUrgentVibration();
    }
    return () => {
      stopUrgentVibration();
    };
  }, [alert]);

  if (!alert) return null;

  const isWarning =
    alert.kind === "pending" ||
    alert.kind === "uncertain" ||
    alert.kind === "captcha" ||
    alert.kind === "login";
  const isError = alert.kind === "failed";
  const isAuthAttention = alert.kind === "captcha" || alert.kind === "login" || alert.targetRoute === "/login";
  const accentColor = isError
    ? colors.error
    : isWarning
      ? colors.warning
      : colors.success;
  const iconName = isError
    ? "alert-circle"
    : isAuthAttention
      ? "key"
      : isWarning
        ? "notifications"
        : "checkmark-circle";

  const handleClose = () => {
    stopUrgentVibration();
    onDismiss();
  };

  const handleOpen = () => {
    stopUrgentVibration();
    onDismiss();
    onOpenDayEnd?.();
  };

  return (
    <Modal
      visible={!!alert}
      animationType="fade"
      transparent
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { borderColor: accentColor }]}>
          <View style={[styles.iconWrap, { borderColor: accentColor }]}>
            <Ionicons name={iconName} size={36} color={accentColor} />
          </View>

          <Text style={styles.title}>{alert.title}</Text>
          <Text style={styles.body}>{alert.body}</Text>

          <View style={styles.actions}>
            {onOpenDayEnd ? (
              <Pressable
                testID="scheduler-alert-open-btn"
                onPress={handleOpen}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: colors.brandPrimary, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text style={styles.primaryText}>
                  {isAuthAttention ? t.scheduler.loginNowBtn : t.scheduler.openDayEndBtn}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              testID="scheduler-alert-dismiss-btn"
              onPress={handleClose}
              style={({ pressed }) => [
                styles.secondaryBtn,
                { opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Text style={styles.secondaryText}>{t.scheduler.silenceDismissBtn}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(9, 13, 22, 0.88)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: c.surfaceSecondary,
    borderRadius: 20,
    borderWidth: 2,
    padding: 24,
    alignItems: "center",
    gap: 14,
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 2,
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
    color: c.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  actions: {
    width: "100%",
    gap: 10,
    marginTop: 6,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.borderStrong,
    backgroundColor: c.surfaceTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
}));
