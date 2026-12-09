package com.pacsautomation.dayend

import android.app.ActivityManager
import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.Locale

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
  fun flushCookies(promise: Promise) {
    try {
      CookieManager.getInstance().flush()
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun getPermissionStatus(promise: Promise) {
    try {
      val notifOk = NotificationManagerCompat.from(reactCtx).areNotificationsEnabled()
      val lockScreenOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && notifOk) {
        val nm = reactCtx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val ch = nm.getNotificationChannel(DayEndForegroundService.CHANNEL_REMINDERS)
        ch == null || ch.lockscreenVisibility != android.app.Notification.VISIBILITY_SECRET
      } else {
        notifOk
      }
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
      val overlayOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        Settings.canDrawOverlays(reactCtx)
      } else {
        true
      }
      val bgRestricted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val am = reactCtx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        am.isBackgroundRestricted
      } else {
        false
      }
      val map = Arguments.createMap().apply {
        putBoolean("notificationsGranted", notifOk)
        putBoolean("lockScreenNotificationsAvailable", lockScreenOk)
        putBoolean("exactAlarmGranted", exactOk)
        putBoolean("batteryOptimizationIgnored", batteryOk)
        putBoolean("overlayGranted", overlayOk)
        putBoolean("backgroundRestricted", bgRestricted)
        putString("manufacturer", Build.MANUFACTURER ?: "Android")
        putInt("androidSdk", Build.VERSION.SDK_INT)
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
    } catch (_: Exception) {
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
  fun openOverlaySettings(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).apply {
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
  fun openAutostartOrBatterySettings(promise: Promise) {
    val mfg = (Build.MANUFACTURER ?: "").lowercase(Locale.US)
    val candidates = ArrayList<Intent>()
    if (mfg.contains("xiaomi") || mfg.contains("redmi") || mfg.contains("poco")) {
      candidates.add(Intent().setComponent(ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")))
    } else if (mfg.contains("oppo") || mfg.contains("realme")) {
      candidates.add(Intent().setComponent(ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")))
      candidates.add(Intent().setComponent(ComponentName("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity")))
    } else if (mfg.contains("vivo") || mfg.contains("iqoo")) {
      candidates.add(Intent().setComponent(ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager")))
      candidates.add(Intent().setComponent(ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity")))
    } else if (mfg.contains("infinix") || mfg.contains("tecno") || mfg.contains("itel") || mfg.contains("transsion")) {
      candidates.add(Intent().setComponent(ComponentName("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity")))
      candidates.add(Intent().setComponent(ComponentName("com.mediatek.duraspeed", "com.mediatek.duraspeed.MainActivity")))
    } else if (mfg.contains("samsung")) {
      candidates.add(Intent().setComponent(ComponentName("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity")))
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      candidates.add(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    }
    candidates.add(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
      data = Uri.parse("package:${reactCtx.packageName}")
    })

    for (cand in candidates) {
      try {
        cand.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (cand.resolveActivity(reactCtx.packageManager) != null) {
          reactCtx.startActivity(cand)
          promise.resolve(true)
          return
        }
      } catch (_: Exception) {}
    }
    promise.resolve(false)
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
  fun getBackgroundDiagnostics(promise: Promise) {
    promise.resolve(DayEndAlarmScheduler.getBackgroundDiagnostics(reactCtx))
  }

  @ReactMethod
  fun updateSessionDiagnostics(patchJson: String, promise: Promise) {
    try {
      val obj = org.json.JSONObject(patchJson)
      val sessionStatus = if (obj.has("erpSessionStatus") && !obj.isNull("erpSessionStatus")) obj.optString("erpSessionStatus") else null
      val captchaStatus = if (obj.has("captchaStatus") && !obj.isNull("captchaStatus")) obj.optString("captchaStatus") else null
      val serviceStatus = if (obj.has("serviceStatus") && !obj.isNull("serviceStatus")) obj.optString("serviceStatus") else null
      val lastError = if (obj.has("lastError")) (if (obj.isNull("lastError")) "" else obj.optString("lastError")) else null
      DayEndAlarmScheduler.updateSessionDiagnostics(reactCtx, sessionStatus, captchaStatus, lastError)
      if (!serviceStatus.isNullOrBlank()) {
        DayEndAlarmScheduler.updateServiceStatus(reactCtx, serviceStatus, lastError)
      }
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun sendTestNotification(promise: Promise) {
    try {
      DayEndForegroundService.ensureNotificationChannels(reactCtx)
      val launchIntent = (reactCtx.packageManager.getLaunchIntentForPackage(reactCtx.packageName) ?: Intent()).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        putExtra("target_route", "/settings")
      }
      val pi = PendingIntent.getActivity(
        reactCtx,
        7401,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      val notif = NotificationCompat.Builder(reactCtx, DayEndForegroundService.CHANNEL_REMINDERS)
        .setSmallIcon(reactCtx.applicationInfo.icon)
        .setContentTitle("PACS Day End Test Notification")
        .setContentText("Background & lock-screen notifications are active.")
        .setPriority(NotificationCompat.PRIORITY_HIGH)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setAutoCancel(true)
        .setContentIntent(pi)
        .addAction(0, "Open App", pi)
        .build()
      val nm = reactCtx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      nm.notify(7401, notif)
      promise.resolve(true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun consumeInitialNotificationRoute(promise: Promise) {
    promise.resolve(DayEndAlarmScheduler.consumeInitialNotificationRoute(reactCtx))
  }

  @ReactMethod
  fun getPendingBackgroundOperation(promise: Promise) {
    promise.resolve(DayEndAlarmScheduler.getPendingOperation(reactCtx))
  }

  @ReactMethod
  fun clearPendingBackgroundOperation(promise: Promise) {
    DayEndAlarmScheduler.clearPendingOperation(reactCtx)
    promise.resolve(true)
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
