import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import type { ConnectionStatus as ConnState } from "@/src/erp/types";

export function ConnectionStatusHeader({
  status,
  onPressSettings,
}: {
  status: ConnState;
  onPressSettings: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { t, lang, setLang } = useLang();
  const styles = useStyles();

  const statusMeta = {
    connecting: { label: t.connection.connecting, color: colors.warning },
    loading_day_end: { label: t.connection.loadingDayEnd, color: colors.brandSecondary },
    connected: { label: t.connection.connected, color: colors.success },
    session_expired: { label: t.connection.sessionExpired, color: colors.error },
    failed: { label: t.connection.failed, color: colors.error },
  }[status];

  return (
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <View style={styles.topRow}>
        <View style={styles.brandRow}>
          <View style={styles.bankBadge}>
            <Ionicons name="business" size={22} color={colors.brandSecondary} />
          </View>
          <View style={styles.titleBlock}>
            <Text style={styles.title} testID="dashboard-title">
              {t.dayend.title}
            </Text>
            <View style={styles.statusRow} testID="connection-status-row">
              <View style={[styles.dot, { backgroundColor: statusMeta.color }]} />
              <Text style={[styles.statusText, { color: statusMeta.color }]} testID="connection-status-text">
                {statusMeta.label}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            testID="dashboard-lang-btn"
            onPress={() => setLang(lang === "en" ? "hi" : "en")}
            style={styles.langBtn}
            hitSlop={6}
          >
            <Text style={styles.langText}>{lang === "en" ? "हिंदी" : "EN"}</Text>
          </Pressable>
          <Pressable
            testID="dashboard-settings-btn"
            onPress={onPressSettings}
            style={styles.settingsBtn}
            hitSlop={8}
          >
            <Ionicons name="settings-outline" size={22} color={colors.onSurface} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  header: {
    backgroundColor: c.surfaceSecondary,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  bankBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: {
    flex: 1,
  },
  title: {
    color: c.onSurface,
    fontSize: 19,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 3,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  langBtn: {
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  langText: {
    color: c.brandSecondary,
    fontWeight: "700",
    fontSize: 12,
  },
  settingsBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
}));
