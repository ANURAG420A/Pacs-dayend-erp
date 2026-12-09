import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Ionicons } from "@react-native-vector-icons/ionicons";
import { makeStyles, useTheme } from "@/src/theme";
import { useLang } from "@/src/i18n";
import { useToast } from "@/src/components/toast";
import { AppHeader, Banner, Card, PrimaryButton, TextField } from "@/src/components/ui";
import { useErp } from "@/src/erp/ErpProvider";
import { describeErpError } from "@/src/erp/errorMap";
import { credentials } from "@/src/utils/credentials";
import { scheduler } from "@/src/utils/scheduler";

export default function LoginScreen() {
  const erp = useErp();
  const { t, lang, setLang } = useLang();
  const { colors } = useTheme();
  const styles = useStyles();
  const router = useRouter();
  const toast = useToast();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberUsername, setRememberUsername] = useState(true);
  const [rememberFullCreds, setRememberFullCreds] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [captchaImg, setCaptchaImg] = useState<string | null>(null);
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const [logging, setLogging] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const preparedRef = useRef("");
  const autoTriedRef = useRef(false);

  const resumePendingOperationIfAny = useCallback(async () => {
    const pendingOp = await scheduler.getPendingBackgroundOperation();
    if (!pendingOp) return;
    await scheduler.clearPendingBackgroundOperation();
    if (Date.now() - pendingOp.timestamp > 30 * 60 * 1000) return;
    await scheduler.flushCookies();
    toast.show(t.login.resumingPending, "info");
    const perms = await scheduler.getPermissionStatus();
    if (perms.nativeModuleAvailable) {
      void scheduler.triggerNativeBackgroundRun(pendingOp.mode);
    }
  }, [t.login.resumingPending, toast]);

  useFocusEffect(
    useCallback(() => {
      erp.resetSessionExpired();
      credentials.get().then((a) => {
        setUsername(a?.username ?? "");
        setPassword(a?.password ?? "");
        setRememberFullCreds(a?.remember ?? false);
        setRememberUsername(true);
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const isLoginPage =
    erp.pageReady &&
    !erp.pageUrl.includes("/WorkFlow") &&
    !erp.pageUrl.includes("/FAS/");

  useEffect(() => {
    if (!isLoginPage) return;
    const key = erp.pageUrl + "|" + (erp.testMode ? "t" : "r") + "|" + erp.loadSeq;
    if (preparedRef.current === key) return;
    preparedRef.current = key;
    (async () => {
      setCaptchaLoading(true);
      setCaptchaFailed(false);
      const [saved, schedCfg] = await Promise.all([credentials.get(), scheduler.getConfig()]);
      const r = await erp.prepareLogin(
        saved?.username ?? username,
        saved?.password ?? password,
      );
      if (!r.ok) {
        setCaptchaLoading(false);
        return;
      }
      if (!r.hasLoginForm) {
        setCaptchaLoading(false);
        toast.show(t.login.alreadyIn, "success");
        await resumePendingOperationIfAny();
        router.replace("/dayend");
        return;
      }

      if (r.hiddenCaptcha && schedCfg.autoFillHiddenCaptcha) {
        setCaptcha(r.hiddenCaptcha);
      }

      let img = r.captcha;
      for (let i = 0; !img && i < 2; i++) img = await erp.getCaptcha();
      setCaptchaLoading(false);
      if (img) {
        setCaptchaImg(img);
        setCaptchaFailed(false);
      } else {
        setCaptchaImg(null);
        setCaptchaFailed(true);
      }

      if (
        schedCfg.autoLoginOnStart &&
        !autoTriedRef.current &&
        saved?.remember &&
        saved.username.trim() &&
        saved.password &&
        img &&
        r.hiddenCaptcha
      ) {
        autoTriedRef.current = true;
        setLogging(true);
        setLoginError(null);
        const autoRes = await erp.login(saved.username.trim(), saved.password, r.hiddenCaptcha);
        setLogging(false);
        if (autoRes.ok) {
          toast.show(t.login.success, "success");
          await resumePendingOperationIfAny();
          router.replace("/dayend");
        } else {
          setLoginError(describeErpError(autoRes.error, t));
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoginPage, erp.loadSeq]);

  const seenWebsiteSeq = useRef(erp.websiteSeq);
  useEffect(() => {
    if (erp.websiteSeq === seenWebsiteSeq.current) return;
    seenWebsiteSeq.current = erp.websiteSeq;
    (async () => {
      const p = await erp.prepareLogin("", "");
      if (p.ok && !p.hasLoginForm) {
        router.replace("/dayend");
      } else {
        const c = await erp.getCaptcha();
        if (c) setCaptchaImg(c);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erp.websiteSeq]);

  const syncRefreshedHiddenCaptcha = async () => {
    const schedCfg = await scheduler.getConfig();
    if (!schedCfg.autoFillHiddenCaptcha) return;
    const hc = await erp.getHiddenCaptcha();
    if (hc) setCaptcha(hc);
  };

  const onRefreshCaptcha = async () => {
    setCaptcha("");
    setCaptchaImg(null);
    setCaptchaLoading(true);
    setCaptchaFailed(false);
    const c = (await erp.refreshCaptcha()) ?? (await erp.getCaptcha());
    setCaptchaLoading(false);
    if (c) {
      setCaptchaImg(c);
      await syncRefreshedHiddenCaptcha();
    } else {
      setCaptchaFailed(true);
    }
  };

  const onLogin = async () => {
    if (!username.trim() || !password || !captcha.trim()) {
      toast.show(t.errors.invalidCredentials, "error");
      return;
    }
    if (captchaLoading) {
      toast.show(t.errors.captchaLoading, "info");
      return;
    }
    setLogging(true);
    setLoginError(null);
    const r = await erp.login(username.trim(), password, captcha.trim());
    setLogging(false);

    if (r.ok) {
      if (rememberUsername) {
        await credentials.save({
          username: username.trim(),
          password: rememberFullCreds ? password : "",
          remember: rememberFullCreds,
        });
      } else {
        await credentials.remove();
      }
      toast.show(t.login.success, "success");
      await resumePendingOperationIfAny();
      router.replace("/dayend");
    } else {
      setLoginError(describeErpError(r.error, t));
      setCaptcha("");
      setCaptchaLoading(true);
      const c = (await erp.refreshCaptcha()) ?? (await erp.getCaptcha());
      setCaptchaLoading(false);
      if (c) {
        setCaptchaImg(c);
        setCaptchaFailed(false);
        await syncRefreshedHiddenCaptcha();
      } else {
        setCaptchaImg(null);
        setCaptchaFailed(true);
      }
    }
  };

  return (
    <View style={styles.screen}>
      <AppHeader
        title={t.common.appName}
        subtitle={t.login.subtitle}
        showWebsiteButton={false}
        showActivity={false}
        right={
          <View style={styles.headerActions}>
            <Pressable
              testID="language-toggle-btn"
              onPress={() => setLang(lang === "en" ? "hi" : "en")}
              style={styles.langBtn}
              hitSlop={6}
            >
              <Text style={styles.langText}>{lang === "en" ? "हिंदी" : "EN"}</Text>
            </Pressable>
            <Pressable
              testID="login-settings-btn"
              onPress={() => router.push("/settings")}
              style={styles.iconBtn}
              hitSlop={6}
            >
              <Ionicons name="settings-outline" size={22} color={colors.onSurface} />
            </Pressable>
          </View>
        }
      />
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        bottomOffset={16}
      >
        {erp.testMode ? (
          <Banner kind="warning" text={t.dayend.testModeBanner} testID="test-mode-banner" />
        ) : null}
        {erp.netError ? (
          <Banner
            kind="error"
            text={t.errors.network}
            actionLabel={t.common.retry}
            onAction={erp.reload}
            testID="login-network-banner"
          />
        ) : null}
        {erp.sessionExpired ? (
          <Banner kind="warning" text={t.errors.sessionExpired} testID="login-session-banner" />
        ) : null}
        {loginError ? (
          <Banner
            kind="error"
            text={loginError}
            secondaryLabel={t.common.doOnWebsite}
            onSecondary={() => erp.setShowOriginal(true)}
            testID="login-error-banner"
          />
        ) : null}

        <Card testID="login-card">
          <View style={styles.lockRow}>
            <View style={styles.lockCircle}>
              <Ionicons name="business-outline" size={24} color={colors.brandSecondary} />
            </View>
            <Text style={styles.loginTitle}>{t.login.title}</Text>
          </View>

          <TextField
            label={t.login.username}
            value={username}
            onChangeText={setUsername}
            placeholder={t.login.username}
            testID="login-username-input"
          />
          <TextField
            label={t.login.password}
            value={password}
            onChangeText={setPassword}
            placeholder={t.login.password}
            secure
            testID="login-password-input"
          />

          <Pressable
            testID="login-remember-username"
            onPress={() =>
              setRememberUsername((v) => {
                if (v) setRememberFullCreds(false);
                return !v;
              })
            }
            style={styles.rememberRow}
            hitSlop={6}
          >
            <View style={[styles.checkbox, rememberUsername && styles.checkboxOn]}>
              {rememberUsername ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
            </View>
            <Text style={styles.rememberText}>{t.login.rememberUsername}</Text>
          </Pressable>

          <Pressable
            testID="login-remember-password"
            onPress={() =>
              setRememberFullCreds((v) => {
                const next = !v;
                if (next) setRememberUsername(true);
                return next;
              })
            }
            style={styles.rememberRow}
            hitSlop={6}
          >
            <View style={[styles.checkbox, rememberFullCreds && styles.checkboxOn]}>
              {rememberFullCreds ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
            </View>
            <Text style={styles.rememberText}>{t.scheduler.rememberPasswordLogin}</Text>
          </Pressable>

          <Text style={styles.label}>{t.login.captcha}</Text>
          <View style={styles.captchaRow}>
            <View style={styles.captchaBox}>
              {captchaImg ? (
                <Image
                  testID="captcha-image"
                  source={{ uri: captchaImg }}
                  style={styles.captchaImg}
                  resizeMode="contain"
                />
              ) : (
                <Text style={styles.captchaLoading} testID="captcha-status-text">
                  {captchaLoading
                    ? t.login.captchaLoading
                    : captchaFailed
                      ? t.login.captchaFailed
                      : t.common.loading}
                </Text>
              )}
            </View>
            <Pressable
              testID="captcha-refresh-btn"
              onPress={onRefreshCaptcha}
              style={styles.refreshBtn}
              hitSlop={6}
            >
              <Ionicons name="refresh" size={18} color={colors.brandSecondary} />
              <Text style={styles.refreshText}>{t.common.refresh}</Text>
            </Pressable>
          </View>
          <TextField
            value={captcha}
            onChangeText={(v) => setCaptcha(v.replace(/\s/g, ""))}
            placeholder={t.login.captchaPlaceholder}
            testID="login-captcha-input"
          />

          <PrimaryButton
            label={logging ? t.login.loggingIn : t.login.loginBtn}
            onPress={onLogin}
            loading={logging}
            disabled={!username.trim() || !password || !captcha.trim() || captchaLoading || !erp.pageReady}
            testID="login-submit-button"
          />
          <PrimaryButton
            label={t.common.showWebsite}
            onPress={() => erp.setShowOriginal(true)}
            variant="outline"
            testID="login-show-website-btn"
          />
        </Card>

        <Text style={styles.footer}>{t.common.footerBrand}</Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.surface,
  },
  headerActions: {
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
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    padding: 16,
    gap: 16,
    paddingBottom: 32,
  },
  lockRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 8,
  },
  lockCircle: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  loginTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: c.onSurface,
    flex: 1,
  },
  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surfaceTertiary,
  },
  checkboxOn: {
    backgroundColor: c.brandPrimary,
    borderColor: c.brandPrimary,
  },
  rememberText: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  label: {
    color: c.muted,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 4,
  },
  captchaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  captchaBox: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    width: 160,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  captchaImg: {
    width: 150,
    height: 48,
  },
  captchaLoading: {
    color: "#475569",
    fontSize: 12,
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: c.surfaceTertiary,
    borderWidth: 1,
    borderColor: c.border,
  },
  refreshText: {
    color: c.brandSecondary,
    fontWeight: "700",
    fontSize: 13,
  },
  footer: {
    color: c.muted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 8,
  },
}));
