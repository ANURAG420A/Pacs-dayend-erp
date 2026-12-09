import { Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import type { DayEndData } from "@/src/erp/types";

function VoucherRow({
  label,
  count,
  bold,
  testID,
}: {
  label: string;
  count: number | null | undefined;
  bold?: boolean;
  testID: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  const known = count !== null && count !== undefined && Number.isFinite(count);
  const zero = known && count === 0;
  const hasPending = known && count > 0;

  return (
    <View style={styles.row} testID={testID}>
      <Text style={[styles.rowLabel, bold && styles.rowBold]}>{label}</Text>
      <View style={styles.rightCluster}>
        <Text
          style={[
            styles.rowCount,
            bold && styles.rowBold,
            hasPending && { color: colors.error },
            zero && { color: colors.success },
          ]}
        >
          {known ? String(count) : "—"}
        </Text>
        {zero ? (
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
        ) : hasPending ? (
          <Ionicons name="warning" size={18} color={colors.error} />
        ) : (
          <Ionicons name="time-outline" size={18} color={colors.warning} />
        )}
      </View>
    </View>
  );
}

export function PendingVoucherCard({ data }: { data: DayEndData | null }) {
  const { t } = useLang();
  const styles = useStyles();

  const additionalEntries = Object.entries(data?.pendingVouchers.additional ?? {});

  return (
    <View style={styles.card} testID="pending-vouchers-card">
      <Text style={styles.heading}>{t.dayend.pendingVouchers}</Text>

      <VoucherRow
        label={t.dayend.generalVouchers}
        count={data?.pendingVouchers.general}
        testID="voucher-row-general"
      />
      <VoucherRow
        label={t.dayend.sales}
        count={data?.pendingVouchers.sales}
        testID="voucher-row-sales"
      />
      <VoucherRow
        label={t.dayend.purchase}
        count={data?.pendingVouchers.purchase}
        testID="voucher-row-purchase"
      />
      <VoucherRow
        label={t.dayend.salesReturn}
        count={data?.pendingVouchers.salesReturn}
        testID="voucher-row-sales-return"
      />
      <VoucherRow
        label={t.dayend.purchaseReturn}
        count={data?.pendingVouchers.purchaseReturn}
        testID="voucher-row-purchase-return"
      />

      {additionalEntries.map(([key, val]) => (
        <VoucherRow
          key={key}
          label={key}
          count={val}
          testID={`voucher-row-extra-${key}`}
        />
      ))}

      <View style={styles.divider} />

      <VoucherRow
        label={t.dayend.totalPending}
        count={data?.totalPending}
        bold
        testID="voucher-row-total"
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.surfaceSecondary,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    padding: 16,
    gap: 10,
  },
  heading: {
    color: c.onSurface,
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 28,
  },
  rowLabel: {
    color: c.muted,
    fontSize: 14,
    fontWeight: "500",
    flex: 1,
  },
  rightCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowCount: {
    color: c.onSurface,
    fontSize: 15,
    fontWeight: "700",
    minWidth: 28,
    textAlign: "right",
  },
  rowBold: {
    color: c.onSurface,
    fontSize: 16,
    fontWeight: "800",
  },
  divider: {
    height: 1,
    backgroundColor: c.divider,
    marginVertical: 4,
  },
}));
