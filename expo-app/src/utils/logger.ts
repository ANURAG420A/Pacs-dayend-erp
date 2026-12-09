export type LogCategory = "ERP" | "LOGIN" | "NAVIGATION" | "DATA" | "DAY_END" | "VERIFY";

export function devLog(
  category: LogCategory,
  message: string,
  meta?: Record<string, string | number | boolean | null>,
) {
  if (typeof __DEV__ !== "undefined" && !__DEV__) return;
  if (meta) {
    console.log(`[${category}] ${message}`, meta);
  } else {
    console.log(`[${category}] ${message}`);
  }
}
