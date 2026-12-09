package com.pacsautomation.dayend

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
          data = Uri.parse("package:${reactCtx.packageName}")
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
          data = Uri.parse("package:${reactCtx.packageName}")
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
        data = Uri.parse("package:${reactCtx.packageName}")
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
