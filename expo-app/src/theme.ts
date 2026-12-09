import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

const dark = {
  // Surfaces
  surface: "#101827",
  onSurface: "#F8FAFC",
  surfaceSecondary: "#1E293B",
  onSurfaceSecondary: "#F8FAFC",
  surfaceTertiary: "#0F172A",
  onSurfaceTertiary: "#94A3B8",
  surfaceInverse: "#F8FAFC",
  onSurfaceInverse: "#101827",
  muted: "#94A3B8",

  // Brand
  brand: "#2563EB",
  onBrand: "#FFFFFF",
  brandPrimary: "#2563EB",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#60A5FA",
  onBrandSecondary: "#0F172A",
  brandTertiary: "#1E3A8A",
  onBrandTertiary: "#DBEAFE",

  // Status
  success: "#86EFAC",
  onSuccess: "#052E16",
  successBg: "#064E3B",
  warning: "#FBBF24",
  onWarning: "#1E293B",
  warningBg: "#451A03",
  error: "#F87171",
  onError: "#FFFFFF",
  errorBg: "#450A0A",
  info: "#60A5FA",
  onInfo: "#0F172A",

  // Lines
  border: "#334155",
  borderStrong: "#475569",
  divider: "#334155",
};

export type ThemeColors = typeof dark;

export const defaultScheme = "dark" satisfies ColorScheme;

export const themes: { dark: ThemeColors; light?: ThemeColors } = { dark };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "dark");
}

setColorScheme?.(defaultScheme);

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const scheme: ColorScheme =
    (system === "light" || system === "dark") && themes[system] ? system : defaultScheme;
  return { scheme, colors: themes[scheme] ?? themes.dark };
}

export function makeStyles<T extends Record<string, import("react-native").ViewStyle | import("react-native").TextStyle | import("react-native").ImageStyle>>(
  factory: (colors: ThemeColors) => T,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
