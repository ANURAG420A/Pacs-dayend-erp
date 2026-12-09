import { useEffect } from "react";
import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";

export default function Index() {
  const router = useRouter();
  const { colors } = useTheme();

  useEffect(() => {
    const tm = setTimeout(() => router.replace("/login"), 500);
    return () => clearTimeout(tm);
  }, [router]);

  const styles = useStyles();
  return (
    <View style={styles.container}>
      <View style={styles.badge} testID="splash-badge">
        <Ionicons name="business" size={38} color={colors.brandSecondary} />
        <View style={styles.checkBadge}>
          <Ionicons name="checkmark" size={16} color="#FFFFFF" />
        </View>
      </View>
      <Text style={styles.title} testID="splash-title">
        PACS Day End
      </Text>
      <Text style={styles.subtitle}>PACS Automation • MP Unite ERP</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    width: 96,
    height: 96,
    borderRadius: 26,
    backgroundColor: c.surfaceSecondary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  checkBadge: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.surface,
  },
  title: {
    color: c.onSurface,
    fontSize: 28,
    fontWeight: "800",
  },
  subtitle: {
    color: c.muted,
    fontSize: 14,
    marginTop: 8,
  },
}));
