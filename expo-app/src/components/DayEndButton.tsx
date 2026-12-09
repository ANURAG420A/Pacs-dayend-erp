import { ActivityIndicator, Pressable, Text } from "react-native";
import { makeStyles } from "@/src/theme";
import { useLang } from "@/src/i18n";

export function DayEndButton({
  disabled,
  loading,
  onPress,
}: {
  disabled: boolean;
  loading: boolean;
  onPress: () => void;
}) {
  const { t } = useLang();
  const styles = useStyles();

  return (
    <Pressable
      testID="dayend-execute-btn"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        disabled && styles.buttonDisabled,
        pressed && !disabled && !loading && styles.buttonPressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <Text style={[styles.label, disabled && styles.labelDisabled]}>
          {t.dayend.dayEndButton}
        </Text>
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  button: {
    width: "100%",
    height: 56,
    borderRadius: 16,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    backgroundColor: "#1E293B",
    borderWidth: 1,
    borderColor: c.border,
  },
  buttonPressed: {
    opacity: 0.88,
  },
  label: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 1,
  },
  labelDisabled: {
    color: c.muted,
  },
}));
