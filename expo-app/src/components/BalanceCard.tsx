import { Text, View } from "react-native";
import { makeStyles } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { formatINR } from "@/src/utils/currency";
import type { DayEndData } from "@/src/erp/types";

function Tile({
  label,
  value,
  highlight,
  testID,
}: {
  label: string;
  value: number | null | undefined;
  highlight?: "primary" | "success" | "muted";
  testID: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.tile} testID={testID}>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text
        style={[
          styles.tileValue,
          highlight === "primary" && styles.tileValuePrimary,
          highlight === "success" && styles.tileValueSuccess,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {formatINR(value)}
      </Text>
    </View>
  );
}

export function BalanceSummaryGrid({ data }: { data: DayEndData | null }) {
  const { t } = useLang();
  const styles = useStyles();

  return (
    <View style={styles.grid} testID="balance-summary-grid">
      <View style={styles.row}>
        <Tile
          label={t.dayend.openingBalance}
          value={data?.openingBalance}
          testID="tile-opening-balance"
        />
        <Tile
          label={t.dayend.receipts}
          value={data?.receipts}
          highlight="success"
          testID="tile-receipts"
        />
      </View>
      <View style={styles.row}>
        <Tile
          label={t.dayend.payments}
          value={data?.payments}
          testID="tile-payments"
        />
        <Tile
          label={t.dayend.closingBalance}
          value={data?.closingBalance}
          highlight="primary"
          testID="tile-closing-balance"
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  grid: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    gap: 12,
  },
  tile: {
    flex: 1,
    backgroundColor: c.surfaceSecondary,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 16,
    gap: 8,
  },
  tileLabel: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  tileValue: {
    color: c.onSurface,
    fontSize: 20,
    fontWeight: "800",
  },
  tileValuePrimary: {
    color: c.brandSecondary,
  },
  tileValueSuccess: {
    color: c.success,
  },
}));
