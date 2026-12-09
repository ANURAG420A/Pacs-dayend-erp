package com.pacsautomation.dayend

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

  const val ACTION_DAILY_CHECK = "com.pacsautomation.dayend.ACTION_DAILY_CHECK"
  const val ACTION_AUTO_DAY_END = "com.pacsautomation.dayend.ACTION_AUTO_DAY_END"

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
