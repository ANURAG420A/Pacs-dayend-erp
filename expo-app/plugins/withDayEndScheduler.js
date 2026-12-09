const fs = require("fs");
const path = require("path");
const monitorRuntime = require("../src/erp/monitorRuntime.json");
const {
  withAndroidManifest,
  withMainApplication,
  withMainActivity,
  withDangerousMod,
} = require("expo/config-plugins");

function kotlinCrypto(pkg) {
  return `package ${pkg}

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object DayEndCrypto {
  private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
  private const val KEY_ALIAS = "PacsDayEndCredKey"
  private const val PREFS_NAME = "pacs_dayend_secure"
  private const val KEY_IV = "iv"
  private const val KEY_CIPHER = "cipher"

  private fun getOrCreateKey(): SecretKey {
    val ks = KeyStore.getInstance(KEYSTORE_PROVIDER)
    ks.load(null)
    val existing = ks.getKey(KEY_ALIAS, null) as? SecretKey
    if (existing != null) return existing

    val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
    val spec = KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    gen.init(spec)
    return gen.generateKey()
  }

  fun saveCredentials(context: Context, username: String, password: String) {
    val payload = JSONObject()
      .put("username", username)
      .put("password", password)
      .toString()
      .toByteArray(Charsets.UTF_8)

    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
    val iv = cipher.iv
    val encrypted = cipher.doFinal(payload)

    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
      .putString(KEY_CIPHER, Base64.encodeToString(encrypted, Base64.NO_WRAP))
      .apply()
  }

  fun getCredentials(context: Context): Pair<String, String>? {
    return try {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val ivB64 = prefs.getString(KEY_IV, null) ?: return null
      val cipherB64 = prefs.getString(KEY_CIPHER, null) ?: return null
      val iv = Base64.decode(ivB64, Base64.NO_WRAP)
      val encrypted = Base64.decode(cipherB64, Base64.NO_WRAP)

      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
      val plain = String(cipher.doFinal(encrypted), Charsets.UTF_8)
      val json = JSONObject(plain)
      val user = json.optString("username", "").trim()
      val pass = json.optString("password", "")
      if (user.isEmpty() || pass.isEmpty()) null else Pair(user, pass)
    } catch (_: Exception) {
      null
    }
  }

  fun clearCredentials(context: Context) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .clear()
      .apply()
  }
}
`;
}

function kotlinScheduler(pkg) {
  return `package ${pkg}

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONObject
import java.util.Calendar

object DayEndAlarmScheduler {
  const val PREFS_NAME = "pacs_dayend_scheduler"
  const val KEY_CONFIG = "config_json"
  const val KEY_LAST_RUN = "last_run_json"
  const val KEY_PENDING_ALERT = "pending_alert_json"

  const val ACTION_DAILY_CHECK = "${pkg}.ACTION_DAILY_CHECK"
  const val ACTION_AUTO_DAY_END = "${pkg}.ACTION_AUTO_DAY_END"

  private const val REQ_DAILY_CHECK = 4101
  private const val REQ_AUTO_DAY_END = 4102

  private var executionOwner: String? = null
  private const val KEY_EXECUTION = "dayend_execution"
  @Synchronized fun pendingExecution(context: Context): JSONObject? {
    val value = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString(KEY_EXECUTION, null) ?: return null
    return JSONObject(value)
  }
  @Synchronized fun acquireExecution(context: Context, owner: String, date: String, kind: String, account: String): JSONObject? {
    if (executionOwner != null) return null
    val pending = pendingExecution(context)
    if (account.isBlank() || (pending?.optBoolean("submitted") == true && !pending.optString("account").equals(account, true))) return null
    val record = if (pending?.optBoolean("submitted") == true) pending else JSONObject()
      .put("date", date).put("kind", kind).put("account", account.lowercase()).put("submitted", false).put("state", "WAITING_FOR_CONFIRMATION")
    if (!context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString(KEY_EXECUTION, record.toString()).commit()) return null
    executionOwner = owner
    return record
  }
  @Synchronized fun markSubmitted(context: Context, owner: String): Boolean {
    if (executionOwner != owner) return false
    val record = pendingExecution(context) ?: return false
    if (record.optBoolean("submitted")) return false
    record.put("submitted", true).put("state", "SUBMITTING")
    return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString(KEY_EXECUTION, record.toString()).commit()
  }
  @Synchronized fun recordExecutionPhase(context: Context, owner: String, phase: String): Boolean {
    if (executionOwner != owner) return false
    val record = pendingExecution(context) ?: return false
    record.put("state", phase)
    return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().putString(KEY_EXECUTION, record.toString()).commit()
  }
  @Synchronized fun releaseExecution(context: Context, owner: String, verified: Boolean): Boolean {
    if (executionOwner != owner) return false
    val pending = pendingExecution(context)
    val edit = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
    if (verified || pending?.optBoolean("submitted") != true) edit.remove(KEY_EXECUTION)
    else edit.putString(KEY_EXECUTION, pending!!.put("state", "VERIFICATION_PENDING").toString())
    val saved = edit.commit()
    executionOwner = null
    return saved
  }

  fun saveConfigAndSchedule(context: Context, configJson: String) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_CONFIG, configJson)
      .apply()
    rescheduleFromPrefs(context)
  }

  fun getConfig(context: Context): JSONObject? {
    val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_CONFIG, null) ?: return null
    return try {
      JSONObject(raw)
    } catch (_: Exception) {
      null
    }
  }

  fun saveLastRun(context: Context, json: JSONObject) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_LAST_RUN, json.toString())
      .apply()
  }

  fun getLastRun(context: Context): String? {
    return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_LAST_RUN, null)
  }

  fun savePendingAlert(context: Context, json: JSONObject) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_PENDING_ALERT, json.toString())
      .apply()
  }

  fun consumePendingAlert(context: Context): String? {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_PENDING_ALERT, null)
    if (raw != null) {
      prefs.edit().remove(KEY_PENDING_ALERT).apply()
    }
    return raw
  }

  fun rescheduleFromPrefs(context: Context) {
    val cfg = getConfig(context)
    if (cfg == null) {
      cancelAlarm(context, ACTION_DAILY_CHECK, REQ_DAILY_CHECK)
      cancelAlarm(context, ACTION_AUTO_DAY_END, REQ_AUTO_DAY_END)
      return
    }

    if (cfg.optBoolean("checkEnabled", false)) {
      val h = cfg.optInt("checkHour", 20)
      val m = cfg.optInt("checkMinute", 0)
      scheduleExactDaily(context, ACTION_DAILY_CHECK, REQ_DAILY_CHECK, h, m)
    } else {
      cancelAlarm(context, ACTION_DAILY_CHECK, REQ_DAILY_CHECK)
    }

    if (cfg.optBoolean("autoEnabled", false)) {
      val h = cfg.optInt("autoHour", 22)
      val m = cfg.optInt("autoMinute", 0)
      scheduleExactDaily(context, ACTION_AUTO_DAY_END, REQ_AUTO_DAY_END, h, m)
    } else {
      cancelAlarm(context, ACTION_AUTO_DAY_END, REQ_AUTO_DAY_END)
    }
  }

  private fun scheduleExactDaily(
    context: Context,
    action: String,
    requestCode: Int,
    hour: Int,
    minute: Int
  ) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent = Intent(context, DayEndAlarmReceiver::class.java).apply {
      this.action = action
    }
    val pi = PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val cal = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, hour.coerceIn(0, 23))
      set(Calendar.MINUTE, minute.coerceIn(0, 59))
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
      if (timeInMillis <= System.currentTimeMillis() + 1500L) {
        add(Calendar.DAY_OF_YEAR, 1)
      }
    }

    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (am.canScheduleExactAlarms()) {
          am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        } else {
          am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
        }
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
      } else {
        am.setExact(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
      }
    } catch (_: SecurityException) {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.timeInMillis, pi)
    }
  }

  private fun cancelAlarm(context: Context, action: String, requestCode: Int) {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent = Intent(context, DayEndAlarmReceiver::class.java).apply {
      this.action = action
    }
    val pi = PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    )
    if (pi != null) {
      am.cancel(pi)
      pi.cancel()
    }
  }
}
`;
}

