package com.pacsautomation.dayend

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors

class DayEndForegroundService : Service() {
  companion object {
    const val EXTRA_MODE = "mode"
    private const val LOG_TAG = "PacsDayEndService"

    const val CHANNEL_PROGRESS = "pacs_dayend_progress"
    const val CHANNEL_REMINDERS = "pacs_dayend_reminders"
    const val CHANNEL_SUCCESS = "pacs_dayend_success"
    const val CHANNEL_FAILED = "pacs_dayend_failed"
    const val CHANNEL_ATTENTION = "pacs_dayend_attention"

    private const val NOTIF_ID_BG = 7001
    private const val NOTIF_ID_STATUS = 7002
    private const val NOTIF_ID_URGENT = 7003
    private const val NOTIF_ID_ATTENTION = 7004
    private const val HOMEPAGE_URL = "https://mp.uniteerp.in/"
    private const val OVERALL_TIMEOUT_MS = 900_000L
    private const val MAX_LOGIN_ATTEMPTS = 2
    private const val CAPTCHA_READY_WAIT_MS = 12_000L
    private const val CAPTCHA_HIDDEN_WAIT_MS = 6_000L

    fun ensureNotificationChannels(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

      val progressChannel = NotificationChannel(
        CHANNEL_PROGRESS,
        "Auto Day End Progress",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        setShowBadge(false)
      }

      val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
      val notifUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
      val alarmAttrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

      val reminderChannel = NotificationChannel(
        CHANNEL_REMINDERS,
        "Day End Reminders",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 700, 300, 700, 300, 900)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        setSound(alarmUri, alarmAttrs)
      }

      val successChannel = NotificationChannel(
        CHANNEL_SUCCESS,
        "Day End Successful",
        NotificationManager.IMPORTANCE_DEFAULT
      ).apply {
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }

      val failedChannel = NotificationChannel(
        CHANNEL_FAILED,
        "Day End Failed",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 500, 250, 500)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        setSound(alarmUri, alarmAttrs)
      }

