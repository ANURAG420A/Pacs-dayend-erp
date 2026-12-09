import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { useErp } from "@/src/erp/ErpProvider";
import { ActivityStrip } from "@/src/components/activity";

export function AppHeader({
  title,
  subtitle,
  onBack,
  right,
  showWebsiteButton = true,
  showActivity = true,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  showWebsiteButton?: boolean;
  showActivity?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  const erp = useErp();
  const { t } = useLang();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <View style={styles.row}>
        {onBack ? (
          <Pressable testID="header-back-btn" onPress={onBack} hitSlop={8} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color={colors.onBrandPrimary} />
          </Pressable>
        ) : (
          <View style={styles.iconBtn} />
        )}
        <View style={styles.titleWrap}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {right ?? <View style={styles.iconBtn} />}
        {showWebsiteButton ? (
          <Pressable
            testID="header-website-btn"
            onPress={() => erp.setShowOriginal(true)}
            hitSlop={6}
            style={styles.iconBtn}
            accessibilityLabel={t.common.showWebsite}
          >
            <Ionicons name="globe-outline" size={22} color={colors.onBrandPrimary} />
          </Pressable>
        ) : null}
      </View>
      {showActivity ? <ActivityStrip /> : null}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  loading,
  disabled,
  testID,
  variant = "primary",
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  testID: string;
  variant?: "primary" | "outline" | "danger";
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const bg =
    variant === "primary"
      ? colors.brandPrimary
      : variant === "danger"
        ? "#DC2626"
        : "transparent";
  const borderColor = variant === "outline" ? colors.borderStrong : "transparent";
  const fg = variant === "outline" ? colors.brandSecondary : "#FFFFFF";
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: bg,
          borderColor,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[styles.btnLabel, { color: fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  secure,
  testID,
  maxLength,
  editable = true,
  large,
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  secure?: boolean;
  testID: string;
  maxLength?: number;
  editable?: boolean;
  large?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [hidden, setHidden] = useState(!!secure);

  return (
    <View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.inputWrap}>
        <TextInput
          testID={testID}
          style={[styles.input, large && styles.inputLarge, secure && styles.inputWithToggle]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          keyboardType={keyboardType}
          secureTextEntry={secure ? hidden : false}
          maxLength={maxLength}
          editable={editable}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {secure ? (
          <Pressable
            testID={`${testID}-toggle`}
            onPress={() => setHidden((v) => !v)}
            hitSlop={8}
            style={styles.eyeBtn}
          >
            <Ionicons
              name={hidden ? "eye-outline" : "eye-off-outline"}
              size={20}
              color={colors.muted}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Card({ children, testID }: { children: ReactNode; testID?: string }) {
  const styles = useStyles();
  return (
    <View testID={testID} style={styles.card}>
      {children}
    </View>
  );
}

export function Banner({
  kind,
  text,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
  testID,
}: {
  kind: "error" | "success" | "info" | "warning";
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const bg =
    kind === "error"
      ? colors.errorBg
      : kind === "success"
        ? colors.successBg
        : kind === "warning"
          ? colors.warningBg
          : colors.brandTertiary;
  const border =
    kind === "error"
      ? colors.error
      : kind === "success"
        ? colors.success
        : kind === "warning"
          ? colors.warning
          : colors.brandSecondary;
  const base = testID ?? "banner-" + kind;
  return (
    <View testID={base} style={[styles.banner, { backgroundColor: bg, borderColor: border }]}>
      <Text style={styles.bannerText}>{text}</Text>
      {(actionLabel && onAction) || (secondaryLabel && onSecondary) ? (
        <View style={styles.bannerActions}>
          {actionLabel && onAction ? (
            <Pressable
              testID={testID ? base + "-retry-btn" : "banner-action-btn"}
              onPress={onAction}
              hitSlop={8}
              style={styles.bannerAction}
            >
              <Text style={styles.bannerActionText}>{actionLabel}</Text>
            </Pressable>
          ) : null}
          {secondaryLabel && onSecondary ? (
            <Pressable
              testID={base + "-website-btn"}
              onPress={onSecondary}
              hitSlop={8}
              style={styles.bannerAction}
            >
              <Text style={styles.bannerActionText}>{secondaryLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  header: {
    backgroundColor: c.surfaceSecondary,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    paddingHorizontal: 8,
    paddingBottom: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  titleWrap: {
    flex: 1,
    paddingHorizontal: 4,
  },
  title: {
    color: c.onSurface,
    fontSize: 19,
    fontWeight: "700",
  },
  subtitle: {
    color: c.muted,
    fontSize: 12,
    marginTop: 2,
  },
  btn: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  btnLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  label: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
  },
  inputWrap: {
    position: "relative",
    justifyContent: "center",
  },
  input: {
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: c.onSurface,
  },
  inputWithToggle: {
    paddingRight: 44,
  },
  eyeBtn: {
    position: "absolute",
    right: 12,
    height: 40,
    width: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  inputLarge: {
    fontSize: 22,
    letterSpacing: 4,
    textAlign: "center",
    fontWeight: "700",
  },
  card: {
    backgroundColor: c.surfaceSecondary,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: c.border,
  },
  banner: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  bannerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  bannerText: {
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
  bannerAction: {
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  bannerActionText: {
    color: c.onSurface,
    fontWeight: "700",
    fontSize: 13,
  },
}));
