package com.pacsautomation.dayend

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
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
      AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED -> {
        DayEndAlarmScheduler.rescheduleFromPrefs(context)
      }
      DayEndAlarmScheduler.ACTION_DAILY_CHECK -> {
        DayEndAlarmScheduler.rescheduleFromPrefs(context)
        if (DayEndAlarmScheduler.getConfig(context)?.optBoolean("checkEnabled") == true) {
          startWorker(context, "daily_check")
        }
      }
      DayEndAlarmScheduler.ACTION_AUTO_DAY_END -> {
        DayEndAlarmScheduler.rescheduleFromPrefs(context)
        if (DayEndAlarmScheduler.getConfig(context)?.optBoolean("autoEnabled") != true) {
          return
        }
        val scheduledEpoch = intent.getLongExtra(DayEndAlarmScheduler.EXTRA_SCHEDULED_EPOCH, 0L)
        val scheduledIstDate = intent.getStringExtra(DayEndAlarmScheduler.EXTRA_SCHEDULED_IST_DATE) ?: ""
        val todayIst = DayEndAlarmScheduler.formatIstDate(System.currentTimeMillis())
        val delayedCrossDay = (scheduledIstDate.isNotEmpty() && scheduledIstDate != todayIst) ||
          (scheduledEpoch > 0L && (System.currentTimeMillis() - scheduledEpoch) > 4 * 3600_000L)
        if (delayedCrossDay) {
          // Do not blindly auto-submit Day End on a missed/cross-day delayed wake-up; verify status first.
          startWorker(context, "daily_check")
        } else {
          startWorker(context, "auto_dayend")
        }
      }
      DayEndAlarmScheduler.ACTION_RETRY_CONNECTION -> {
        startWorker(context, "retry_connection")
      }
    }
  }

  private fun startWorker(context: Context, mode: String) {
    try {
      val svcIntent = Intent(context, DayEndForegroundService::class.java).apply {
        putExtra(DayEndForegroundService.EXTRA_MODE, mode)
      }
      ContextCompat.startForegroundService(context, svcIntent)
    } catch (e: Exception) {
      DayEndAlarmScheduler.updateServiceStatus(
        context,
        "workmanager_fallback",
        "Fallback to WorkManager: " + (e.message ?: "ForegroundServiceStartNotAllowed")
      )
      DayEndAlarmScheduler.enqueueWorkManagerRetry(context, mode, requireNetwork = true)
    }
  }
}
