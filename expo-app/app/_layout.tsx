import { useEffect, useRef, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { AppState, LogBox, Platform, StyleSheet } from "react-native";
import * as ScreenCapture from "expo-screen-capture";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { ErrorBoundary } from "@/src/components/error-boundary";
import { SchedulerAlertModal } from "@/src/components/SchedulerAlertModal";
import { queryClient } from "@/src/query-client";
import { ErpProvider } from "@/src/erp/ErpProvider";
import { LanguageProvider } from "@/src/i18n";
import { ToastProvider } from "@/src/components/toast";
import { credentials } from "@/src/utils/credentials";
import { scheduler, type UrgentAlertPayload } from "@/src/utils/scheduler";

LogBox.ignoreAllLogs(true);

function SecurityGate() {
  useEffect(() => {
    if (Platform.OS === "web") return;
    ScreenCapture.preventScreenCaptureAsync().catch(() => {});
  }, []);
  return null;
}

function SchedulerAlertHost() {
  const router = useRouter();
  const [urgentAlert, setUrgentAlert] = useState<UrgentAlertPayload | null>(null);
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    const checkPending = async () => {
      const route = await scheduler.consumeInitialNotificationRoute();
      if (route === "/login" || route === "/dayend" || route === "/settings") {
        router.replace(route);
      }
      const pending = await scheduler.consumePendingAlert();
      if (pending) {
        setUrgentAlert(pending);
      }
    };

    const syncBoot = async () => {
      const cfg = await scheduler.getConfig();
      await scheduler.saveConfig(cfg);
      const creds = await credentials.get();
      if (creds?.remember && creds.password) {
        await scheduler.syncNativeCredentials(creds.username, creds.password, true);
      }
      await checkPending();
    };

    void syncBoot();

    const sub = AppState.addEventListener("change", (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev?.match(/inactive|background/) && nextState === "active") {
        void checkPending();
      }
    });
    return () => sub.remove();
  }, [router]);

  return (
    <SchedulerAlertModal
      alert={urgentAlert}
      onDismiss={() => setUrgentAlert(null)}
      onOpenDayEnd={() => {
        const target = urgentAlert?.targetRoute;
        if (target === "/login" || target === "/settings") {
          router.replace(target);
        } else {
          router.replace("/dayend");
        }
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <LanguageProvider>
              <ToastProvider>
                <ErpProvider>
                  <StatusBar style="light" />
                  <SecurityGate />
                  <Stack screenOptions={{ headerShown: false }} />
                  <SchedulerAlertHost />
                </ErpProvider>
              </ToastProvider>
            </LanguageProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#101827",
  },
});
