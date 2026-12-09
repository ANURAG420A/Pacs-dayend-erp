import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { useErp } from "@/src/erp/ErpProvider";
import type { ActivityEntry } from "@/src/erp/replies";

export function ActivityStrip() {
  const erp = useErp();
  const { t } = useLang();
  const { colors } = useTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);

  const line = (e: ActivityEntry) => t.log[e.key] + (e.detail ? ": " + e.detail : "");
  const time = (at: number) => new Date(at).toTimeString().slice(0, 8);
  const last = erp.activity[0];
  const isErr = last?.kind === "error";

  return (
    <View>
      <Pressable
        testID="activity-strip"
        onPress={() => setOpen(!open)}
        style={[styles.strip, isErr && styles.stripErr]}
        hitSlop={4}
      >
        <Ionicons
          name={isErr ? "alert-circle" : "pulse"}
          size={16}
          color={isErr ? colors.error : colors.brandSecondary}
        />
        <Text numberOfLines={1} style={styles.stripText} testID="activity-strip-text">
          {last ? line(last) : t.log.ready}
        </Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} />
      </Pressable>
      {open ? (
        <ScrollView style={styles.list} nestedScrollEnabled testID="activity-list">
          {erp.activity.length === 0 ? <Text style={styles.itemText}>{t.log.ready}</Text> : null}
          {erp.activity.map((e, i) => (
            <View key={e.at + "-" + i} style={styles.item}>
              <Text style={styles.time}>{time(e.at)}</Text>
              <Text style={[styles.itemText, e.kind === "error" && styles.itemErr]}>{line(e)}</Text>
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 32,
    marginTop: 8,
    marginHorizontal: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  stripErr: {
    backgroundColor: c.errorBg,
    borderColor: c.error,
  },
  stripText: {
    flex: 1,
    color: c.onSurface,
    fontSize: 12,
    fontWeight: "600",
  },
  list: {
    maxHeight: 220,
    marginTop: 8,
    marginHorizontal: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  item: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 4,
  },
  time: {
    color: c.muted,
    fontSize: 12,
    width: 64,
  },
  itemText: {
    flex: 1,
    color: c.onSurface,
    fontSize: 13,
  },
  itemErr: {
    color: c.error,
    fontWeight: "700",
  },
}));