function kotlinReceiver(pkg) {
  return `package ${pkg}

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class DayEndAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED -> {
        DayEndAlarmScheduler.rescheduleFromPrefs(context)
      }
      DayEndAlarmScheduler.ACTION_DAILY_CHECK -> {
        DayEndAlarmScheduler.rescheduleFromPrefs(context)
        startWorker(context, "daily_check")
      }
      DayEndAlarmScheduler.ACTION_AUTO_DAY_END -> {
        DayEndAlarmScheduler.rescheduleFromPrefs(context)
        startWorker(context, "auto_dayend")
      }
    }
  }

  private fun startWorker(context: Context, mode: String) {
    val svcIntent = Intent(context, DayEndForegroundService::class.java).apply {
      putExtra(DayEndForegroundService.EXTRA_MODE, mode)
    }
    ContextCompat.startForegroundService(context, svcIntent)
  }
}
`;
}

function kotlinForegroundService(pkg) {
  return `package ${pkg}

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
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
    private const val CHANNEL_BG = "pacs_scheduler_bg"
    private const val CHANNEL_STATUS = "pacs_dayend_status"
    private const val CHANNEL_URGENT = "pacs_dayend_urgent"
    private const val NOTIF_ID_BG = 7001
    private const val NOTIF_ID_STATUS = 7002
    private const val NOTIF_ID_URGENT = 7003
    private const val HOMEPAGE_URL = "https://mp.uniteerp.in/"
    private const val OVERALL_TIMEOUT_MS = 900_000L
    private const val MAX_LOGIN_ATTEMPTS = 2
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
  private var phase = Phase.DONE
  private var mode = "daily_check"
  private var username = ""
  private var password = ""
  private var originalWorkingDate = ""
  private var startedAtMs = 0L
  private var phaseEnteredMs = 0L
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
  private val stepLogs = ArrayList<String>()

  private fun logStep(msg: String) {
    val elapsedSec = if (startedAtMs > 0L) (System.currentTimeMillis() - startedAtMs) / 1000L else 0L
    val line = "[" + java.time.Instant.now().toString() + "] [\${elapsedSec}s] \$msg"
    Log.i(LOG_TAG, line)
    if (stepLogs.size >= 80) {
      stepLogs.removeAt(0)
    }
    stepLogs.add(line)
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
    logStep(state + ": " + reason)
    logStep("\${next.name}: \$reason")
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (phase != Phase.DONE && !finished) return START_NOT_STICKY
    mode = intent?.getStringExtra(EXTRA_MODE) ?: "daily_check"
    if (mode == "auto_dayend" && DayEndAlarmScheduler.getConfig(this)?.optBoolean("autoEnabled") != true) mode = "daily_check"
    createNotificationChannels()

    val bgNotif = buildBgNotification(mode)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIF_ID_BG, bgNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(NOTIF_ID_BG, bgNotif)
    }

    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "${pkg}:DayEndWorker").apply {
      setReferenceCounted(false)
      acquire(32 * 60 * 1000L)
    }

    startedAtMs = System.currentTimeMillis()
    phaseEnteredMs = startedAtMs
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
    stepLogs.clear()
    phase = Phase.WAIT_LOGIN_OR_DASH
    logStep("Service started in mode=\$mode")

    val creds = DayEndCrypto.getCredentials(this)
    if (creds == null) {
      logStep("Missing encrypted credentials")
      finishWithAlert(
        outcome = "no_credentials",
        workingDate = null,
        kind = "failed",
        title = "Saved Password Required",
        body = "Auto login cannot run because ERP username/password are not saved in Settings."
      )
      return START_NOT_STICKY
    }

    username = creds.first
    password = creds.second
    logStep("Loaded encrypted credentials for \$username; checking Firebase subscription")

    ioExecutor.execute {
      val allowed = checkSubscriptionFailClosed(username)
      mainHandler.post {
        if (!allowed) {
          logStep("Subscription check denied (fail-closed) for \$username")
          finishWithAlert(
            outcome = "subscription_inactive",
            workingDate = null,
            kind = "failed",
            title = "Subscription Inactive",
            body = "Username \$username is not active in your subscription allowlist."
          )
        } else {
          logStep("Firebase subscription active and unexpired for \$username")
          startHeadlessWebView()
        }
      }
    }

    return START_NOT_STICKY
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
      val urlStr = "https://firestore.googleapis.com/v1/projects/\${URLEncoder.encode(projectId, "UTF-8")}" +
        "/databases/\${URLEncoder.encode(dbId, "UTF-8")}" +
        "/documents/subscriptions/\${URLEncoder.encode(key, "UTF-8")}?key=\${URLEncoder.encode(apiKey, "UTF-8")}"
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
        if (!Regex("^\\\\d{4}-\\\\d{2}-\\\\d{2}$").matches(exp)) return false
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
    wv.settings.userAgentString = wv.settings.userAgentString + " PacsDayEndScheduler/1.0"
    val cm = CookieManager.getInstance()
    cm.setAcceptCookie(true)
    cm.setAcceptThirdPartyCookies(wv, true)

    wv.webViewClient = object : WebViewClient() {
      override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        if (!url.isNullOrEmpty()) {
          logStep("ERP page loaded: " + url.substringBefore("?").take(110))
        }
      }
    }

    transitionTo(Phase.WAIT_LOGIN_OR_DASH, "Opening homepage \$HOMEPAGE_URL")
    wv.loadUrl(HOMEPAGE_URL)
    scheduleTick()
  }

  private fun restartFromHomepage(reason: String) {
    val wv = webView ?: return
    if (loginAttempts >= MAX_LOGIN_ATTEMPTS) {
      logStep("Restart aborted; max login attempts (\$MAX_LOGIN_ATTEMPTS) reached: \$reason")
      val outOutcome = if (executeClicked) "uncertain" else "failed"
      val outKind = if (executeClicked) "uncertain" else "failed"
      val outTitle = if (executeClicked) "Verification Interrupted" else "Maximum Login Attempts Reached"
      val outBody = if (executeClicked) {
        "Day End was triggered, then session expired and could not re-authenticate within \$MAX_LOGIN_ATTEMPTS attempts. Verify ERP before retrying."
      } else {
        "Stopped after \$MAX_LOGIN_ATTEMPTS login attempts (\$reason)."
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
    transitionTo(Phase.WAIT_LOGIN_OR_DASH, "Restarting from homepage: \$reason")
    wv.loadUrl(HOMEPAGE_URL)
    scheduleTick()
  }

  private fun isCredentialError(err: String): Boolean {
    val l = err.lowercase(Locale.US)
    return l.contains("invalid username") || l.contains("invalid password") ||
      l.contains("incorrect password") || l.contains("wrong password") ||
      l.contains("locked") || l.contains("blocked")
  }

  private fun scheduleTick() {
    if (finished) return
    mainHandler.postDelayed({ runTick() }, 850L)
  }

  private fun runTick() {
    if (finished) return
    if (System.currentTimeMillis() - startedAtMs > (DayEndAlarmScheduler.getConfig(this)?.optLong("monitoringTimeoutMs", OVERALL_TIMEOUT_MS) ?: OVERALL_TIMEOUT_MS).coerceIn(60_000L, 1_800_000L)) {
      if (executeClicked && !timeoutVerificationStarted) {
        timeoutVerificationStarted = true
        verifyingAfterExecution = true
        startedAtMs = System.currentTimeMillis() - (DayEndAlarmScheduler.getConfig(this)?.optLong("monitoringTimeoutMs", OVERALL_TIMEOUT_MS) ?: OVERALL_TIMEOUT_MS).coerceIn(60_000L, 1_800_000L) + 60_000L
        restartFromHomepage("Monitoring timed out; performing final verification without resubmission")
        return
      }
      logStep("Overall 15-minute timeout reached in phase \${phase.name}")
      finishWithAlert(
        outcome = if (executeClicked) "uncertain" else "failed",
        workingDate = originalWorkingDate.ifEmpty { null },
        kind = if (executeClicked) "uncertain" else "failed",
        title = if (executeClicked) "Day End Verification Uncertain" else "ERP Connection Timeout",
        body = if (executeClicked) {
          "Day End was triggered, but verification did not complete within 15 minutes. Check ERP before retrying."
        } else {
          "Scheduled ERP check timed out after 15 minutes at step \${phase.name}."
        }
      )
      return
    }

    val wv = webView ?: return
    if (evalInFlight) {
      scheduleTick()
      return
    }

    when (phase) {
      Phase.WAIT_LOGIN_OR_DASH -> evalJs(wv, jsInspectNavigation()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        if (!obj.optBoolean("ready", false) || obj.optBoolean("loaderActive", false)) {
          scheduleTick()
          return@evalJs
        }

        val loggedIn = obj.optBoolean("loggedIn", false)
        val pathname = obj.optString("pathname", "").lowercase(Locale.US)
        val fasVis = obj.optBoolean("fasVisible", false)

        if (loggedIn && (pathname.contains("/workflow") || fasVis)) {
          transitionTo(Phase.WAIT_DASHBOARD, "Active ERP session detected at \$pathname")
          scheduleTick()
          return@evalJs
        }

        if (obj.optBoolean("hasForm", false)) {
          if (loginAttempts >= MAX_LOGIN_ATTEMPTS) {
            logStep("Blocked extra login attempt beyond \$MAX_LOGIN_ATTEMPTS")
            finishWithAlert(
              outcome = if (executeClicked) "uncertain" else "failed",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = if (executeClicked) "uncertain" else "failed",
              title = "Maximum Login Attempts Reached",
              body = "Auto-login stopped after \$MAX_LOGIN_ATTEMPTS attempts to protect your ERP account."
            )
            return@evalJs
          }
          val captcha = obj.optString("hiddenCaptcha", "").trim()
          if (captcha.isEmpty()) {
            logStep("Hidden #Captcha field empty on login page")
            finishWithAlert(
              outcome = if (executeClicked) "uncertain" else "failed",
              workingDate = originalWorkingDate.ifEmpty { null },
              kind = if (executeClicked) "uncertain" else "failed",
              title = "Auto-Login Unavailable",
              body = "ERP login page did not expose hidden #Captcha field."
            )
            return@evalJs
          }
          logStep("Login attempt \${loginAttempts + 1}/\$MAX_LOGIN_ATTEMPTS: filling #UserName")
          evalJs(wv, jsStepSetUser(username)) {
            transitionTo(Phase.WAIT_LOGIN_USER_SETTLE, "Username entered, waiting for WaitLoader")
            scheduleTick()
          }
          return@evalJs
        }

        if (System.currentTimeMillis() - phaseEnteredMs > 30_000L) {
          finishWithAlert(
            outcome = if (executeClicked) "uncertain" else "failed",
            workingDate = originalWorkingDate.ifEmpty { null },
            kind = if (executeClicked) "uncertain" else "failed",
            title = "ERP Homepage Not Ready",
            body = "Could not detect ERP login form or dashboard at \$pathname."
          )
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
        val captcha = obj.optString("hiddenCaptcha", "").trim()
        evalJs(wv, jsStepSetPassLangCaptcha(password, captcha)) {
          transitionTo(Phase.WAIT_LOGIN_PASS_SETTLE, "Password, Language & #Captcha filled, waiting for WaitLoader")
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
        logStep("Submitting ERP Login button (attempt \$loginAttempts/\$MAX_LOGIN_ATTEMPTS)")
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
          transitionTo(Phase.WAIT_DASHBOARD, "Waiting for dashboard /WorkFlow/Index")
          scheduleTick()
        }
      }

      Phase.WAIT_DASHBOARD -> evalJs(wv, jsInspectNavigation()) { res ->
        val obj = parseObj(res) ?: run { scheduleTick(); return@evalJs }
        val err = obj.optString("error", "").trim()
        if (err.isNotEmpty()) {
          logStep("ERP login error observed: \$err")
          if (!isCredentialError(err) && loginAttempts < MAX_LOGIN_ATTEMPTS) {
            restartFromHomepage("Retrying login after error: \$err")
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
          logStep("Dashboard ready at \$pathname and li[id=\\\"2\\\"] visible; clicking FAS module")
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
            transitionTo(Phase.WAIT_FAS_MENU, "Clicked li[id=\\\"2\\\"], waiting for FAS navigation menu")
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
            body = "Dashboard /WorkFlow/Index or FAS module li[id=2] did not finish loading (path: \$pathname)."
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
          logStep("FAS menu ready; clicking Day End navigation menu")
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
            val href = clickObj.optString("href", "")
            val sel = clickObj.optString("selector", "")
            logStep("Clicked Day End menu (\$sel -> \$href)")
            if (verifyingAfterExecution) {
              transitionTo(Phase.WAIT_VERIFY_AFTER_DAYEND, "Loading Day End page for verification")
            } else {
              transitionTo(Phase.WAIT_DAYEND_READY, "Loading Day End page controls")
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
        logStep("Day End data ready: date=\$dateIso \$summary")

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
                "ERP login, FAS, Day End page and native service OK. Data: " + (if (reason.isEmpty()) "ready" else reason) +
                "; monitoring: " + (if (monitor.optBoolean("ok")) "available" else monitor.optString("error")) + ". No transaction submitted.")
            }
          }
          return@evalJs
        }
        if (mode == "auto_dayend") {
          val record = DayEndAlarmScheduler.acquireExecution(this, "native", dateIso, executionKind, username)
          if (record == null) { finishQuiet("blocked", dateIso, "Day End Locked", "Another execution owns the lock."); return@evalJs }
          ownsExecution = true
          originalWorkingDate = record.optString("date")
          executionKind = record.optString("kind", "normal")
          if (record.optBoolean("submitted")) {
            executeClicked = true
            if (dateIso > originalWorkingDate) {
              finishQuiet("auto_success", dateIso, "Auto Day End Successful", "Previously submitted Day End verified. New ERP date: " + dateIso)
              return@evalJs
            }
            if (dateIso != originalWorkingDate) {
              finishWithAlert("uncertain", dateIso, "uncertain", "Verification pending", "ERP working date changed unexpectedly.")
              return@evalJs
            }
            processStarted = true
            evalJs(wv, jsInstallMonitor()) {
              transitionTo(Phase.MONITOR_PROGRESS, "Resuming persisted submission without replay")
              scheduleTick()
            }
            return@evalJs
          }
        }

        val today = todayIstIso()
        if (dateIso > today) {
          logStep("Working date \$dateIso > today \$today -> already completed")
          finishQuiet(
            outcome = "already_done",
            workingDate = dateIso,
            title = "Day End Already Completed",
            body = "Today's Day End is already done. ERP Working Date is \$dateIso."
          )
          return@evalJs
        }

        if (mode == "daily_check") {
          logStep("Daily Check detected pending Day End for \$dateIso")
          finishWithAlert(
            outcome = "pending_alert",
            workingDate = dateIso,
            kind = "pending",
            title = "Day End Pending for Today!",
            body = "ERP Working Date is still \$dateIso. Please run Day End now."
          )
          return@evalJs
        }

        // mode == "auto_dayend"
        val blockReason = obj.optString("blockReason", "").trim()
        if (blockReason.isNotEmpty()) {
          logStep("Auto Day End blocked by validation: \$blockReason")
          finishWithAlert(
            outcome = "blocked",
            workingDate = dateIso,
            kind = "failed",
            title = "Auto Day End Blocked",
            body = "Cannot run Auto Day End for \$dateIso: \$blockReason"
          )
          return@evalJs
        }

        originalWorkingDate = dateIso
        DayEndAlarmScheduler.recordExecutionPhase(this, "native", "READY")
        logStep("All validations passed for \$dateIso; clicking btnexecuteprocess")
        evalJs(wv, jsInstallMonitor()) { evalJs(wv, jsClickExecuteButton()) { clickRaw ->
          val clickObj = parseObj(clickRaw)
          if (clickObj == null || !clickObj.optBoolean("ok", false)) {
            val errCode = clickObj?.optString("error", "Day End button unavailable") ?: "Day End button unavailable"
            logStep("btnexecuteprocess click rejected: \$errCode")
            finishWithAlert(
              outcome = "failed",
              workingDate = dateIso,
              kind = "failed",
              title = "Auto Day End Failed",
              body = errCode
            )
          } else {
            executeClicked = true
            transitionTo(Phase.WAIT_CONFIRM, "Clicked btnexecuteprocess; waiting for ERP confirmation modal")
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
          val hasCancel = obj.optBoolean("swHasCancel", false)
          val text = obj.optString("swText", "")
          logStep("Confirmation dialog visible: \$text")
          if (isErrorDialog(text) || obj.optBoolean("swErrorIcon")) {
            finishWithAlert("failed", originalWorkingDate, "failed", "Auto Day End Rejected", text)
            return@evalJs
          }
          val dateMatch = Regex("""\\b(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{4})\\b""").find(text)?.value
          val expectedConfirm = text.contains("are you sure you want to perform day end", ignoreCase = true) &&
            dateMatch != null && normalizeDateIso(dateMatch) == originalWorkingDate && obj.optString("swButton").equals("Yes", true)
          if (!expectedConfirm) {
            finishWithAlert("failed", originalWorkingDate, "failed", "Unexpected Confirmation Dialog", text)
            return@evalJs
          }
          if (!DayEndAlarmScheduler.markSubmitted(this, "native")) {
            finishWithAlert("failed", originalWorkingDate, "failed", "Execution state unavailable", "No confirmation sent")
            return@evalJs
          }
          evalJs(wv, jsClickSweetAlertConfirm("Yes", text)) { clicked ->
            if (clicked != "true") {
              finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Verification pending", "Confirmation click unverified")
            } else {
              transitionTo(Phase.PROCESS_STARTED, "Day End submitted; waiting for informational OK popup")
              scheduleTick()
            }
          }
          return@evalJs
        }
        if (obj.optBoolean("monVisible", false) || obj.optBoolean("hfVisible", false)) {
          finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Unexpected monitor", "No verified confirmation; no further submission")
          return@evalJs
        }
        if (System.currentTimeMillis() - phaseEnteredMs > 25_000L) {
          finishWithAlert(
            outcome = "uncertain",
            workingDate = originalWorkingDate,
            kind = "uncertain",
            title = "Auto Day End Status Uncertain",
            body = "Day End button was clicked, but ERP confirmation/monitor did not appear. Verify ERP before retrying."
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
          logStep("Server response received: " + text)
          if (isErrorDialog(text) || obj.optBoolean("swErrorIcon")) {
            finishWithAlert("failed", originalWorkingDate, "failed", "ERP Error", text)
            return@evalJs
          }
          if (!obj.optString("swButton").equals("OK", true) || obj.optBoolean("swHasCancel")) {
            finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Unexpected ERP dialog", text)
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
              if (phase == Phase.PROCESS_STARTED) transitionTo(Phase.MONITOR_PROGRESS, "Process started popup dismissed with OK")
            }
            scheduleTick()
          }
          return@evalJs
        }
        if (obj.optBoolean("monHasFailure")) {
          finishWithAlert("failed", originalWorkingDate, "failed", "ERP Error", obj.optString("monText"))
          return@evalJs
        }
        evalJs(wv, jsReadMonitor()) { raw ->
          val monitor = parseObj(raw)
          val last = monitor?.optJSONObject("last")
          if (last != null && last.optInt("sequence") != lastResponseSequence) {
            lastResponseSequence = last.optInt("sequence")
            if (!last.optBoolean("ok")) {
              val err = last.optString("error")
              logStep("Monitoring response: " + err)
              if (err == "session_expired") {
                verifyingAfterExecution = true
                restartFromHomepage("Monitoring session expired")
                return@evalJs
              }
            } else {
              logStep("Monitoring in progress; ShowMessage=" + last.optBoolean("showMessage") + "; CAMS=" + last.optBoolean("cams"))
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
            logStep("ERP completion detected")
            evalJs(wv, jsCloseMonitor(executionKind)) {
              verifyingAfterExecution = true
              reloadStartedAtMs = System.currentTimeMillis()
              transitionTo(Phase.WAIT_LOGIN_OR_DASH, "Close handled; verifying working date")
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
                body = "Auto Day End finished, but Day End page did not reload via FAS menu within timeout."
              )
              return@evalJs
            }
            scheduleTick()
            return@evalJs
          }
          val newDate = normalizeDateIso(obj.optString("workingDate", ""))
          logStep("Post-execution workingDate=\$newDate (previous=\$originalWorkingDate)")
          if (newDate == null) {
            finishWithAlert(
              outcome = "uncertain",
              workingDate = originalWorkingDate,
              kind = "uncertain",
              title = "Date Verification Failed",
              body = "Auto Day End finished, but working date could not be read after navigation reload."
            )
            return@evalJs
          }
          if (!obj.optString("account").equals(username, true)) {
            finishWithAlert("uncertain", originalWorkingDate, "uncertain", "Verification pending", "ERP account mismatch")
            return@evalJs
          }
          if (newDate > originalWorkingDate) {
            finishQuiet(
              outcome = "auto_success",
              workingDate = newDate,
              title = "Auto Day End Successful",
              body = "Day End completed and verified. New ERP Working Date: \$newDate."
            )
          } else if (!serverCompleted && executeClicked && newDate == originalWorkingDate && !timeoutVerificationStarted) {
            verifyingAfterExecution = false
            processStarted = true
            evalJs(wv, jsInstallMonitor()) {
              transitionTo(Phase.MONITOR_PROGRESS, "Date unchanged after reconnect; resuming monitoring without submission")
              scheduleTick()
            }
          } else if (++verificationAttempts < 3) {
            restartFromHomepage("Date unchanged; retrying verification only")
          } else {
            finishWithAlert(
              outcome = "uncertain",
              workingDate = newDate,
              kind = "uncertain",
              title = "Auto Day End Not Verified",
              body = if (serverCompleted) "Day End completed — date verification pending. Working date: \$newDate." else "Day End submission status uncertain; date verification pending. Working date: \$newDate."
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
    return if (raw.startsWith("\\"") && raw.endsWith("\\"")) {
      try {
        JSONObject("{\\"v\\":\$raw}").getString("v")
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
    saveLastRunRecord(outcome, workingDate, body)
    postStatusNotification(title, body)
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
    saveLastRunRecord(outcome, workingDate, body)
    DayEndAlarmScheduler.savePendingAlert(
      this,
      JSONObject()
        .put("kind", kind)
        .put("title", title)
        .put("body", body)
        .put("vibrate", true)
        .put("timestamp", System.currentTimeMillis())
    )
    triggerDirectVibration()
    postUrgentNotification(title, body)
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

  private fun createNotificationChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    val bgChannel = NotificationChannel(
      CHANNEL_BG,
      "Background ERP Scheduler",
      NotificationManager.IMPORTANCE_LOW
    )
    val statusChannel = NotificationChannel(
      CHANNEL_STATUS,
      "Day End Status Updates",
      NotificationManager.IMPORTANCE_DEFAULT
    )
    val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    val urgentChannel = NotificationChannel(
      CHANNEL_URGENT,
      "Day End Urgent Alerts",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 700, 300, 700, 300, 900)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setBypassDnd(true)
      setSound(
        alarmUri,
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
    }
    nm.createNotificationChannel(bgChannel)
    nm.createNotificationChannel(statusChannel)
    nm.createNotificationChannel(urgentChannel)
  }

  private fun buildBgNotification(mode: String): Notification {
    val label = if (mode == "auto_dayend") {
      "Running scheduled Auto Day End..."
    } else {
      "Checking live ERP Day End status..."
    }
    return NotificationCompat.Builder(this, CHANNEL_BG)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("PACS Day End")
      .setContentText(label)
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .build()
  }

  private fun postStatusNotification(title: String, body: String) {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val pi = PendingIntent.getActivity(
      this,
      7101,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notif = NotificationCompat.Builder(this, CHANNEL_STATUS)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setAutoCancel(true)
      .setContentIntent(pi)
      .build()
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(NOTIF_ID_STATUS, notif)
  }

  private fun postUrgentNotification(title: String, body: String) {
    val launchIntent = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra("alert_urgent", true)
    }
    val pi = PendingIntent.getActivity(
      this,
      7102,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notif = NotificationCompat.Builder(this, CHANNEL_URGENT)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setVibrate(longArrayOf(0, 700, 300, 700, 300, 900))
      .setFullScreenIntent(pi, true)
      .setContentIntent(pi)
      .setAutoCancel(true)
      .build()
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(NOTIF_ID_URGENT, notif)
  }

  private fun cleanupAndStop() {
    mainHandler.removeCallbacksAndMessages(null)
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
      var loaderActive=\${jsLoaderExpr()};
      var u=document.querySelector('#UserName');
      var form=!!(u && vis(u));
      var signOut=document.querySelector('a[href="/Account/signout"]');
      var cap=document.querySelector('#Captcha, input[name="Captcha"]');
      var e=document.querySelector('.error-msg');
      var err=(e && vis(e))?(e.textContent||'').trim():'';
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
        loggedIn:!!signOut,
        hiddenCaptcha:cap?(cap.value||'').trim():'',
        error:err,
        fasVisible:fasVis,
        dayEndMenuVisible:deVis
      });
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
      var loaderActive=\${jsLoaderExpr()};
      if(!d||!ob||!cl||document.readyState!=='complete'||loaderActive){
        return JSON.stringify({loginForm:false,ready:false});
      }
      var num=function(el){if(!el)return null;var v=String(el.value==null?el.textContent:el.value).replace(/[,₹\\s]/g,'');if(!v||!/^[-+]?\\d+(?:\\.\\d+)?$/.test(v))return null;var n=Number(v);return isFinite(n)?n:null;};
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
      var account=link?(link.textContent||'').replace(/\\s/g,'').trim():'';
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
      var txt=function(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()};
      var swText=sw?[txt(sw.querySelector('h2,.swal2-title')),txt(sw.querySelector('p,.swal2-html-container,.swal2-content'))].filter(Boolean).join(' '):'';
      var mon=document.querySelector('#divdayendmonitor');
      var monVis=!!(mon&&(mon.classList.contains('in')||mon.classList.contains('show')||window.getComputedStyle(mon).display!=='none'));
      var monClose=document.querySelector('#btnclosefooter');
      var monStatus=document.querySelector('#btnstatus');
      var monLbl=document.querySelector('#lblcompletedmsg');
      var monTbl=document.querySelector('#tbldemonitor');
      var monTxt=((monLbl?monLbl.textContent:'')+' '+(monTbl?monTbl.textContent:'')).replace(/\\s+/g,' ').trim();
      var monCloseVis=!!(monVis&&monClose&&monClose.getClientRects().length);
      var monStatusVis=!!(monVis&&monStatus&&monStatus.getClientRects().length);
      var monDone=monVis&&(monCloseVis&&!monStatusVis||/all\\s+the\\s+day\\s+end\\s+services\\s+(is|are)\\s+completed/i.test(monTxt));
      var monFail=monVis&&/\\b(failed|error\\s+occurred|exception|aborted)\\b/i.test(monTxt);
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
      var txt=function(e){return ((e&&e.textContent)||'').replace(/\\s+/g,' ').trim()};
      var msg=[txt(sw.querySelector('h2,.swal2-title')),txt(sw.querySelector('p,.swal2-html-container,.swal2-content'))].filter(Boolean).join(' ');
      if(!b||!b.getClientRects().length||txt(b).toLowerCase()!==\${JSONObject.quote(expected.lowercase(Locale.US))}||msg!==\${JSONObject.quote(message)})return false;
      b.click();return true;
    })()
  """.trimIndent()

  private fun jsInstallMonitor(): String = """
${monitorRuntime.install}
  """.trimIndent()
  private fun jsReadMonitor(): String = "(function(){var m=window.__pacsMonitor;return JSON.stringify(m?{busy:m.busy,last:m.last}:null)})()"
  private fun jsReadOnlyPoll(kind: String, date: String, click: Boolean): String =
    "(function(){return !!window.__pacsMonitor&&window.__pacsMonitor.poll(" + JSONObject.quote(kind) + "," + JSONObject.quote(date) + "," + click + ")})()"

  private fun jsCloseMonitor(kind: String): String = """
    (function(){
      var b=document.querySelector(\${JSONObject.quote(if (kind == "hangfire") "#btnclosefooterday" else "#btnclosefooter")});
      if(!b||!b.getClientRects().length)return false;
      b.click();return true;
    })()
  """.trimIndent()

}
`;
}

