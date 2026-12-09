import { Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { formatDisplayDate } from "@/src/utils/date";

export function WorkingDateCard({ workingDate }: { workingDate: string | null | undefined }) {
  const { t, lang } = useLang();
  const { colors } = useTheme();
  const styles = useStyles();

  const display = formatDisplayDate(workingDate, lang);

  return (
    <View style={styles.card} testID="working-date-card">
      <View style={styles.topRow}>
        <Text style={styles.label}>{t.dayend.currentWorkingDate}</Text>
        <Ionicons name="calendar-outline" size={18} color={colors.brandSecondary} />
      </View>
      <Text style={styles.dateValue} testID="working-date-value">
        {display}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.surfaceSecondary,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    padding: 18,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  label: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  dateValue: {
    color: c.onSurface,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
}));
