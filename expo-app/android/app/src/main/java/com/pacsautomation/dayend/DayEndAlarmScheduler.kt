package com.pacsautomation.dayend

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

object DayEndAlarmScheduler {
  const val PREFS_NAME = "pacs_dayend_scheduler"
  const val KEY_CONFIG = "config_json"
  const val KEY_LAST_RUN = "last_run_json"
  const val KEY_LAST_DAILY_CHECK = "last_daily_check_json"
  const val KEY_LAST_AUTO_DAYEND = "last_auto_dayend_json"
  const val KEY_PENDING_ALERT = "pending_alert_json"
  const val KEY_PENDING_OP = "pending_background_op_json"
  const val KEY_INITIAL_ROUTE = "initial_notification_route"
  const val KEY_DIAG_SESSION = "diag_erp_session_status"
  const val KEY_DIAG_CAPTCHA = "diag_captcha_status"
  const val KEY_DIAG_SERVICE = "diag_service_status"
  const val KEY_DIAG_ERROR = "diag_last_error"
  const val KEY_NEXT_CHECK_AT = "next_daily_check_at"
  const val KEY_NEXT_AUTO_AT = "next_auto_dayend_at"
  const val KEY_COMPLETED_WORKING_DATE = "completed_working_date"

  const val ACTION_DAILY_CHECK = "com.pacsautomation.dayend.ACTION_DAILY_CHECK"
  const val ACTION_AUTO_DAY_END = "com.pacsautomation.dayend.ACTION_AUTO_DAY_END"
  const val ACTION_RETRY_CONNECTION = "com.pacsautomation.dayend.ACTION_RETRY_CONNECTION"

  const val EXTRA_SCHEDULED_EPOCH = "scheduled_epoch_ms"
  const val EXTRA_SCHEDULED_IST_DATE = "scheduled_ist_date"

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