function kotlinModule(pkg) {
  return `package ${pkg}

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class DayEndSchedulerModule(private val reactCtx: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactCtx) {

  override fun getName(): String = "DayEndScheduler"

  @ReactMethod
  fun acquireExecution(date: String, kind: String, account: String, promise: Promise) {
    try { promise.resolve(DayEndAlarmScheduler.acquireExecution(reactCtx, "manual", date, kind, account)?.toString()) }
    catch (e: Exception) { promise.reject("ERR_EXECUTION_LOCK", e) }
  }
  @ReactMethod
  fun getPendingExecution(promise: Promise) {
    try { promise.resolve(DayEndAlarmScheduler.pendingExecution(reactCtx)?.toString()) }
    catch (e: Exception) { promise.reject("ERR_EXECUTION_LOCK", e) }
  }
  @ReactMethod
  fun markExecutionSubmitted(promise: Promise) {
    try { promise.resolve(DayEndAlarmScheduler.markSubmitted(reactCtx, "manual")) }
    catch (e: Exception) { promise.reject("ERR_EXECUTION_LOCK", e) }
  }
  @ReactMethod
  fun recordExecutionPhase(phase: String, promise: Promise) {
    try { promise.resolve(DayEndAlarmScheduler.recordExecutionPhase(reactCtx, "manual", phase)) }
    catch (e: Exception) { promise.reject("ERR_EXECUTION_LOCK", e) }
  }
  @ReactMethod
  fun releaseExecution(verified: Boolean, promise: Promise) {
    try { promise.resolve(DayEndAlarmScheduler.releaseExecution(reactCtx, "manual", verified)) }
    catch (e: Exception) { promise.reject("ERR_EXECUTION_LOCK", e) }
  }

  @ReactMethod
  fun saveSchedule(configJson: String, promise: Promise) {
    try {
      DayEndAlarmScheduler.saveConfigAndSchedule(reactCtx, configJson)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERR_SCHEDULE", e)
    }
  }

  @ReactMethod
  fun saveCredentials(username: String, password: String, promise: Promise) {
    try {
      DayEndCrypto.saveCredentials(reactCtx, username, password)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERR_CRED_SAVE", e)
    }
  }

  @ReactMethod
  fun clearCredentials(promise: Promise) {
    try {
      DayEndCrypto.clearCredentials(reactCtx)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERR_CRED_CLEAR", e)
    }
  }

  @ReactMethod
  fun getPermissionStatus(promise: Promise) {
    try {
      val notifOk = NotificationManagerCompat.from(reactCtx).areNotificationsEnabled()
      val exactOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (reactCtx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).canScheduleExactAlarms()
      } else {
        true
      }
      val pm = reactCtx.getSystemService(Context.POWER_SERVICE) as PowerManager
      val batteryOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        pm.isIgnoringBatteryOptimizations(reactCtx.packageName)
      } else {
        true
      }
      val map = Arguments.createMap().apply {
        putBoolean("notificationsGranted", notifOk)
        putBoolean("exactAlarmGranted", exactOk)
        putBoolean("batteryOptimizationIgnored", batteryOk)
      }
      promise.resolve(map)
    } catch (e: Exception) {
      promise.reject("ERR_PERMS", e)
    }
  }

  @ReactMethod
  fun openExactAlarmSettings(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
          data = Uri.parse("package:\${reactCtx.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactCtx.startActivity(intent)
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun requestIgnoreBatteryOptimization(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
          data = Uri.parse("package:\${reactCtx.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactCtx.startActivity(intent)
      }
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun openAppSettings(promise: Promise) {
    try {
      val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = Uri.parse("package:\${reactCtx.packageName}")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactCtx.startActivity(intent)
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun getLastRunState(promise: Promise) {
    promise.resolve(DayEndAlarmScheduler.getLastRun(reactCtx))
  }

  @ReactMethod
  fun consumePendingAlert(promise: Promise) {
    promise.resolve(DayEndAlarmScheduler.consumePendingAlert(reactCtx))
  }

  @ReactMethod
  fun triggerTestRun(mode: String, promise: Promise) {
    try {
      val svcIntent = Intent(reactCtx, DayEndForegroundService::class.java).apply {
        putExtra(DayEndForegroundService.EXTRA_MODE, if (mode == "auto_dayend") "test_dayend" else mode)
      }
      ContextCompat.startForegroundService(reactCtx, svcIntent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERR_TEST_RUN", e)
    }
  }
}
`;
}

