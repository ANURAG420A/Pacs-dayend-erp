import { useEffect, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { formatTime12h } from "@/src/utils/scheduler";

interface TimePickerModalProps {
  visible: boolean;
  title: string;
  hour24: number;
  minute: number;
  presets?: Array<{ hour: number; minute: number }>;
  onCancel: () => void;
  onConfirm: (hour24: number, minute: number) => void;
}

export function TimePickerModal({
  visible,
  title,
  hour24,
  minute,
  presets = [
    { hour: 19, minute: 30 },
    { hour: 20, minute: 0 },
    { hour: 21, minute: 0 },
    { hour: 22, minute: 0 },
    { hour: 23, minute: 0 },
  ],
  onCancel,
  onConfirm,
}: TimePickerModalProps) {
  const { colors } = useTheme();
  const { t } = useLang();
  const styles = useStyles();

  const [h24, setH24] = useState(hour24);
  const [min, setMin] = useState(minute);

  useEffect(() => {
    if (visible) {
      setH24(hour24);
      setMin(minute);
    }
  }, [visible, hour24, minute]);

  if (!visible) return null;

  const isPm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;

  const stepHour = (delta: number) => {
    setH24((prev) => (prev + delta + 24) % 24);
  };

  const stepMinute = (delta: number) => {
    setMin((prev) => (prev + delta + 60) % 60);
  };

  const toggleAmPm = (targetPm: boolean) => {
    setH24((prev) => {
      const base = prev % 12;
      return targetPm ? base + 12 : base;
    });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.preview}>{formatTime12h(h24, min)}</Text>

          <View style={styles.stepperRow}>
            <View style={styles.stepperCol}>
              <Pressable onPress={() => stepHour(1)} style={styles.stepBtn}>
                <Ionicons name="chevron-up" size={22} color={colors.onSurface} />
              </Pressable>
              <Text style={styles.digit}>{String(h12).padStart(2, "0")}</Text>
              <Pressable onPress={() => stepHour(-1)} style={styles.stepBtn}>
                <Ionicons name="chevron-down" size={22} color={colors.onSurface} />
              </Pressable>
            </View>

            <Text style={styles.colon}>:</Text>

            <View style={styles.stepperCol}>
              <Pressable onPress={() => stepMinute(5)} style={styles.stepBtn}>
                <Ionicons name="chevron-up" size={22} color={colors.onSurface} />
              </Pressable>
              <Text style={styles.digit}>{String(min).padStart(2, "0")}</Text>
              <Pressable onPress={() => stepMinute(-5)} style={styles.stepBtn}>
                <Ionicons name="chevron-down" size={22} color={colors.onSurface} />
              </Pressable>
            </View>

            <View style={styles.ampmCol}>
              <Pressable
                onPress={() => toggleAmPm(false)}
                style={[styles.ampmBtn, !isPm && styles.ampmActive]}
              >
                <Text style={[styles.ampmText, !isPm && styles.ampmTextActive]}>AM</Text>
              </Pressable>
              <Pressable
                onPress={() => toggleAmPm(true)}
                style={[styles.ampmBtn, isPm && styles.ampmActive]}
              >
                <Text style={[styles.ampmText, isPm && styles.ampmTextActive]}>PM</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.presetRow}>
            {presets.map((p) => {
              const selected = p.hour === h24 && p.minute === min;
              return (
                <Pressable
                  key={`${p.hour}:${p.minute}`}
                  onPress={() => {
                    setH24(p.hour);
                    setMin(p.minute);
                  }}
                  style={[styles.presetChip, selected && styles.presetChipActive]}
                >
                  <Text style={[styles.presetText, selected && styles.presetTextActive]}>
                    {formatTime12h(p.hour, p.minute)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.footer}>
            <Pressable onPress={onCancel} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>{t.common.cancel}</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirm(h24, min)}
              style={[styles.confirmBtn, { backgroundColor: colors.brandPrimary }]}
            >
              <Text style={styles.confirmText}>{t.common.ok}</Text>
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
    backgroundColor: "rgba(9, 13, 22, 0.8)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: c.surfaceSecondary,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    padding: 20,
    gap: 16,
  },
  title: {
    color: c.onSurface,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  preview: {
    color: c.brandSecondary,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  stepperCol: {
    alignItems: "center",
    gap: 6,
  },
  stepBtn: {
    width: 48,
    height: 38,
    borderRadius: 10,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  digit: {
    color: c.onSurface,
    fontSize: 28,
    fontWeight: "800",
    minWidth: 46,
    textAlign: "center",
  },
  colon: {
    color: c.muted,
    fontSize: 26,
    fontWeight: "800",
  },
  ampmCol: {
    gap: 8,
    marginLeft: 6,
  },
  ampmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
  },
  ampmActive: {
    backgroundColor: c.brandPrimary,
    borderColor: c.brandPrimary,
  },
  ampmText: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "700",
  },
  ampmTextActive: {
    color: "#FFFFFF",
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  presetChipActive: {
    borderColor: c.brandSecondary,
    backgroundColor: c.surface,
  },
  presetText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  presetTextActive: {
    color: c.brandSecondary,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: {
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
  confirmBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
}));
