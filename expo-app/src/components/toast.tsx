import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles, useTheme } from "@/src/theme";

type ToastKind = "error" | "success" | "info";

type ToastContextValue = {
  showToast: (msg: string, kind?: ToastKind) => void;
  show: (msg: string, kind?: ToastKind) => void;
};

const ToastContext = createContext<ToastContextValue>({ showToast: () => {}, show: () => {} });

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  const [toast, setToast] = useState<{ msg: string; kind: ToastKind; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string, kind: ToastKind = "info") => {
    setToast({ msg, kind, id: Date.now() });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3400);
  }, []);

  const value = useMemo(() => ({ showToast, show: showToast }), [showToast]);

  const bg = toast
    ? toast.kind === "error"
      ? "#B91C1C"
      : toast.kind === "success"
        ? "#065F46"
        : colors.surfaceSecondary
    : colors.surfaceSecondary;

  const border = toast
    ? toast.kind === "error"
      ? colors.error
      : toast.kind === "success"
        ? colors.success
        : colors.border
    : colors.border;

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <View
          key={toast.id}
          testID="toast"
          pointerEvents="none"
          style={[styles.toast, { bottom: insets.bottom + 16, backgroundColor: bg, borderColor: border }]}
        >
          <Text style={styles.text}>{toast.msg}</Text>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

const useStyles = makeStyles((c) => ({
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    zIndex: 100,
    elevation: 100,
  },
  text: {
    color: c.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
}));