function kotlinPackage(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class DayEndSchedulerPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(DayEndSchedulerModule(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`;
}

const withDayEndScheduler = (config) => {
  const pkg = config.android?.package || "com.pacsautomation.dayend";

  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    const neededPerms = [
      "android.permission.SCHEDULE_EXACT_ALARM",
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
      "android.permission.WAKE_LOCK",
      "android.permission.VIBRATE",
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.RECEIVE_BOOT_COMPLETED",
      "android.permission.USE_FULL_SCREEN_INTENT",
      "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
    ];
    for (const perm of neededPerms) {
      const exists = manifest["uses-permission"].some(
        (p) => p.$ && p.$["android:name"] === perm
      );
      if (!exists) {
        manifest["uses-permission"].push({ $: { "android:name": perm } });
      }
    }

    const app = manifest.application?.[0];
    if (app) {
      app.receiver = app.receiver || [];
      const receiverName = ".DayEndAlarmReceiver";
      if (!app.receiver.some((r) => r.$?.["android:name"] === receiverName)) {
        app.receiver.push({
          $: {
            "android:name": receiverName,
            "android:enabled": "true",
            "android:exported": "false",
          },
          "intent-filter": [
            {
              action: [
                { $: { "android:name": "android.intent.action.BOOT_COMPLETED" } },
                { $: { "android:name": "android.intent.action.MY_PACKAGE_REPLACED" } },
                { $: { "android:name": "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" } },
              ],
            },
          ],
        });
      }

      app.service = app.service || [];
      const serviceName = ".DayEndForegroundService";
      if (!app.service.some((s) => s.$?.["android:name"] === serviceName)) {
        app.service.push({
          $: {
            "android:name": serviceName,
            "android:enabled": "true",
            "android:exported": "false",
            "android:foregroundServiceType": "dataSync",
          },
        });
      }
    }
    return cfg;
  });

  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes("DayEndSchedulerPackage()")) {
      contents = contents.replace(
        "packages.apply {",
        "packages.apply {\n              add(DayEndSchedulerPackage())"
      );
      if (!contents.includes("DayEndSchedulerPackage()")) {
        contents = contents.replace(
          "PackageList(this).packages",
          "PackageList(this).packages.apply { add(DayEndSchedulerPackage()) }"
        );
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withMainActivity(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes("setShowWhenLocked(true)")) {
      const importLine = "import android.os.Build";
      if (!contents.includes(importLine)) {
        contents = contents.replace("import android.os.Bundle", "import android.os.Build\nimport android.os.Bundle");
      }
      const wakeSnippet = `
    if (intent?.getBooleanExtra("alert_urgent", false) == true) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
      }
    }`;
      if (contents.includes("super.onCreate(null)")) {
        contents = contents.replace("super.onCreate(null)", `super.onCreate(null)${wakeSnippet}`);
      } else if (contents.includes("super.onCreate(savedInstanceState)")) {
        contents = contents.replace("super.onCreate(savedInstanceState)", `super.onCreate(savedInstanceState)${wakeSnippet}`);
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const javaRoot = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "java",
        ...pkg.split(".")
      );
      fs.mkdirSync(javaRoot, { recursive: true });
      fs.writeFileSync(path.join(javaRoot, "DayEndCrypto.kt"), kotlinCrypto(pkg));
      fs.writeFileSync(path.join(javaRoot, "DayEndAlarmScheduler.kt"), kotlinScheduler(pkg));
      fs.writeFileSync(path.join(javaRoot, "DayEndAlarmReceiver.kt"), kotlinReceiver(pkg));
      fs.writeFileSync(path.join(javaRoot, "DayEndForegroundService.kt"), kotlinForegroundService(pkg));
      fs.writeFileSync(path.join(javaRoot, "DayEndSchedulerModule.kt"), kotlinModule(pkg));
      fs.writeFileSync(path.join(javaRoot, "DayEndSchedulerPackage.kt"), kotlinPackage(pkg));
      return cfg;
    },
  ]);

  return config;
};

module.exports = withDayEndScheduler;
