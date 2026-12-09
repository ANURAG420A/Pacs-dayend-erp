import { ActivityIndicator, Modal, Text, View } from "react-native";
import { makeStyles, useTheme } from "@/src/theme";

export function ProcessingOverlay({
  visible,
  message,
}: {
  visible: boolean;
  message: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop} testID="processing-overlay">
        <View style={styles.box}>
          <ActivityIndicator size="large" color={colors.brandSecondary} />
          <Text style={styles.message}>{message}</Text>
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
    padding: 24,
  },
  box: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: c.surfaceSecondary,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    padding: 24,
    alignItems: "center",
    gap: 16,
  },
  message: {
    color: c.onSurface,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
}));
