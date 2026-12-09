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
