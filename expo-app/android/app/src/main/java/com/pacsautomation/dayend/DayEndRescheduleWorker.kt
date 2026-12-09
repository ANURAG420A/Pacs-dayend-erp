package com.pacsautomation.dayend

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import androidx.work.Worker
import androidx.work.WorkerParameters

class DayEndRescheduleWorker(
  appContext: Context,
  params: WorkerParameters
) : Worker(appContext, params) {
  override fun doWork(): Result {
    DayEndAlarmScheduler.rescheduleFromPrefs(applicationContext)
    val rawMode = inputData.getString("mode") ?: "daily_check"
    val enqueuedAt = inputData.getLong("enqueuedAt", System.currentTimeMillis())
    val ageMs = System.currentTimeMillis() - enqueuedAt

    var effectiveMode = rawMode
    if (rawMode == "auto_dayend") {
      val autoEnabled = DayEndAlarmScheduler.getConfig(applicationContext)?.optBoolean("autoEnabled") == true
      if (!autoEnabled || ageMs > 4 * 3600_000L) {
        effectiveMode = "daily_check"
      }
    }

    return try {
      val svcIntent = Intent(applicationContext, DayEndForegroundService::class.java).apply {
        putExtra(DayEndForegroundService.EXTRA_MODE, effectiveMode)
      }
      ContextCompat.startForegroundService(applicationContext, svcIntent)
      Result.success()
    } catch (e: Exception) {
      DayEndAlarmScheduler.updateServiceStatus(
        applicationContext,
        "blocked_by_os",
        "Background service blocked by Android power policy: " + (e.message ?: "ForegroundServiceStartNotAllowed")
      )
      DayEndForegroundService.postStaticAttentionNotification(
        applicationContext,
        "Scheduled Check Delayed",
        "Android paused background execution. Tap to open PACS Day End.",
        "/dayend"
      )
      Result.failure()
    }
  }
}