      val attentionChannel = NotificationChannel(
        CHANNEL_ATTENTION,
        "Login or CAPTCHA Required",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 450, 250, 450)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        setSound(notifUri, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build())
      }

      nm.createNotificationChannel(progressChannel)
      nm.createNotificationChannel(reminderChannel)
      nm.createNotificationChannel(successChannel)
      nm.createNotificationChannel(failedChannel)
      nm.createNotificationChannel(attentionChannel)
    }

    fun postStaticAttentionNotification(context: Context, title: String, body: String, targetRoute: String) {
      ensureNotificationChannels(context)
      val openIntent = (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        putExtra("target_route", targetRoute)
        putExtra("alert_urgent", true)
      }
      val pi = PendingIntent.getActivity(
        context,
        7205,
        openIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val notif = NotificationCompat.Builder(context, CHANNEL_ATTENTION)
        .setSmallIcon(context.applicationInfo.icon)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setAutoCancel(true)
        .setContentIntent(pi)
        .build()
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.notify(NOTIF_ID_ATTENTION, notif)
    }
  }

  private enum class Phase {
    WAIT_LOGIN_OR_DASH,
    WAIT_LOGIN_USER_SETTLE,
    WAIT_LOGIN_PASS_SETTLE,
    WAIT_DASHBOARD,
    WAIT_FAS_MENU,
    WAIT_DAYEND_READY,
    WAIT_CONFIRM,
    PROCESS_STARTED,
    MONITOR_PROGRESS,
    WAIT_VERIFY_AFTER_DAYEND,
    DONE
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val ioExecutor = Executors.newSingleThreadExecutor()
  private var wakeLock: PowerManager.WakeLock? = null
  private var webView: WebView? = null
  private var overlayView: View? = null
  private var phase = Phase.DONE
  private var mode = "daily_check"
  private var username = ""
  private var password = ""
  private var originalWorkingDate = ""
  private var startedAtMs = 0L
  private var phaseEnteredMs = 0L
  private var captchaWaitStartedMs = 0L
  private var networkWaitStartedMs = 0L
  private var reloadStartedAtMs = 0L
  private var lastMonitorPollMs = 0L
  private var evalInFlight = false
  private var loginAttempts = 0
  private var executeClicked = false
  private var ownsExecution = false
  private var executionKind = "normal"
  private var rawMonitorDate = ""
  private var processStarted = false
  private var serverCompleted = false
  private var completionObservedAt = 0L
  private var timeoutVerificationStarted = false
  private var lastResponseSequence = -1
  private var testStarted = false
  private var verificationAttempts = 0
  private var verifyingAfterExecution = false
  private var finished = false
  private var webLoadError: String? = null
  private val stepLogs = ArrayList<String>()

  private fun logStep(msg: String) {
    val sdf = SimpleDateFormat("HH:mm:ss", Locale.US)
    val ts = sdf.format(Date())
    val line = "[$ts] $msg"
    Log.i(LOG_TAG, line)
    if (stepLogs.size >= 100) {
      stepLogs.removeAt(0)
    }
    stepLogs.add(line)
  }

  private fun updateProgressNotification(statusText: String) {
    try {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.notify(NOTIF_ID_BG, buildBgNotification(mode, statusText))
    } catch (_: Exception) {}
  }

  private fun transitionTo(next: Phase, reason: String) {
    phase = next
    phaseEnteredMs = System.currentTimeMillis()
    val state = when (next) {
      Phase.WAIT_LOGIN_OR_DASH -> "CONNECTING"
      Phase.WAIT_LOGIN_USER_SETTLE, Phase.WAIT_LOGIN_PASS_SETTLE, Phase.WAIT_DASHBOARD -> "LOGGING_IN"
      Phase.WAIT_FAS_MENU -> "NAVIGATING_TO_FAS"
      Phase.WAIT_DAYEND_READY -> "READING_LIVE_DATA"
      Phase.WAIT_CONFIRM -> "WAITING_FOR_CONFIRMATION"
      Phase.PROCESS_STARTED -> "SUBMITTING"
      Phase.MONITOR_PROGRESS -> "MONITORING_PROGRESS"
      Phase.WAIT_VERIFY_AFTER_DAYEND -> "VERIFYING_NEW_DATE"
      Phase.DONE -> "IDLE"
    }
    if (ownsExecution) DayEndAlarmScheduler.recordExecutionPhase(this, "native", state)
    DayEndAlarmScheduler.updateServiceStatus(this, state)
    logStep(reason)

    val stageLabel = when (next) {
      Phase.WAIT_LOGIN_OR_DASH -> "Checking ERP session..."
      Phase.WAIT_LOGIN_USER_SETTLE, Phase.WAIT_LOGIN_PASS_SETTLE, Phase.WAIT_DASHBOARD -> "Logging into ERP..."
      Phase.WAIT_FAS_MENU -> "Opening FAS module..."
      Phase.WAIT_DAYEND_READY -> "Checking pending vouchers..."
      Phase.WAIT_CONFIRM -> "Auto Day End started."
      Phase.PROCESS_STARTED, Phase.MONITOR_PROGRESS -> "Day End processing..."
      Phase.WAIT_VERIFY_AFTER_DAYEND -> "Verifying completion..."
      Phase.DONE -> "Completed."
    }
    updateProgressNotification(stageLabel)
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (phase != Phase.DONE && !finished) return START_NOT_STICKY
    mode = intent?.getStringExtra(EXTRA_MODE) ?: "daily_check"
    if (mode == "auto_dayend" && DayEndAlarmScheduler.getConfig(this)?.optBoolean("autoEnabled") != true) mode = "daily_check"
    ensureNotificationChannels(this)

    val bgNotif = buildBgNotification(mode, "Checking ERP session...")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIF_ID_BG, bgNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(NOTIF_ID_BG, bgNotif)
    }

    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "com.pacsautomation.dayend:DayEndWorker").apply {
      setReferenceCounted(false)
      acquire(32 * 60 * 1000L)
    }

    startedAtMs = System.currentTimeMillis()
    phaseEnteredMs = startedAtMs
    captchaWaitStartedMs = 0L
    networkWaitStartedMs = 0L
    lastMonitorPollMs = 0L
    finished = false
    loginAttempts = 0
    executeClicked = false
    verifyingAfterExecution = false
    originalWorkingDate = ""
    ownsExecution = false
    processStarted = false
    serverCompleted = false
    completionObservedAt = 0L
    timeoutVerificationStarted = false
    testStarted = false
    lastResponseSequence = -1
    verificationAttempts = 0
    webLoadError = null
    stepLogs.clear()
    phase = Phase.WAIT_LOGIN_OR_DASH
    DayEndAlarmScheduler.updateServiceStatus(this, "running")

    val modeLabel = when (mode) {
      "auto_dayend" -> "Auto Day End service started."
      "daily_check" -> "Daily Check service started."
      "test_dayend" -> "Read-only Day End readiness test started."
      "diag_service" -> "Background service diagnostic started."
      "diag_session" -> "ERP session diagnostic started."
      "diag_captcha" -> "CAPTCHA loading diagnostic started."
      "retry_connection" -> "Reconnecting to ERP..."
      else -> "Background service started ($mode)."
    }
    logStep(modeLabel)

    if (mode == "diag_service") {
      val cmOk = isNetworkAvailable()
      logStep("CookieManager initialized; networkAvailable=$cmOk; overlayGranted=${Settings.canDrawOverlays(this)}")
      finishQuiet(
        outcome = "diag_ok",
        workingDate = null,
        title = "Background Service Healthy",
        body = if (cmOk) "Foreground service, alarms, notifications, and network are ready." else "Foreground service is healthy, but device is currently offline."
      )
      return START_NOT_STICKY
    }

    val creds = DayEndCrypto.getCredentials(this)
    if (creds == null) {
      if (mode == "diag_session" || mode == "diag_captcha") {
        username = ""
        password = ""
        startHeadlessWebView()
        return START_NOT_STICKY
      }
      logStep("Missing encrypted credentials.")
      finishAttentionAlert(
        outcome = "login_required",
        workingDate = null,
        kind = "login",
        title = "ERP Login Required",
        body = "ERP login required. Tap to sign in and save credentials.",
        targetRoute = "/login"
      )
      return START_NOT_STICKY
    }

    username = creds.first
    password = creds.second
    logStep("Loaded encrypted credentials; checking subscription.")

    if (!isNetworkAvailable()) {
      logStep("Network offline at service start.")
      if (mode == "auto_dayend" || mode == "daily_check" || mode == "retry_connection") {
        DayEndAlarmScheduler.enqueueWorkManagerRetry(this, mode, requireNetwork = true)
      }
      finishNetworkError("Unable to reach ERP server. Will retry when network returns.")
      return START_NOT_STICKY
    }

    updateProgressNotification("Connecting to ERP...")
    ioExecutor.execute {
      val allowed = checkSubscriptionFailClosed(username)
      mainHandler.post {
        if (!allowed) {
          logStep("Subscription verification failed.")
          DayEndAlarmScheduler.updateSessionDiagnostics(this, "subscription_expired", null, "Subscription inactive")
          finishWithAlert(
            outcome = "subscription_inactive",
            workingDate = null,
            kind = "failed",
            title = "Subscription Inactive",
            body = "Subscription is inactive or expired. Please contact administrator."
          )
        } else {
          logStep("Subscription verified.")
          startHeadlessWebView()
        }
      }
    }

    return START_NOT_STICKY
  }

  private fun isNetworkAvailable(): Boolean {
    return try {
      val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val net = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(net) ?: return false
        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
      } else {
        @Suppress("DEPRECATION")
        cm.activeNetworkInfo?.isConnected == true
      }
    } catch (_: Exception) {
      true
    }
  }

  private fun todayIstIso(): String {
    val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    sdf.timeZone = TimeZone.getTimeZone("Asia/Kolkata")
    return sdf.format(Date())
  }

  private fun checkSubscriptionFailClosed(user: String): Boolean {
    val key = user.trim().lowercase(Locale.US)
    if (!Regex("^[a-z0-9._@-]{2,64}$").matches(key)) return false
    val cfg = DayEndAlarmScheduler.getConfig(this) ?: return false
    val projectId = cfg.optString("subscriptionProjectId", "")
    val apiKey = cfg.optString("subscriptionApiKey", "")
    val dbId = cfg.optString("subscriptionDatabaseId", "")
    if (projectId.isEmpty() || apiKey.isEmpty() || dbId.isEmpty()) return false

    var conn: HttpURLConnection? = null
    return try {
      val urlStr = "https://firestore.googleapis.com/v1/projects/${URLEncoder.encode(projectId, "UTF-8")}" +
        "/databases/${URLEncoder.encode(dbId, "UTF-8")}" +
        "/documents/subscriptions/${URLEncoder.encode(key, "UTF-8")}?key=${URLEncoder.encode(apiKey, "UTF-8")}"
      conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 10000
        readTimeout = 10000
        setRequestProperty("Accept", "application/json")
      }
      val code = conn.responseCode
      if (code != 200) return false
      val body = conn.inputStream.bufferedReader().use { it.readText() }
      val json = JSONObject(body)
      val fields = json.optJSONObject("fields") ?: return false
      val activeObj = fields.optJSONObject("active") ?: return false
      if (!activeObj.optBoolean("booleanValue", false)) return false
      val exp = fields.optJSONObject("expiresAt")?.optString("stringValue", "")?.trim() ?: ""
      if (exp.isNotEmpty()) {
        if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(exp)) return false
        if (todayIstIso() > exp) return false
      }
      true
    } catch (_: Exception) {
      false
    } finally {
      conn?.disconnect()
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun startHeadlessWebView() {
    val wv = WebView(applicationContext)
    webView = wv
    wv.settings.javaScriptEnabled = true
    wv.settings.domStorageEnabled = true
    wv.settings.databaseEnabled = true
    // Keep exact same User-Agent as foreground React Native WebView so cookies & session align.
    val cm = CookieManager.getInstance()
    cm.setAcceptCookie(true)
    cm.setAcceptThirdPartyCookies(wv, true)

    wv.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
        val url = request?.url?.toString() ?: return false
        val allowed = url.startsWith("https://mp.uniteerp.in") ||
          url.startsWith("about:") || url.startsWith("data:") || url.startsWith("blob:")
        if (!allowed) {
          logStep("Blocked untrusted redirect origin.")
          return true
        }
        return false
      }

      override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        try {
          CookieManager.getInstance().flush()
        } catch (_: Exception) {}
        if (!url.isNullOrEmpty()) {
          logStep("ERP page loaded: " + url.substringBefore("?").take(110))
        }
      }

      override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
        super.onReceivedError(view, request, error)
        if (request?.isForMainFrame == true) {
          val desc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) error?.description?.toString() ?: "network_error" else "network_error"
          webLoadError = desc
          logStep("WebView network error: $desc")
        }
      }

      override fun onReceivedHttpError(view: WebView?, request: WebResourceRequest?, errorResponse: WebResourceResponse?) {
        super.onReceivedHttpError(view, request, errorResponse)
        val status = errorResponse?.statusCode ?: 0
        if (request?.isForMainFrame == true && status >= 500) {
          webLoadError = "HTTP $status"
          logStep("ERP server returned HTTP $status")
        }
      }
    }

    transitionTo(Phase.WAIT_LOGIN_OR_DASH, "Checking ERP session...")
    wv.loadUrl(HOMEPAGE_URL)
    scheduleTick()
  }

  private fun restartFromHomepage(reason: String) {
    val wv = webView ?: return
    if (loginAttempts >= MAX_LOGIN_ATTEMPTS) {
      logStep("Restart aborted; max login attempts ($MAX_LOGIN_ATTEMPTS) reached: $reason")
      val outOutcome = if (executeClicked) "uncertain" else "failed"
      val outKind = if (executeClicked) "uncertain" else "failed"
      val outTitle = if (executeClicked) "Verification Interrupted" else "ERP Login Failed"
      val outBody = if (executeClicked) {
        "Day End was started, then session verification was interrupted. Please verify ERP status."
      } else {
        "Unable to log in after $MAX_LOGIN_ATTEMPTS attempts. Please sign in manually."
      }
      finishWithAlert(
        outcome = outOutcome,
        workingDate = originalWorkingDate.ifEmpty { null },
        kind = outKind,
        title = outTitle,
        body = outBody
      )
      return
    }
    captchaWaitStartedMs = 0L
    webLoadError = null
    transitionTo(Phase.WAIT_LOGIN_OR_DASH, "Restarting from homepage: $reason")
    wv.loadUrl(HOMEPAGE_URL)
    scheduleTick()
  }

  private fun isCredentialError(err: String): Boolean {
    val l = err.lowercase(Locale.US)
    return l.contains("invalid username") || l.contains("invalid password") ||
      l.contains("incorrect password") || l.contains("wrong password") ||
      l.contains("locked") || l.contains("blocked")
  }

  private fun isCaptchaError(err: String): Boolean {
    return err.lowercase(Locale.US).contains("captcha")
  }

  private fun scheduleTick() {
    if (finished) return
    mainHandler.postDelayed({ runTick() }, 850L)
  }

  private fun runTick() {
    if (finished) return
    val maxRunMs = (DayEndAlarmScheduler.getConfig(this)?.optLong("monitoringTimeoutMs", OVERALL_TIMEOUT_MS) ?: OVERALL_TIMEOUT_MS).coerceIn(60_000L, 1_800_000L)
    if (System.currentTimeMillis() - startedAtMs > maxRunMs) {
      if (executeClicked && !timeoutVerificationStarted) {
        timeoutVerificationStarted = true
        verifyingAfterExecution = true
        startedAtMs = System.currentTimeMillis() - maxRunMs + 60_000L
        restartFromHomepage("Monitoring timed out; performing final verification without resubmission")
        return
      }
      logStep("Overall timeout reached in phase ${phase.name}")
      finishWithAlert(
        outcome = if (executeClicked) "uncertain" else "failed",
        workingDate = originalWorkingDate.ifEmpty { null },
        kind = if (executeClicked) "uncertain" else "failed",
        title = if (executeClicked) "Day End Verification Pending" else "ERP Connection Timeout",
        body = if (executeClicked) {
          "Day End was triggered, but verification did not finish in time. Open app to check ERP status."
        } else {
          "Unable to reach ERP server before timeout."
        }
      )
      return
    }

    val wv = webView ?: return
    if (evalInFlight) {
      scheduleTick()
      return
    }

    if (webLoadError != null && !executeClicked) {
      if (networkWaitStartedMs == 0L) networkWaitStartedMs = System.currentTimeMillis()
      val errText = webLoadError ?: "Network error"
      if (!isNetworkAvailable() && System.currentTimeMillis() - networkWaitStartedMs < 15_000L) {
        updateProgressNotification("Network lost; waiting to reconnect...")
        scheduleTick()
        return
      }
      if (System.currentTimeMillis() - networkWaitStartedMs < 10_000L && isNetworkAvailable()) {
        webLoadError = null
        wv.loadUrl(HOMEPAGE_URL)
        scheduleTick()
        return
      }
      DayEndAlarmScheduler.updateSessionDiagnostics(this, if (errText.startsWith("HTTP ")) "server_unavailable" else "network_unavailable", null, errText)
      if (mode == "auto_dayend" || mode == "daily_check" || mode == "retry_connection") {
        DayEndAlarmScheduler.enqueueWorkManagerRetry(this, mode, requireNetwork = true)
      }
      finishNetworkError("Unable to reach ERP server ($errText).")
      return
    }

    when (phase) {
      Phase.WAIT_LOGIN_OR_DASH -> evalJs(wv, jsInspectNavigation()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (!obj.optBoolean("ready", false) || obj.optBoolean("loaderActive", false)) {
          scheduleTick()
          return@evalJs
        }

        if (obj.optBoolean("serverDown", false)) {
          DayEndAlarmScheduler.updateSessionDiagnostics(this, "server_unavailable", null, "ERP server error page")
          finishNetworkError("ERP server is temporarily unavailable.")
          return@evalJs
        }

        if (obj.optBoolean("multiLogin", false)) {
          logStep("Multiple active session prompt detected; confirming.")
          DayEndAlarmScheduler.updateSessionDiagnostics(this, "multiple_login_confirm", null, null)
          evalJs(wv, jsConfirmMultipleLogin()) { scheduleTick() }
          return@evalJs
        }

        val loggedIn = obj.optBoolean("loggedIn", false)
        val pathname = obj.optString("pathname", "").lowercase(Locale.US)
        val fasVis = obj.optBoolean("fasVisible", false)

        if (loggedIn && (pathname.contains("/workflow") || fasVis)) {
          DayEndAlarmScheduler.updateSessionDiagnostics(this, if (fasVis) "dashboard_available" else "active_session", "not_required", null)
          if (mode == "diag_session") {
            finishQuiet("diag_ok", null, "ERP Session Active", "Existing authenticated session is active on ERP dashboard.")
            return@evalJs
          }
          if (mode == "diag_captcha") {
            finishQuiet("diag_ok", null, "CAPTCHA Not Required", "ERP session is already active; login CAPTCHA is not shown right now.")
            return@evalJs
          }
          transitionTo(Phase.WAIT_DASHBOARD, "Existing ERP session valid.")
          scheduleTick()
          return@evalJs
        }

        if (obj.optBoolean("hasForm", false)) {
          DayEndAlarmScheduler.updateSessionDiagnostics(this, "login_form", null, null)
          if (mode == "diag_session") {
            finishQuiet("diag_ok", null, "Login Required", "ERP homepage loaded at login form (no active session).")
            return@evalJs
          }
          if (loginAttempts >= MAX_LOGIN_ATTEMPTS) {
            logStep("Blocked extra login attempt beyond $MAX_LOGIN_ATTEMPTS")
            finishWithAlert(
              outcome = if (executeClicked) "uncertain" else "failed",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = if (executeClicked) "uncertain" else "failed",
              title = "Maximum Login Attempts Reached",
              body = "Auto-login stopped after $MAX_LOGIN_ATTEMPTS attempts. Tap to log in manually."
            )
            return@evalJs
          }

          if (captchaWaitStartedMs == 0L) captchaWaitStartedMs = System.currentTimeMillis()
          val captchaReady = obj.optBoolean("captchaReady", false)
          val captcha = obj.optString("hiddenCaptcha", "").trim()
          val waitedMs = System.currentTimeMillis() - captchaWaitStartedMs

          if (!captchaReady) {
            DayEndAlarmScheduler.updateSessionDiagnostics(this, "captcha_loading", "loading", null)
            if (waitedMs < CAPTCHA_READY_WAIT_MS) {
              updateProgressNotification("Waiting for CAPTCHA image...")
              scheduleTick()
              return@evalJs
            }
            DayEndAlarmScheduler.updateSessionDiagnostics(this, "captcha_loading", "failed", "CAPTCHA image did not finish loading")
            if (mode == "diag_captcha") {
              finishWithAlert("failed", null, "captcha", "CAPTCHA Loading Failed", "CAPTCHA image failed complete/naturalWidth readiness check.")
              return@evalJs
            }
            DayEndAlarmScheduler.savePendingOperation(this, mode, "captcha_loading")
            finishAttentionAlert(
              outcome = "captcha_required",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = "captcha",
              title = "CAPTCHA Verification Required",
              body = "CAPTCHA verification required. Tap to open login screen.",
              targetRoute = "/login"
            )
            return@evalJs
          }

          if (mode == "diag_captcha") {
            val synced = captcha.isNotEmpty()
            DayEndAlarmScheduler.updateSessionDiagnostics(this, "login_form", if (synced) "ready" else "manual_required", null)
            finishQuiet("diag_ok", null, "CAPTCHA Loaded", if (synced) "CAPTCHA image loaded and synchronized." else "CAPTCHA image loaded (manual entry required).")
            return@evalJs
          }

          if (captcha.isEmpty()) {
            if (waitedMs < CAPTCHA_HIDDEN_WAIT_MS) {
              scheduleTick()
              return@evalJs
            }
            logStep("CAPTCHA requires manual verification.")
            DayEndAlarmScheduler.updateSessionDiagnostics(this, "login_form", "manual_required", "CAPTCHA verification required")
            DayEndAlarmScheduler.savePendingOperation(this, mode, "captcha_required")
            finishAttentionAlert(
              outcome = if (executeClicked) "uncertain" else "captcha_required",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = "captcha",
              title = "CAPTCHA Verification Required",
              body = "CAPTCHA verification required. Tap to enter CAPTCHA and resume.",
              targetRoute = "/login"
            )
            return@evalJs
          }

          DayEndAlarmScheduler.updateSessionDiagnostics(this, "login_form", "ready", null)
          logStep("Login attempt ${loginAttempts + 1}/$MAX_LOGIN_ATTEMPTS started.")
          evalJs(wv, jsStepSetUser(username)) {
            transitionTo(Phase.WAIT_LOGIN_USER_SETTLE, "ERP login form populated.")
            scheduleTick()
          }
          return@evalJs
        }

        if (System.currentTimeMillis() - phaseEnteredMs > 30_000L) {
          finishNetworkError("Could not detect ERP login form or dashboard.")
          return@evalJs
        }
        scheduleTick()
      }

      Phase.WAIT_LOGIN_USER_SETTLE -> evalJs(wv, jsInspectNavigation()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (!obj.optBoolean("ready", false) || obj.optBoolean("loaderActive", false)) {
          scheduleTick()
          return@evalJs
        }
        if (!obj.optBoolean("captchaReady", false)) {
          scheduleTick()
          return@evalJs
        }
        val captcha = obj.optString("hiddenCaptcha", "").trim()
        evalJs(wv, jsStepSetPassLangCaptcha(password, captcha)) {
          transitionTo(Phase.WAIT_LOGIN_PASS_SETTLE, "Submitting ERP credentials.")
          scheduleTick()
        }
      }

      Phase.WAIT_LOGIN_PASS_SETTLE -> evalJs(wv, jsInspectNavigation()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (!obj.optBoolean("ready", false) || obj.optBoolean("loaderActive", false)) {
          scheduleTick()
          return@evalJs
        }
        loginAttempts += 1
        logStep("Submitting ERP Login (attempt $loginAttempts/$MAX_LOGIN_ATTEMPTS).")
        evalJs(wv, jsStepClickLogin()) { clickRes ->
          if (clickRes != "true") {
            finishWithAlert(
              outcome = if (executeClicked) "uncertain" else "failed",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = if (executeClicked) "uncertain" else "failed",
              title = "Login Button Missing",
              body = "ERP login submit button was not found."
            )
            return@evalJs
          }
          transitionTo(Phase.WAIT_DASHBOARD, "Waiting for ERP dashboard.")
          scheduleTick()
        }
      }

      Phase.WAIT_DASHBOARD -> evalJs(wv, jsInspectNavigation()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (obj.optBoolean("multiLogin", false)) {
          logStep("Multiple active session prompt detected after login; confirming.")
          DayEndAlarmScheduler.updateSessionDiagnostics(this, "multiple_login_confirm", null, null)
          evalJs(wv, jsConfirmMultipleLogin()) { scheduleTick() }
          return@evalJs
        }
        val err = obj.optString("error", "").trim()
        if (err.isNotEmpty()) {
          logStep("ERP login error: $err")
          if (isCredentialError(err)) {
            DayEndAlarmScheduler.updateSessionDiagnostics(this, "invalid_credentials", null, err)
            DayEndAlarmScheduler.savePendingOperation(this, mode, "invalid_credentials")
            finishAttentionAlert(
              outcome = if (executeClicked) "uncertain" else "login_required",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = "login",
              title = "ERP Login Required",
              body = "ERP credentials were rejected. Tap to update login in app.",
              targetRoute = "/login"
            )
            return@evalJs
          }
          if (isCaptchaError(err)) {
            DayEndAlarmScheduler.updateSessionDiagnostics(this, "login_form", "manual_required", err)
            DayEndAlarmScheduler.savePendingOperation(this, mode, "captcha_required")
            finishAttentionAlert(
              outcome = if (executeClicked) "uncertain" else "captcha_required",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = "captcha",
              title = "CAPTCHA Verification Required",
              body = "CAPTCHA verification required. Tap to enter CAPTCHA and resume.",
              targetRoute = "/login"
            )
            return@evalJs
          }
          if (loginAttempts < MAX_LOGIN_ATTEMPTS) {
            restartFromHomepage("Retrying login after error.")
            return@evalJs
          }
          finishWithAlert(
            outcome = if (executeClicked) "uncertain" else "failed",
            workingDate = originalWorkingDate.ifEmpty { null },
            kind = if (executeClicked) "uncertain" else "failed",
            title = "ERP Auto-Login Failed",
            body = err
          )
          return@evalJs
        }

        if (!obj.optBoolean("ready", false) || obj.optBoolean("loaderActive", false)) {
          scheduleTick()
          return@evalJs
        }

        val loggedIn = obj.optBoolean("loggedIn", false)
        val hasForm = obj.optBoolean("hasForm", false)
        val pathname = obj.optString("pathname", "").lowercase(Locale.US)
        val fasVis = obj.optBoolean("fasVisible", false)

        if (hasForm && !loggedIn) {
          if (System.currentTimeMillis() - phaseEnteredMs > 3_000L) {
            restartFromHomepage("Session returned to login form before dashboard")
            return@evalJs
          }
          scheduleTick()
          return@evalJs
        }

        val onWorkflowIndex = pathname.contains("/workflow/index") ||
          (pathname.contains("/workflow") && System.currentTimeMillis() - phaseEnteredMs > 8_000L)

        if (loggedIn && onWorkflowIndex && fasVis) {
          try { CookieManager.getInstance().flush() } catch (_: Exception) {}
          DayEndAlarmScheduler.updateSessionDiagnostics(this, "dashboard_available", "not_required", null)
          logStep("Login successful. Opening FAS module.")
          evalJs(wv, jsClickFasModule()) { clickRaw ->
            val clickObj = parseObj(clickRaw)
            if (clickObj == null || !clickObj.optBoolean("ok", false)) {
              val clickErr = clickObj?.optString("error", "FAS li[id=2] unavailable") ?: "FAS li[id=2] unavailable"
              finishWithAlert(
                outcome = if (executeClicked) "uncertain" else "failed",
                workingDate = originalWorkingDate.ifEmpty { null },
                kind = if (executeClicked) "uncertain" else "failed",
                title = "FAS Navigation Failed",
                body = clickErr
              )
              return@evalJs
            }
            transitionTo(Phase.WAIT_FAS_MENU, "Opening FAS navigation menu.")
            scheduleTick()
          }
          return@evalJs
        }

        if (System.currentTimeMillis() - phaseEnteredMs > 35_000L) {
          finishWithAlert(
            outcome = if (executeClicked) "uncertain" else "failed",
            workingDate = originalWorkingDate.ifEmpty { null },
            kind = if (executeClicked) "uncertain" else "failed",
            title = "ERP Dashboard Timeout",
            body = "ERP dashboard did not finish loading within timeout."
          )
          return@evalJs
        }
        scheduleTick()
      }

      Phase.WAIT_FAS_MENU -> evalJs(wv, jsInspectNavigation()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (obj.optBoolean("hasForm", false) && !obj.optBoolean("loggedIn", false)) {
          restartFromHomepage("Session expired while waiting for FAS menu")
          return@evalJs
        }
        if (!obj.optBoolean("ready", false) || obj.optBoolean("loaderActive", false)) {
          scheduleTick()
          return@evalJs
        }

        if (obj.optBoolean("dayEndMenuVisible", false)) {
          logStep("Opening Day End page.")
          evalJs(wv, jsClickDayEndMenu()) { clickRaw ->
            val clickObj = parseObj(clickRaw)
            if (clickObj == null || !clickObj.optBoolean("ok", false)) {
              finishWithAlert(
                outcome = if (executeClicked) "uncertain" else "failed",
                workingDate = originalWorkingDate.ifEmpty { null },
                kind = if (executeClicked) "uncertain" else "failed",
                title = "Day End Menu Error",
                body = "Day End navigation menu link could not be clicked."
              )
              return@evalJs
            }
            if (verifyingAfterExecution) {
              transitionTo(Phase.WAIT_VERIFY_AFTER_DAYEND, "Loading Day End page for verification.")
            } else {
              transitionTo(Phase.WAIT_DAYEND_READY, "Checking Day End working date and pending vouchers.")
            }
            scheduleTick()
          }
          return@evalJs
        }

        if (System.currentTimeMillis() - phaseEnteredMs > 30_000L) {
          finishWithAlert(
            outcome = if (executeClicked) "uncertain" else "failed",
            workingDate = originalWorkingDate.ifEmpty { null },
            kind = if (executeClicked) "uncertain" else "failed",
            title = "FAS Day End Menu Missing",
            body = "FAS navigation menu did not reveal the Day End link within 30 seconds."
          )
          return@evalJs
        }
        scheduleTick()
      }

      Phase.WAIT_DAYEND_READY -> evalJs(wv, jsExtractDayEnd()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (obj.optBoolean("loginForm", false)) {
          restartFromHomepage("Session expired while loading Day End controls")
          return@evalJs
        }
        if (!obj.optBoolean("ready", false)) {
          if (System.currentTimeMillis() - phaseEnteredMs > 35_000L) {
            finishWithAlert(
              outcome = "failed",
              workingDate = null,
              kind = "failed",
              title = "Day End Page Not Ready",
              body = "Day End controls did not finish loading via FAS navigation."
            )
            return@evalJs
          }
          scheduleTick()
          return@evalJs
        }

        val dateIso = normalizeDateIso(obj.optString("workingDate", ""))
        if (dateIso == null) {
          scheduleTick()
          return@evalJs
        }

        val summary = obj.optString("summary", "")
        logStep("Working date=$dateIso validated.")

        val sessionUser = obj.optString("account")
        if (!sessionUser.equals(username, true)) {
          finishWithAlert("blocked", dateIso, "failed", "ERP Account mismatch", "Authenticated ERP account does not match the saved account.")
          return@evalJs
        }
        rawMonitorDate = obj.optString("workingDate", dateIso)
        executionKind = obj.optString("kind", "normal")
        if (mode == "test_dayend") {
          if (!testStarted) {
            testStarted = true
            evalJs(wv, jsInstallMonitor()) { evalJs(wv, jsReadOnlyPoll(executionKind, dateIso, false)) { scheduleTick() } }
          } else {
            evalJs(wv, jsReadMonitor()) { raw ->
              val monitor = parseObj(raw)?.optJSONObject("last")
              if (monitor == null) { scheduleTick(); return@evalJs }
              val reason = obj.optString("blockReason", "")
              val ready = reason.isEmpty() && monitor.optBoolean("ok")
              finishQuiet(if (ready) "test_ready" else "blocked", dateIso, "Read-only Day End Test",
                "ERP login, FAS, Day End page and native service OK. Working date: $dateIso. Data: " + (if (reason.isEmpty()) "ready" else reason) +
                "; monitoring: " + (if (monitor.optBoolean("ok")) "available" else monitor.optString("error")) + ". No transaction submitted.")
            }
          }
          return@evalJs
        }

        if (mode == "retry_connection") {
          val pending = DayEndAlarmScheduler.pendingExecution(this)
          if (pending != null && pending.optBoolean("submitted")) {
            val prevDate = pending.optString("date")
            if (dateIso > prevDate) {
              DayEndAlarmScheduler.recordCompletedWorkingDate(this, prevDate)
              finishQuiet("auto_success", dateIso, "Day End Verified", "Day End completed and verified. New ERP Working Date: $dateIso.")
            } else {
              finishWithAlert("uncertain", dateIso, "uncertain", "Verification Pending", "ERP working date is $dateIso. Check ERP status before retrying.")
            }
            return@evalJs
          }
          // Fall through cleanly to read-only check without blindly submitting Auto Day End
        }

        if (mode == "auto_dayend") {
          if (DayEndAlarmScheduler.isWorkingDateAlreadyCompleted(this, dateIso)) {
            logStep("Working date $dateIso already completed earlier -> skipping duplicate run.")
            finishQuiet("already_done", dateIso, "Day End Already Completed", "Today's Day End is already completed. ERP Working Date is $dateIso.")
            return@evalJs
          }
          val record = DayEndAlarmScheduler.acquireExecution(this, "native", dateIso, executionKind, username)
          if (record == null) { finishQuiet("blocked", dateIso, "Day End Locked", "Another Day End execution is already in progress."); return@evalJs }
          ownsExecution = true
          originalWorkingDate = record.optString("date")
          executionKind = record.optString("kind", "normal")
          if (record.optBoolean("submitted")) {
            executeClicked = true
            if (dateIso > originalWorkingDate) {
              DayEndAlarmScheduler.recordCompletedWorkingDate(this, originalWorkingDate)
              finishQuiet("auto_success", dateIso, "Day End Successful", "Previously submitted Day End verified. New ERP Working Date: $dateIso.")
              return@evalJs
            }
            if (dateIso != originalWorkingDate) {
              finishWithAlert("uncertain", dateIso, "uncertain", "Verification Pending", "ERP working date changed unexpectedly.")
              return@evalJs
            }
            processStarted = true
            evalJs(wv, jsInstallMonitor()) {
              transitionTo(Phase.MONITOR_PROGRESS, "Resuming monitoring without replay.")
              scheduleTick()
            }
            return@evalJs
          }
        }

        val today = todayIstIso()
        if (dateIso > today) {
          logStep("Working date $dateIso > today $today -> already completed.")
          finishQuiet(
            outcome = "already_done",
            workingDate = dateIso,
            title = "Day End Already Completed",
            body = "Today's Day End is already completed. ERP Working Date is $dateIso."
          )
          return@evalJs
        }

        if (mode == "daily_check" || mode == "retry_connection") {
          logStep("Daily Check detected pending Day End for $dateIso.")
          finishWithAlert(
            outcome = "pending_alert",
            workingDate = dateIso,
            kind = "pending",
            title = "Day End Pending for Today!",
            body = "Today's Day End is still pending (Working Date: $dateIso). Open app to run Day End."
          )
          return@evalJs
        }

        // mode == "auto_dayend"
        val blockReason = obj.optString("blockReason", "").trim()
        if (blockReason.isNotEmpty()) {
          logStep("Auto Day End blocked: $blockReason")
          finishWithAlert(
            outcome = "blocked",
            workingDate = dateIso,
            kind = "failed",
            title = "Day End Failed",
            body = "Auto Day End blocked for $dateIso: $blockReason"
          )
          return@evalJs
        }

        originalWorkingDate = dateIso
        DayEndAlarmScheduler.recordExecutionPhase(this, "native", "READY")
        logStep("All validations passed ($summary). Starting Day End.")
        evalJs(wv, jsInstallMonitor()) { evalJs(wv, jsClickExecuteButton()) { clickRaw ->
          val clickObj = parseObj(clickRaw)
          if (clickObj == null || !clickObj.optBoolean("ok", false)) {
            val errCode = clickObj?.optString("error", "Day End button unavailable") ?: "Day End button unavailable"
            logStep("Day End button rejected: $errCode")
            finishWithAlert(
              outcome = "failed",
              workingDate = dateIso,
              kind = "failed",
              title = "Day End Failed",
              body = errCode
            )
          } else {
            executeClicked = true
            transitionTo(Phase.WAIT_CONFIRM, "Day End button clicked; awaiting confirmation dialog.")
            scheduleTick()
          }
        } }
      }

      Phase.WAIT_CONFIRM -> evalJs(wv, jsInspectDialogs()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (obj.optBoolean("loginForm", false)) {
          verifyingAfterExecution = true
          restartFromHomepage("Session expired after clicking Day End — verifying result first")
          return@evalJs
        }
        if (obj.optBoolean("swVisible", false)) {
          val text = obj.optString("swText", "")
          logStep("Confirmation dialog visible: $text")
          if (isErrorDialog(text) || obj.optBoolean("swErrorIcon")) {
            finishWithAlert("failed", originalWorkingDate, "failed", "Day End Failed", text)
            return@evalJs
          }
          val dateMatch = Regex("""\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b""").find(text)?.value
          val expectedConfirm = text.contains("are you sure you want to perform day end", ignoreCase = true) &&
            dateMatch != null && normalizeDateIso(dateMatch) == originalWorkingDate && obj.optString("swButton").equals("Yes", true)
          if (!expectedConfirm) {
            finishWithAlert("failed", originalWorkingDate, "failed", "Unexpected Confirmation Dialog", text)
            return@evalJs
          }
          if (!DayEndAlarmScheduler.markSubmitted(this, "native")) {
            finishWithAlert("failed", originalWorkingDate, "failed", "Execution State Unavailable", "Could not persist Day End lock.")
            return@evalJs
          }
          evalJs(wv, jsClickSweetAlertConfirm("Yes", text)) { clicked ->
            if (clicked != "true") {
              finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Verification Pending", "Confirmation click unverified.")
            } else {
              transitionTo(Phase.PROCESS_STARTED, "Auto Day End started; waiting for Process Started popup.")
              scheduleTick()
            }
          }
          return@evalJs
        }
        if (obj.optBoolean("monVisible", false) || obj.optBoolean("hfVisible", false)) {
          finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Unexpected Monitor", "No verified confirmation; no further submission.")
          return@evalJs
        }
        if (System.currentTimeMillis() - phaseEnteredMs > 25_000L) {
          finishWithAlert(
            outcome = "uncertain",
            workingDate = originalWorkingDate,
            kind = "uncertain",
            title = "Day End Status Uncertain",
            body = "Confirmation dialog did not appear. Verify ERP status before retrying."
          )
          return@evalJs
        }
        scheduleTick()
      }

      Phase.PROCESS_STARTED, Phase.MONITOR_PROGRESS -> evalJs(wv, jsInspectDialogs()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (obj.optBoolean("loginForm")) {
          verifyingAfterExecution = true
          restartFromHomepage("Session expired; preserving submission for verification")
          return@evalJs
        }
        if (obj.optBoolean("swVisible")) {
          val text = obj.optString("swText")
          logStep("Server response: $text")
          if (isErrorDialog(text) || obj.optBoolean("swErrorIcon")) {
            finishWithAlert("failed", originalWorkingDate, "failed", "Day End Failed", text)
            return@evalJs
          }
          if (!obj.optString("swButton").equals("OK", true) || obj.optBoolean("swHasCancel")) {
            finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Unexpected ERP Dialog", text)
            return@evalJs
          }
          if (text.equals("Day ended successfully", true)) {
            serverCompleted = true
            DayEndAlarmScheduler.recordExecutionPhase(this, "native", "HANDLING_SUCCESS_POPUP")
          }
          evalJs(wv, jsClickSweetAlertConfirm("OK", text)) { clicked ->
            if (clicked == "true") {
              processStarted = true
              DayEndAlarmScheduler.recordExecutionPhase(this, "native", "PROCESS_STARTED")
              if (phase == Phase.PROCESS_STARTED) transitionTo(Phase.MONITOR_PROGRESS, "Process Started OK handled; monitoring Day End progress.")
            }
            scheduleTick()
          }
          return@evalJs
        }
        if (obj.optBoolean("monHasFailure")) {
          finishWithAlert("failed", originalWorkingDate, "failed", "Day End Failed", obj.optString("monText"))
          return@evalJs
        }
        evalJs(wv, jsReadMonitor()) { raw ->
          val monitor = parseObj(raw)
          val last = monitor?.optJSONObject("last")
          if (last != null && last.optInt("sequence") != lastResponseSequence) {
            lastResponseSequence = last.optInt("sequence")
            if (!last.optBoolean("ok")) {
              val err = last.optString("error")
              logStep("Monitoring response: $err")
              if (err == "session_expired") {
                verifyingAfterExecution = true
                restartFromHomepage("Monitoring session expired")
                return@evalJs
              }
            } else {
              logStep("Day End processing; ShowMessage=" + last.optBoolean("showMessage") + "; CAMS=" + last.optBoolean("cams"))
              if (last.optString("kind") == executionKind && last.optBoolean("completed")) serverCompleted = true
            }
          }
          val done = serverCompleted || (executionKind == "normal" && obj.optBoolean("monCompleted")) ||
            (executionKind == "hangfire" && obj.optBoolean("hfCloseVisible"))
          if (done) serverCompleted = true
          if (done && completionObservedAt == 0L) {
            completionObservedAt = System.currentTimeMillis()
            DayEndAlarmScheduler.recordExecutionPhase(this, "native", "ERP_COMPLETED")
          }
          val elapsed = System.currentTimeMillis() - completionObservedAt
          val canClose = obj.optBoolean("monCloseVisible") || obj.optBoolean("hfCloseVisible")
          val modalVisible = obj.optBoolean("monVisible") || obj.optBoolean("hfVisible")
          if (done && elapsed >= 1500L && (canClose || !modalVisible || elapsed >= 5000L)) {
            logStep("Day End completion detected; closing monitor.")
            evalJs(wv, jsCloseMonitor(executionKind)) {
              verifyingAfterExecution = true
              reloadStartedAtMs = System.currentTimeMillis()
              transitionTo(Phase.WAIT_LOGIN_OR_DASH, "Verifying updated working date.")
              wv.loadUrl(HOMEPAGE_URL)
              scheduleTick()
            }
            return@evalJs
          }
          val now = System.currentTimeMillis()
          if ((processStarted || obj.optBoolean("monVisible") || obj.optBoolean("hfVisible")) &&
              monitor?.optBoolean("busy") != true && now - lastMonitorPollMs >= 3000L) {
            lastMonitorPollMs = now
            evalJs(wv, jsReadOnlyPoll(executionKind, rawMonitorDate.ifEmpty { originalWorkingDate }, obj.optBoolean("monStatusVisible"))) { scheduleTick() }
          } else scheduleTick()
        }
      }

      Phase.WAIT_VERIFY_AFTER_DAYEND -> {
        if (System.currentTimeMillis() - reloadStartedAtMs < 1200L) {
          scheduleTick()
          return
        }
        evalJs(wv, jsExtractDayEnd()) { res ->
          val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
          if (obj.optBoolean("loginForm", false)) {
            verifyingAfterExecution = true
            restartFromHomepage("Session expired during post-execution verification")
            return@evalJs
          }
          if (!obj.optBoolean("ready", false)) {
            if (System.currentTimeMillis() - phaseEnteredMs > 35_000L) {
              finishWithAlert(
                outcome = "uncertain",
                workingDate = originalWorkingDate,
                kind = "uncertain",
                title = "Date Verification Timeout",
                body = "Auto Day End finished, but verification reload timed out."
              )
              return@evalJs
            }
            scheduleTick()
            return@evalJs
          }
          val newDate = normalizeDateIso(obj.optString("workingDate", ""))
          logStep("Verified working date=$newDate (previous=$originalWorkingDate)")
          if (newDate == null) {
            finishWithAlert(
              outcome = "uncertain",
              workingDate = originalWorkingDate,
              kind = "uncertain",
              title = "Date Verification Failed",
              body = "Auto Day End finished, but working date could not be read."
            )
            return@evalJs
          }
          if (!obj.optString("account").equals(username, true)) {
            finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Verification Pending", "ERP account mismatch.")
            return@evalJs
          }
          if (newDate > originalWorkingDate) {
            DayEndAlarmScheduler.recordCompletedWorkingDate(this, originalWorkingDate)
            finishQuiet(
              outcome = "auto_success",
              workingDate = newDate,
              title = "Day End Successful",
              body = "Day End completed successfully. New Working Date: $newDate."
            )
          } else if (!serverCompleted && executeClicked && newDate == originalWorkingDate && !timeoutVerificationStarted) {
            verifyingAfterExecution = false
            processStarted = true
            evalJs(wv, jsInstallMonitor()) {
              transitionTo(Phase.MONITOR_PROGRESS, "Date unchanged after reconnect; resuming monitoring without submission.")
              scheduleTick()
            }
          } else if (++verificationAttempts < 3) {
            restartFromHomepage("Date unchanged; retrying verification only.")
          } else {
            finishWithAlert(
              outcome = "uncertain",
              workingDate = newDate,
              kind = "uncertain",
              title = "Date Verification Pending",
              body = "Day End status needs verification. Current Working Date: $newDate."
            )
          }
        }
      }

      Phase.DONE -> Unit
    }
  }

  private fun evalJs(wv: WebView, script: String, cb: (String) -> Unit) {
    evalInFlight = true
    wv.evaluateJavascript(script) { value ->
      evalInFlight = false
      cb(unquoteJsString(value))
    }
  }

  private fun unquoteJsString(raw: String?): String {
    if (raw == null || raw == "null") return ""
    return if (raw.startsWith("\"") && raw.endsWith("\"")) {
      try {
        JSONObject("{\"v\":$raw}").getString("v")
      } catch (_: Exception) {
        raw
      }
    } else {
      raw
    }
  }

  private fun parseObj(raw: String): JSONObject? {
    if (raw.isEmpty()) return null
    return try {
      JSONObject(raw)
    } catch (_: Exception) {
      null
    }
  }

  private fun isErrorDialog(text: String): Boolean {
    val l = text.lowercase(Locale.US)
    return l.contains("error") || l.contains("failed") || l.contains("denomination") ||
      l.contains("pending voucher") || l.contains("invalid") || l.contains("cannot")
  }

  private fun normalizeDateIso(raw: String): String? {
    val s = raw.trim().replace('/', '-')
    return try {
      val parts = s.split("-")
      if (parts.size != 3) null else {
        val y = if (parts[0].length == 4) parts[0].toInt() else parts[2].toInt()
        val m = parts[1].toInt()
        val d = if (parts[0].length == 4) parts[2].toInt() else parts[0].toInt()
        java.time.LocalDate.of(y, m, d).toString()
      }
    } catch (_: Exception) { null }
  }

  private fun finishQuiet(outcome: String, workingDate: String?, title: String, body: String) {
    if (finished) return
    finished = true
    phase = Phase.DONE
    if (ownsExecution) { DayEndAlarmScheduler.releaseExecution(this, "native", outcome == "auto_success"); ownsExecution = false }
    DayEndAlarmScheduler.updateServiceStatus(this, "idle")
    saveLastRunRecord(outcome, workingDate, body)
    val channel = if (outcome == "auto_success" || outcome == "already_done" || outcome == "test_ready" || outcome == "diag_ok") CHANNEL_SUCCESS else CHANNEL_REMINDERS
    postNotificationWithActions(
      channelId = channel,
      notifId = NOTIF_ID_STATUS,
      title = title,
      body = body,
      targetRoute = "/dayend",
      urgent = false,
      showRetryAction = false
    )
    cleanupAndStop()
  }

  private fun finishNetworkError(body: String) {
    if (finished) return
    finished = true
    phase = Phase.DONE
    if (ownsExecution) { DayEndAlarmScheduler.releaseExecution(this, "native", false); ownsExecution = false }
    DayEndAlarmScheduler.updateServiceStatus(this, "idle", body)
    saveLastRunRecord("failed", originalWorkingDate.ifEmpty { null }, body)
    DayEndAlarmScheduler.savePendingAlert(
      this,
      JSONObject()
        .put("kind", "failed")
        .put("title", "ERP Connection Problem")
        .put("body", body)
        .put("vibrate", false)
        .put("targetRoute", "/dayend")
        .put("timestamp", System.currentTimeMillis())
    )
    postNotificationWithActions(
      channelId = CHANNEL_FAILED,
      notifId = NOTIF_ID_URGENT,
      title = "ERP Connection Problem",
      body = body,
      targetRoute = "/dayend",
      urgent = true,
      showRetryAction = !executeClicked
    )
    cleanupAndStop()
  }

  private fun finishAttentionAlert(
    outcome: String,
    workingDate: String?,
    kind: String,
    title: String,
    body: String,
    targetRoute: String
  ) {
    if (finished) return
    finished = true
    phase = Phase.DONE
    if (ownsExecution) { DayEndAlarmScheduler.releaseExecution(this, "native", false); ownsExecution = false }
    DayEndAlarmScheduler.updateServiceStatus(this, "idle", body)
    saveLastRunRecord(outcome, workingDate, body)
    DayEndAlarmScheduler.savePendingAlert(
      this,
      JSONObject()
        .put("kind", kind)
        .put("title", title)
        .put("body", body)
        .put("vibrate", true)
        .put("targetRoute", targetRoute)
        .put("timestamp", System.currentTimeMillis())
    )
    triggerDirectVibration()
    showCompactOverlayIfGranted(title, body, targetRoute)
    postNotificationWithActions(
      channelId = CHANNEL_ATTENTION,
      notifId = NOTIF_ID_ATTENTION,
      title = title,
      body = body,
      targetRoute = targetRoute,
      urgent = true,
      showRetryAction = false
    )
    cleanupAndStop()
  }

  private fun finishWithAlert(
    outcome: String,
    workingDate: String?,
    kind: String,
    title: String,
    body: String
  ) {
    if (finished) return
    finished = true
    phase = Phase.DONE
    if (ownsExecution) { DayEndAlarmScheduler.releaseExecution(this, "native", outcome == "auto_success"); ownsExecution = false }
    DayEndAlarmScheduler.updateServiceStatus(this, "idle", if (outcome == "pending_alert") null else body)
    saveLastRunRecord(outcome, workingDate, body)
    DayEndAlarmScheduler.savePendingAlert(
      this,
      JSONObject()
        .put("kind", kind)
        .put("title", title)
        .put("body", body)
        .put("vibrate", true)
        .put("targetRoute", "/dayend")
        .put("timestamp", System.currentTimeMillis())
    )
    triggerDirectVibration()
    showCompactOverlayIfGranted(title, body, "/dayend")
    val channel = if (kind == "pending") CHANNEL_REMINDERS else CHANNEL_FAILED
    postNotificationWithActions(
      channelId = channel,
      notifId = NOTIF_ID_URGENT,
      title = title,
      body = body,
      targetRoute = "/dayend",
      urgent = true,
      showRetryAction = false
    )
    cleanupAndStop()
  }

  private fun saveLastRunRecord(outcome: String, workingDate: String?, message: String) {
    val logsArr = JSONArray()
    for (entry in stepLogs) {
      logsArr.put(entry)
    }
    val obj = JSONObject()
      .put("timestamp", System.currentTimeMillis())
      .put("mode", mode)
      .put("outcome", outcome)
      .put("workingDate", workingDate ?: JSONObject.NULL)
      .put("message", message)
      .put("logs", logsArr)
    DayEndAlarmScheduler.saveLastRun(this, obj)
  }

  private fun triggerDirectVibration() {
    try {
      val pattern = longArrayOf(0, 700, 300, 700, 300, 900)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
        vm.defaultVibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
      } else {
        @Suppress("DEPRECATION")
        val vib = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          vib.vibrate(VibrationEffect.createWaveform(pattern, -1))
        } else {
          @Suppress("DEPRECATION")
          vib.vibrate(pattern, -1)
        }
      }
    } catch (_: Exception) {}
  }

  private fun buildBgNotification(mode: String, statusText: String): Notification {
    val launchIntent = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra("target_route", "/dayend")
    }
    val pi = PendingIntent.getActivity(
      this,
      7100,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val title = if (mode == "auto_dayend") "Auto Day End" else "PACS Day End"
    return NotificationCompat.Builder(this, CHANNEL_PROGRESS)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(statusText)
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(pi)
      .build()
  }

  private fun postNotificationWithActions(
    channelId: String,
    notifId: Int,
    title: String,
    body: String,
    targetRoute: String,
    urgent: Boolean,
    showRetryAction: Boolean
  ) {
    val launchIntent = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra("alert_urgent", urgent)
      putExtra("target_route", targetRoute)
    }
    val mainPi = PendingIntent.getActivity(
      this,
      notifId + 100,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    // Keep lock-screen text free of financial amounts, passwords, or account numbers.
    val builder = NotificationCompat.Builder(this, channelId)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .setContentIntent(mainPi)

    if (urgent) {
      builder.setPriority(NotificationCompat.PRIORITY_HIGH)
      if (channelId == CHANNEL_REMINDERS) {
        builder.setCategory(NotificationCompat.CATEGORY_ALARM)
        builder.setVibrate(longArrayOf(0, 700, 300, 700, 300, 900))
        builder.setFullScreenIntent(mainPi, true)
      }
    }

    if (targetRoute == "/login") {
      val loginLabel = if (channelId == CHANNEL_ATTENTION && body.contains("CAPTCHA", ignoreCase = true)) {
        "Enter CAPTCHA"
      } else {
        "Login Now"
      }
      builder.addAction(0, loginLabel, mainPi)
    } else {
      val primaryLabel = if (channelId == CHANNEL_REMINDERS) "Open App" else "View Status"
      builder.addAction(0, primaryLabel, mainPi)
    }

    if (showRetryAction) {
      val retryIntent = Intent(this, DayEndAlarmReceiver::class.java).apply {
        action = DayEndAlarmScheduler.ACTION_RETRY_CONNECTION
      }
      val retryPi = PendingIntent.getBroadcast(
        this,
        7301,
        retryIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      builder.addAction(0, "Retry Connection", retryPi)
    }

    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(notifId, builder.build())
  }

  private fun showCompactOverlayIfGranted(title: String, body: String, targetRoute: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
      return
    }
    mainHandler.post {
      try {
        removeOverlaySafely()
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val dp = { v: Int -> TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt() }

        val card = LinearLayout(applicationContext).apply {
          orientation = LinearLayout.VERTICAL
          setPadding(dp(16), dp(14), dp(16), dp(14))
          background = GradientDrawable().apply {
            setColor(Color.parseColor("#162133"))
            setStroke(dp(2), Color.parseColor("#3B82F6"))
            cornerRadius = dp(16).toFloat()
          }
        }

        val titleView = TextView(applicationContext).apply {
          text = title
          setTextColor(Color.WHITE)
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
          setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        val bodyView = TextView(applicationContext).apply {
          text = body
          setTextColor(Color.parseColor("#CBD5E1"))
          setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
          setPadding(0, dp(6), 0, dp(12))
        }

        val btnRow = LinearLayout(applicationContext).apply {
          orientation = LinearLayout.HORIZONTAL
          gravity = Gravity.END
        }
        val dismissBtn = Button(applicationContext).apply {
          text = "Dismiss"
          setOnClickListener { removeOverlaySafely() }
        }
        val openBtn = Button(applicationContext).apply {
          text = if (targetRoute == "/login") "Login Now" else "Open App"
          setOnClickListener {
            removeOverlaySafely()
            val launch = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
              flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
              putExtra("target_route", targetRoute)
              putExtra("alert_urgent", true)
            }
            startActivity(launch)
          }
        }
        btnRow.addView(dismissBtn)
        btnRow.addView(openBtn)
        card.addView(titleView)
        card.addView(bodyView)
        card.addView(btnRow)

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_PHONE
        }
        val params = WindowManager.LayoutParams(
          WindowManager.LayoutParams.MATCH_PARENT,
          WindowManager.LayoutParams.WRAP_CONTENT,
          overlayType,
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
          PixelFormat.TRANSLUCENT
        ).apply {
          gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
          y = dp(48)
        }
        wm.addView(card, params)
        overlayView = card
        mainHandler.postDelayed({ removeOverlaySafely() }, 20_000L)
      } catch (_: Exception) {}
    }
  }

  private fun removeOverlaySafely() {
    val v = overlayView ?: return
    overlayView = null
    try {
      val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
      wm.removeViewImmediate(v)
    } catch (_: Exception) {}
  }

  private fun cleanupAndStop() {
    mainHandler.removeCallbacksAndMessages(null)
    removeOverlaySafely()
    try {
      CookieManager.getInstance().flush()
    } catch (_: Exception) {}
    try {
      webView?.stopLoading()
      webView?.destroy()
      webView = null
    } catch (_: Exception) {}
    try {
      if (wakeLock?.isHeld == true) wakeLock?.release()
    } catch (_: Exception) {}
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  override fun onDestroy() {
    if (ownsExecution) DayEndAlarmScheduler.releaseExecution(this, "native", false)
    removeOverlaySafely()
    super.onDestroy()
    ioExecutor.shutdownNow()
    try {
      if (wakeLock?.isHeld == true) wakeLock?.release()
    } catch (_: Exception) {}
  }

  private fun jsLoaderExpr(): String = """
    (function(){
      var jq=(window.jQuery&&typeof window.jQuery.active==='number')?window.jQuery.active:0;
      if(jq>0)return true;
      var lc=document.querySelector('div.loading-container');
      if(lc&&!lc.classList.contains('loading-inactive')){
        var lcs=window.getComputedStyle(lc);
        if(lcs.display!=='none'&&lcs.visibility!=='hidden'&&lcs.opacity!=='0')return true;
      }
      var rl=document.getElementById('resultLoading');
      if(rl){
        var rls=window.getComputedStyle(rl);
        if(rl.style.display!=='none'&&rls.display!=='none'&&rls.visibility!=='hidden')return true;
      }
      return false;
    })()
  """.trimIndent()

  private fun jsInspectNavigation(): String = """
    (function(){
      var vis=function(el){
        if(!el)return false;
        var s=window.getComputedStyle(el);
        if(s.display==='none'||s.visibility==='hidden')return false;
        var r=el.getBoundingClientRect();
        return !!(r.width||r.height);
      };
      var ready=document.readyState==='complete';
      var loaderActive=${jsLoaderExpr()};
      var u=document.querySelector('#UserName');
      var form=!!(u && vis(u));
      var signOut=document.querySelector('a[href="/Account/signout"]');
      var cap=document.querySelector('#Captcha, input[name="Captcha"]');
      var capImg=document.querySelector('#imgcapt');
      var capSrc=capImg?(capImg.currentSrc||capImg.src||''):'';
      var capSrcOk=!!(capSrc&&capSrc!=='about:blank'&&capSrc.indexOf('data:image/svg')!==0);
      var capReady=!!(ready&&capImg&&capImg.complete&&(capImg.naturalWidth||0)>0&&capSrcOk);
      var e=document.querySelector('.error-msg');
      var err=(e && vis(e))?(e.textContent||'').trim():'';
      var sw=document.querySelector('.sweet-alert.visible, .swal2-popup');
      var swText=(sw&&vis(sw))?((sw.textContent||'').replace(/\s+/g,' ').trim()):'';
      var multiLogin=/already\s+logged\s+in|active\s+session|another\s+(?:device|browser|session)|terminate\s+existing|continue\s+login/i.test(swText+' '+err);
      var bodyTxt=((document.body&&document.body.innerText)||'').slice(0,1000);
      var serverDown=/server\s+error\s+in\s+\x27\/\x27\s+application|service\s+unavailable|502\s+bad\s+gateway|503\s+service|504\s+gateway/i.test(document.title+' '+bodyTxt);
      var pathname=(window.location&&window.location.pathname)?window.location.pathname:'';
      var fasLi=document.querySelector('li[id="2"]');
      var fasVis=!!(fasLi && vis(fasLi));
      var deMenu=document.querySelector('li.wf-20040 a, li[id="20040"] a')||document.querySelector('a[href*="/FAS/DayEndDetails/DayEndDetails"]');
      var deVis=!!(deMenu && vis(deMenu));
      return JSON.stringify({
        ready:ready,
        loaderActive:loaderActive,
        pathname:pathname,
        hasForm:form,
        loggedIn:!!signOut&&!form,
        captchaReady:capReady,
        hiddenCaptcha:cap?(cap.value||'').trim():'',
        error:err,
        multiLogin:multiLogin,
        serverDown:serverDown,
        fasVisible:fasVis,
        dayEndMenuVisible:deVis
      });
    })()
  """.trimIndent()

  private fun jsConfirmMultipleLogin(): String = """
    (function(){
      var sw=document.querySelector('.sweet-alert.visible, .swal2-popup');
      if(!sw)return false;
      var txt=(sw.textContent||'').replace(/\s+/g,' ').trim();
      if(/already\s+logged\s+in|active\s+session|another\s+(?:device|browser|session)|terminate\s+existing|continue\s+login/i.test(txt)){
        var btn=sw.querySelector('button.confirm, .swal2-confirm');
        if(btn){btn.click();return true;}
      }
      return false;
    })()
  """.trimIndent()

  private fun jsClickFasModule(): String = """
    (function(){
      var li=document.querySelector('li[id="2"]');
      if(!li)return JSON.stringify({ok:false,error:'FAS module li[id="2"] not found'});
      var s=window.getComputedStyle(li);
      var r=li.getBoundingClientRect();
      if(s.display==='none'||s.visibility==='hidden'||(!r.width&&!r.height)){
        return JSON.stringify({ok:false,error:'FAS module li[id="2"] not visible'});
      }
      var target=li.querySelector('a[name="FAS"]')||li.querySelector('a')||li;
      target.click();
      return JSON.stringify({ok:true});
    })()
  """.trimIndent()

  private fun jsClickDayEndMenu(): String = """
    (function(){
      var vis=function(el){
        if(!el)return false;
        var s=window.getComputedStyle(el);
        if(s.display==='none'||s.visibility==='hidden')return false;
        var r=el.getBoundingClientRect();
        return !!(r.width||r.height);
      };
      var sel='li.wf-20040 a, li[id="20040"] a';
      var el=document.querySelector(sel);
      if(!el || !vis(el)){
        sel='a[href*="/FAS/DayEndDetails/DayEndDetails"]';
        el=document.querySelector(sel);
      }
      if(!el || !vis(el))return JSON.stringify({ok:false});
      var href=el.getAttribute('href')||'';
      el.click();
      return JSON.stringify({ok:true,selector:sel,href:href});
    })()
  """.trimIndent()

  private fun jsStepSetUser(u: String): String {
    val uq = JSONObject.quote(u)
    return """
      (function(){
        var el=document.querySelector('#UserName');
        if(!el)return false;
        try{el.focus();}catch(e){}
        el.value=$uq;
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
        el.dispatchEvent(new FocusEvent('blur',{bubbles:true}));
        try{el.blur();}catch(e){}
        return true;
      })()
    """.trimIndent()
  }

  private fun jsStepSetPassLangCaptcha(p: String, c: String): String {
    val pq = JSONObject.quote(p)
    val cq = JSONObject.quote(c)
    return """
      (function(){
        var setVal=function(sel,val){
          var el=document.querySelector(sel);
          if(!el)return;
          try{el.focus();}catch(e){}
          el.value=val;
          el.dispatchEvent(new Event('input',{bubbles:true}));
          el.dispatchEvent(new Event('change',{bubbles:true}));
          el.dispatchEvent(new FocusEvent('blur',{bubbles:true}));
        };
        setVal('input#Password[type="password"]',$pq);
        setVal('#Language','en-GB');
        if($cq)setVal('#ValidateCaptcha',$cq);
        return true;
      })()
    """.trimIndent()
  }

  private fun jsStepClickLogin(): String = """
    (function(){
      var btn=document.querySelector('button[value="Login"]');
      if(btn)btn.click();
      return !!btn;
    })()
  """.trimIndent()

  private fun jsExtractDayEnd(): String = """
    (function(){
      var u=document.querySelector('#UserName');
      if(u && window.getComputedStyle(u).display!=='none')return JSON.stringify({loginForm:true,ready:false});
      var dates=Array.from(document.querySelectorAll('input[name="DayEndDate"],#DayEndDate'));var d=dates.find(function(e){return e.getClientRects().length&&e.value;})||dates[0];
      var ob=document.querySelector('#txtcashOB');
      var rec=document.querySelector('#txtReceipts');
      var pay=document.querySelector('#txtPayments');
      var cl=document.querySelector('#txtClosingCashBalance');
      var loaderActive=${jsLoaderExpr()};
      if(!d||!ob||!cl||document.readyState!=='complete'||loaderActive){
        return JSON.stringify({loginForm:false,ready:false});
      }
      var num=function(el){if(!el)return null;var v=String(el.value==null?el.textContent:el.value).replace(/[,₹\s]/g,'');if(!v||!/^[-+]?\d+(?:\.\d+)?$/.test(v))return null;var n=Number(v);return isFinite(n)?n:null;};
      var obV=num(ob), recV=num(rec), payV=num(pay), clV=num(cl);
      var p1=num(document.querySelector('#PendingVouchers, #txtPendingVouchers, input[name=PendingVouchers]'));
      var p2=num(document.querySelector('#SalesPending'));
      var p3=num(document.querySelector('#PurchasePending'));
      var p4=num(document.querySelector('#SalesReturnPending'));
      var p5=num(document.querySelector('#PurchaseReturnPending'));
      var extraPend=[];
      Array.prototype.slice.call(document.querySelectorAll('input[id*="Pending"],input[name*="Pending"]')).forEach(function(el){
        var id=el.id||el.name||'';
        if(['PendingVouchers','txtPendingVouchers','SalesPending','PurchasePending','SalesReturnPending','PurchaseReturnPending'].indexOf(id)<0){
          var v=num(el);
          if(v===null||v!==0)extraPend.push(id||'pending');
        }
      });
      var denom=(document.querySelector('#isdenamination')||{}).value||'';
      var denomTot=num(document.querySelector('#objDenominationDTO_Total'));
      var byId=document.getElementById('btnexecuteprocess');
      var btns=Array.prototype.slice.call(document.querySelectorAll('[id="btnexecuteprocess"]'));
      var btn=(byId&&window.getComputedStyle(byId).display!=='none'&&window.getComputedStyle(byId).visibility!=='hidden')?byId:(btns.find(function(e){var s=window.getComputedStyle(e);return s.display!=='none'&&s.visibility!=='hidden';})||byId||btns[0]);
      var cs=btn?window.getComputedStyle(btn):null;
      var btnReady=!!(btn&&btn.getClientRects().length&&cs&&cs.display!=='none'&&cs.visibility!=='hidden'&&!btn.disabled&&!btn.hasAttribute('disabled')&&!btn.classList.contains('disabled')&&btn.getAttribute('aria-disabled')!=='true'&&cs.pointerEvents!=='none');
      var logout=document.querySelector('a[href="/Account/signout"]');
      var dd=logout&&logout.closest('li.userNameDropdown');var link=dd&&dd.querySelector('a.dropdown-toggle');
      var account=link?(link.textContent||'').replace(/\s/g,'').trim():'';
      var reason='';
      if(obV===null||recV===null||payV===null||clV===null)reason='Financial balances missing';
      else if(Math.abs((obV+recV-payV)-clV)>0.01)reason='Cash balance mismatch';
      else if([p1,p2,p3,p4,p5].some(function(x){return x===null||x!==0;})||extraPend.length>0)reason='Pending vouchers found';
      else if(String(denom).trim().toUpperCase()==='Y' && (denomTot===null || Math.abs(denomTot-clV)>0.01))reason='Denomination entry required';
      else if(document.querySelector('#note')&&document.querySelector('#note').getClientRects().length)reason=document.querySelector('#note').textContent.trim();
      else if(!btnReady)reason='Day End button disabled or hidden by ERP';
      var pSum=[p1,p2,p3,p4,p5].some(function(x){return x===null})?null:p1+p2+p3+p4+p5;
      var summary='OB='+obV+' Rec='+recV+' Pay='+payV+' Cl='+clV+' Pending='+pSum+' Denom='+(String(denom).trim()||'N')+'('+(denomTot===null?'':denomTot)+') Btn='+btnReady;
      return JSON.stringify({loginForm:false,ready:true,workingDate:(d.value||'').trim(),blockReason:reason,summary:summary,account:account,kind:btn&&/ExecuteDayEndProcessHangfire/i.test(btn.getAttribute('onclick')||'')?'hangfire':'normal'});
    })()
  """.trimIndent()

  private fun jsClickExecuteButton(): String = """
    (function(){
      var vis=function(el){
        if(!el)return false;
        var s=window.getComputedStyle(el);
        if(s.display==='none'||s.visibility==='hidden')return false;
        var r=el.getBoundingClientRect();
        return !!(r.width||r.height);
      };
      var byId=document.getElementById('btnexecuteprocess');
      var btns=Array.prototype.slice.call(document.querySelectorAll('[id="btnexecuteprocess"]'));
      var btn=(byId&&vis(byId))?byId:(btns.find(function(e){return vis(e);})||byId||btns[0]||null);
      if(!btn)return JSON.stringify({ok:false,error:'dayend_button_missing'});
      if(!vis(btn))return JSON.stringify({ok:false,error:'dayend_button_not_visible'});
      var cs=window.getComputedStyle(btn);
      if(btn.disabled||btn.hasAttribute('disabled')||btn.classList.contains('disabled')||btn.getAttribute('aria-disabled')==='true'||cs.pointerEvents==='none'){
        return JSON.stringify({ok:false,error:'dayend_button_disabled'});
      }
      try{btn.scrollIntoView({block:'center',inline:'center'});}catch(e){}
      if(btn===byId&&document.getElementById('btnexecuteprocess')){
        document.getElementById('btnexecuteprocess').click();
      }else{
        btn.click();
      }
      return JSON.stringify({ok:true});
    })()
  """.trimIndent()

  private fun jsInspectDialogs(): String = """
    (function(){
      var sw=document.querySelector('.sweet-alert.visible, .swal2-popup');
      var swVis=!!(sw&&sw.getClientRects().length&&window.getComputedStyle(sw).visibility!=='hidden');
      var swCancel=sw?sw.querySelector('button.cancel, .swal2-cancel'):null;
      var swBtn=sw&&sw.querySelector('button.confirm, .swal2-confirm');
      var txt=function(e){return ((e&&e.textContent)||'').replace(/\s+/g,' ').trim()};
      var swText=sw?[txt(sw.querySelector('h2,.swal2-title')),txt(sw.querySelector('p,.swal2-html-container,.swal2-content'))].filter(Boolean).join(' '):'';
      var mon=document.querySelector('#divdayendmonitor');
      var monVis=!!(mon&&(mon.classList.contains('in')||mon.classList.contains('show')||window.getComputedStyle(mon).display!=='none'));
      var monClose=document.querySelector('#btnclosefooter');
      var monStatus=document.querySelector('#btnstatus');
      var monLbl=document.querySelector('#lblcompletedmsg');
      var monTbl=document.querySelector('#tbldemonitor');
      var monTxt=((monLbl?monLbl.textContent:'')+' '+(monTbl?monTbl.textContent:'')).replace(/\s+/g,' ').trim();
      var monCloseVis=!!(monVis&&monClose&&monClose.getClientRects().length);
      var monStatusVis=!!(monVis&&monStatus&&monStatus.getClientRects().length);
      var monDone=monVis&&(monCloseVis&&!monStatusVis||/all\s+the\s+day\s+end\s+services\s+(is|are)\s+completed/i.test(monTxt));
      var monFail=monVis&&/\b(failed|error\s+occurred|exception|aborted)\b/i.test(monTxt);
      var hf=document.querySelector('#divDayEndDetails');
      var hfVis=!!(hf&&(hf.classList.contains('in')||hf.classList.contains('show')||window.getComputedStyle(hf).display!=='none'));
      var hfClose=document.querySelector('#btnclosefooterday');
      var hfCloseVis=!!(hfVis&&hfClose&&hfClose.getClientRects().length);
      return JSON.stringify({
        swVisible:swVis,
        swErrorIcon:!!(sw&&Array.from(sw.querySelectorAll(".sa-error,.swal2-error")).find(function(e){return e.getClientRects().length&&window.getComputedStyle(e).visibility!=='hidden'})),
        swHasCancel:!!(swCancel&&window.getComputedStyle(swCancel).display!=='none'),
        swText:swText,
        swButton:swBtn&&swBtn.getClientRects().length?txt(swBtn):"",
        monVisible:monVis,
        monCloseVisible:monCloseVis,
        monCompleted:monDone,
        monHasFailure:monFail,
        monStatusVisible:monStatusVis,
        monText:monTxt,
        hfVisible:hfVis,
        hfCloseVisible:hfCloseVis
      });
    })()
  """.trimIndent()

  private fun jsClickSweetAlertConfirm(expected: String, message: String): String = """
    (function(){
      var sw=document.querySelector('.sweet-alert.visible,.swal2-popup');
      if(!sw||!sw.getClientRects().length)return false;
      var b=sw.querySelector('button.confirm,.swal2-confirm');
      var txt=function(e){return ((e&&e.textContent)||'').replace(/\s+/g,' ').trim()};
      var msg=[txt(sw.querySelector('h2,.swal2-title')),txt(sw.querySelector('p,.swal2-html-container,.swal2-content'))].filter(Boolean).join(' ');
      if(!b||!b.getClientRects().length||txt(b).toLowerCase()!==${JSONObject.quote(expected.lowercase(Locale.US))}||msg!==${JSONObject.quote(message)})return false;
      b.click();return true;
    })()
  """.trimIndent()

  private fun jsInstallMonitor(): String = """
(function(){
 if(window.__pacsMonitor)return true;
 var m=window.__pacsMonitor={busy:false,last:null,sequence:0,kind:null};
 function kind(url){return /\/FAS\/DayEndMoniter\/GetMessages(?:\?|$)/i.test(url)?'normal':/\/FAS\/DayEndDetails\/GetMessagesDayEnd(?:\?|$)/i.test(url)?'hangfire':null}
 function parse(status,text,k){
   var r={sequence:++m.sequence,kind:k,ok:false,completed:false,showMessage:false,cams:false};
   if(status===401||status===403||/<(?:html|form)[\s>]/i.test(text)){r.error='session_expired';return r}
   if(status===0){r.error='network_interruption';return r}
   if(status<200||status>=300){r.error='HTTP '+status;return r}
   try{var a=JSON.parse(text);if(typeof a==='string')a=JSON.parse(a);
     if(!a||typeof a!=='object'||!('Messages' in a)||!('ShowMessage' in a))throw Error('shape');
     var valid=function(v){return [true,false,'True','False','true','false'].includes(v)};
     if(!valid(a.ShowMessage))throw Error('shape');
     var yes=function(v){return v===true||v==='True'||v==='true'};
     r.showMessage=yes(a.ShowMessage);r.cams=yes(a.CAMSReadyforAudit);
     if(k==='hangfire'){if(!['True','False',true,false].includes(a.Messages))throw Error('shape');r.completed=r.showMessage&&yes(a.Messages)}
     else{if(!a.Messages||typeof a.Messages!=='object')throw Error('shape');r.completed=Object.values(a.Messages).some(function(x){return x&&yes(x.IsDayEndCompleted)})}
     r.ok=true;return r;
   }catch(e){r.error='invalid_monitoring_response';return r}
 }
 m.parse=parse;
 var x=XMLHttpRequest.prototype,open=x.open,send=x.send;
 x.open=function(method,url){this.__pacsKind=String(method).toUpperCase()==='GET'?kind(String(url)):null;return open.apply(this,arguments)};
 x.send=function(){var self=this,k=self.__pacsKind;if(k){m.busy=true;m.kind=k;self.addEventListener('loadend',function(){try{m.last=parse(self.status,self.responseType==='json'?JSON.stringify(self.response):self.responseText,k)}catch(e){m.last={ok:false,error:'invalid_monitoring_response',sequence:++m.sequence}}m.busy=false},{once:true})}try{return send.apply(this,arguments)}catch(e){if(k){m.busy=false;m.last={ok:false,error:'network_interruption',sequence:++m.sequence}}throw e}};
 m.poll=function(k,date,click){
   if(m.busy)return false;
   if(window.jQuery&&window.jQuery.active>0)return false;
   var el=document.querySelector('#btnstatus');
   if(click&&k==='normal'&&el&&el.getClientRects().length&&window.getComputedStyle(el).visibility!=='hidden'){el.click();return true}
   var url=k==='hangfire'?'/FAS/DayEndDetails/GetMessagesDayEnd?Dayenddate='+encodeURIComponent(date):'/FAS/DayEndMoniter/GetMessages';
   m.busy=true;m.kind=k;
   fetch(url,{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}}).then(function(r){return r.text().then(function(t){m.last=parse(r.status,t,k)})}).catch(function(){m.last={ok:false,error:'network_interruption',sequence:++m.sequence}}).finally(function(){m.busy=false});
   return true
 };
 return true
})()

  """.trimIndent()
  private fun jsReadMonitor(): String = "(function(){var m=window.__pacsMonitor;return JSON.stringify(m?{busy:m.busy,last:m.last}:null)})()"
  private fun jsReadOnlyPoll(kind: String, date: String, click: Boolean): String =
    "(function(){return !!window.__pacsMonitor&&window.__pacsMonitor.poll(" + JSONObject.quote(kind) + "," + JSONObject.quote(date) + "," + click + ")})()"

  private fun jsCloseMonitor(kind: String): String = """
    (function(){
      var b=document.querySelector(${JSONObject.quote(if (kind == "hangfire") "#btnclosefooterday" else "#btnclosefooter")});
      if(!b||!b.getClientRects().length)return false;
      b.click();return true;
    })()
  """.trimIndent()

}