  fun recordCompletedWorkingDate(context: Context, workingDate: String) {
    if (workingDate.isBlank()) return
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_COMPLETED_WORKING_DATE, workingDate.trim())
      .apply()
  }

  fun isWorkingDateAlreadyCompleted(context: Context, workingDate: String): Boolean {
    if (workingDate.isBlank()) return false
    val recorded = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_COMPLETED_WORKING_DATE, "") ?: ""
    return recorded.isNotEmpty() && recorded == workingDate.trim()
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
    val mode = json.optString("mode", "")
    val edit = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
    edit.putString(KEY_LAST_RUN, json.toString())
    if (mode == "daily_check") {
      edit.putString(KEY_LAST_DAILY_CHECK, json.toString())
    } else if (mode == "auto_dayend") {
      edit.putString(KEY_LAST_AUTO_DAYEND, json.toString())
    }
    val outcome = json.optString("outcome", "")
    val msg = json.optString("message", "")
    if (outcome == "failed" || outcome == "uncertain" || outcome == "blocked" || outcome == "captcha_required" || outcome == "login_required") {
      edit.putString(KEY_DIAG_ERROR, msg.take(240))
    } else if (outcome == "auto_success" || outcome == "already_done" || outcome == "test_ready" || outcome == "diag_ok") {
      edit.remove(KEY_DIAG_ERROR)
    }
    edit.apply()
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

  fun savePendingOperation(context: Context, mode: String, reason: String) {
    val payload = JSONObject()
      .put("mode", mode)
      .put("reason", reason)
      .put("timestamp", System.currentTimeMillis())
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putString(KEY_PENDING_OP, payload.toString())
      .apply()
  }

  fun getPendingOperation(context: Context): String? {
    return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_PENDING_OP, null)
  }

  fun clearPendingOperation(context: Context) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .remove(KEY_PENDING_OP)
      .apply()
  }

  fun setInitialNotificationRoute(context: Context, route: String?) {
    val edit = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
    if (route.isNullOrBlank()) edit.remove(KEY_INITIAL_ROUTE)
    else edit.putString(KEY_INITIAL_ROUTE, route)
    edit.apply()
  }

  fun consumeInitialNotificationRoute(context: Context): String? {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val route = prefs.getString(KEY_INITIAL_ROUTE, null)
    if (route != null) {
      prefs.edit().remove(KEY_INITIAL_ROUTE).apply()
    }
    return route
  }

  fun updateSessionDiagnostics(
    context: Context,
    sessionStatus: String?,
    captchaStatus: String?,
    lastError: String?
  ) {
    val edit = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
    if (!sessionStatus.isNullOrBlank()) edit.putString(KEY_DIAG_SESSION, sessionStatus)
    if (!captchaStatus.isNullOrBlank()) edit.putString(KEY_DIAG_CAPTCHA, captchaStatus)
    if (lastError != null) {
      if (lastError.isBlank()) edit.remove(KEY_DIAG_ERROR)
      else edit.putString(KEY_DIAG_ERROR, lastError.take(240))
    }
    edit.apply()
  }

  fun updateServiceStatus(context: Context, status: String, lastError: String? = null) {
    val edit = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
    edit.putString(KEY_DIAG_SERVICE, status)
    if (lastError != null) {
      if (lastError.isBlank()) edit.remove(KEY_DIAG_ERROR)
      else edit.putString(KEY_DIAG_ERROR, lastError.take(240))
    }
    edit.apply()
  }

  fun getBackgroundDiagnostics(context: Context): String {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val nextCheck = prefs.getLong(KEY_NEXT_CHECK_AT, 0L)
    val nextAuto = prefs.getLong(KEY_NEXT_AUTO_AT, 0L)
    val lastCheckRaw = prefs.getString(KEY_LAST_DAILY_CHECK, null)
    val lastAutoRaw = prefs.getString(KEY_LAST_AUTO_DAYEND, null)
    val pendingRaw = prefs.getString(KEY_PENDING_OP, null)

    val out = JSONObject()
      .put("erpSessionStatus", prefs.getString(KEY_DIAG_SESSION, "unknown"))
      .put("captchaStatus", prefs.getString(KEY_DIAG_CAPTCHA, "unknown"))
      .put("serviceStatus", prefs.getString(KEY_DIAG_SERVICE, "idle"))
      .put("lastError", prefs.getString(KEY_DIAG_ERROR, null) ?: JSONObject.NULL)
      .put("nextDailyCheckAt", if (nextCheck > 0L) nextCheck else JSONObject.NULL)
      .put("nextAutoDayEndAt", if (nextAuto > 0L) nextAuto else JSONObject.NULL)
      .put("manufacturer", Build.MANUFACTURER ?: "Android")
      .put("androidSdk", Build.VERSION.SDK_INT)

    out.put("lastDailyCheck", try { if (lastCheckRaw != null) JSONObject(lastCheckRaw) else JSONObject.NULL } catch (_: Exception) { JSONObject.NULL })
    out.put("lastAutoDayEnd", try { if (lastAutoRaw != null) JSONObject(lastAutoRaw) else JSONObject.NULL } catch (_: Exception) { JSONObject.NULL })
    out.put("pendingOperation", try { if (pendingRaw != null) JSONObject(pendingRaw) else JSONObject.NULL } catch (_: Exception) { JSONObject.NULL })
    return out.toString()
  }

  fun formatIstDate(epochMs: Long): String {
    val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    sdf.timeZone = TimeZone.getTimeZone("Asia/Kolkata")
    return sdf.format(Date(epochMs))
  }

  fun rescheduleFromPrefs(context: Context) {
    val cfg = getConfig(context)
    val prefsEdit = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
    if (cfg == null) {
      cancelAlarm(context, ACTION_DAILY_CHECK, REQ_DAILY_CHECK)
      cancelAlarm(context, ACTION_AUTO_DAY_END, REQ_AUTO_DAY_END)
      prefsEdit.remove(KEY_NEXT_CHECK_AT).remove(KEY_NEXT_AUTO_AT).apply()
      return
    }

    if (cfg.optBoolean("checkEnabled", false)) {
      val h = cfg.optInt("checkHour", 20)
      val m = cfg.optInt("checkMinute", 0)
      val nextMs = scheduleExactDaily(context, ACTION_DAILY_CHECK, REQ_DAILY_CHECK, h, m)
      prefsEdit.putLong(KEY_NEXT_CHECK_AT, nextMs)
    } else {
      cancelAlarm(context, ACTION_DAILY_CHECK, REQ_DAILY_CHECK)
      prefsEdit.remove(KEY_NEXT_CHECK_AT)
    }

    if (cfg.optBoolean("autoEnabled", false)) {
      val h = cfg.optInt("autoHour", 22)
      val m = cfg.optInt("autoMinute", 0)
      val nextMs = scheduleExactDaily(context, ACTION_AUTO_DAY_END, REQ_AUTO_DAY_END, h, m)
      prefsEdit.putLong(KEY_NEXT_AUTO_AT, nextMs)
    } else {
      cancelAlarm(context, ACTION_AUTO_DAY_END, REQ_AUTO_DAY_END)
      prefsEdit.remove(KEY_NEXT_AUTO_AT)
    }
    prefsEdit.apply()
  }

  fun enqueueWorkManagerRetry(context: Context, mode: String, requireNetwork: Boolean) {
    try {
      val safeMode = if (mode == "auto_dayend") "auto_dayend" else if (mode == "retry_connection") "retry_connection" else "daily_check"
      val constraintsBuilder = Constraints.Builder()
      if (requireNetwork) {
        constraintsBuilder.setRequiredNetworkType(NetworkType.CONNECTED)
      }
      val data = Data.Builder()
        .putString("mode", safeMode)
        .putLong("enqueuedAt", System.currentTimeMillis())
        .build()
      val reqBuilder = OneTimeWorkRequestBuilder<DayEndRescheduleWorker>()
        .setConstraints(constraintsBuilder.build())
        .setInputData(data)
      if (!requireNetwork) {
        reqBuilder.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
      }
      WorkManager.getInstance(context).enqueueUniqueWork(
        "pacs_dayend_worker_$safeMode",
        ExistingWorkPolicy.REPLACE,
        reqBuilder.build()
      )
      updateServiceStatus(context, if (requireNetwork) "waiting_for_network" else "workmanager_queued")
    } catch (_: Exception) {}
  }

  private fun scheduleExactDaily(
    context: Context,
    action: String,
    requestCode: Int,
    hour: Int,
    minute: Int
  ): Long {
    val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val cal = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, hour.coerceIn(0, 23))
      set(Calendar.MINUTE, minute.coerceIn(0, 59))
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
      if (timeInMillis <= System.currentTimeMillis() + 1500L) {
        add(Calendar.DAY_OF_YEAR, 1)
      }
    }
    val triggerAt = cal.timeInMillis
    val istDate = formatIstDate(triggerAt)

    val intent = Intent(context, DayEndAlarmReceiver::class.java).apply {
      this.action = action
      putExtra(EXTRA_SCHEDULED_EPOCH, triggerAt)
      putExtra(EXTRA_SCHEDULED_IST_DATE, istDate)
    }
    val pi = PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        if (am.canScheduleExactAlarms()) {
          am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        } else {
          am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        }
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
      } else {
        am.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pi)
      }
    } catch (_: SecurityException) {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
    }
    return triggerAt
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
