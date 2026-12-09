"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SCHEDULER_CONFIG = void 0;
exports.formatTime12h = formatTime12h;
exports.isDayEndDoneForToday = isDayEndDoneForToday;
exports.computeNextAlarmTimestamp = computeNextAlarmTimestamp;
exports.getOemBatteryGuidance = getOemBatteryGuidance;
exports.DEFAULT_SCHEDULER_CONFIG = {
    checkEnabled: false,
    checkHour: 20, // 8:00 PM
    checkMinute: 0,
    autoEnabled: false,
    autoHour: 22, // 10:00 PM
    autoMinute: 0,
    autoFillHiddenCaptcha: true,
    autoLoginOnStart: false,
    monitoringTimeoutMs: 900000,
};
function formatTime12h(hour24, minute) {
    const h = ((hour24 % 24) + 24) % 24;
    const m = Math.max(0, Math.min(59, minute));
    const suffix = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}
function isDayEndDoneForToday(erpWorkingDateIso, todayIso) {
    if (!erpWorkingDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(erpWorkingDateIso)) {
        return "unknown";
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
        return "unknown";
    }
    // Future ERP working date (e.g. tomorrow = today + 1) means today's Day End is already finished.
    if (erpWorkingDateIso > todayIso) {
        return "done";
    }
    return "pending";
}
function computeNextAlarmTimestamp(hour24, minute, nowMs = Date.now()) {
    const target = new Date(nowMs);
    target.setHours(hour24, minute, 0, 0);
    if (target.getTime() <= nowMs + 1000) {
        target.setDate(target.getDate() + 1);
    }
    return target.getTime();
}
function getOemBatteryGuidance(manufacturerRaw) {
    const m = (manufacturerRaw || "").trim().toLowerCase();
    if (m.includes("infinix") || m.includes("tecno") || m.includes("itel")) {
        return {
            vendor: "Infinix / XOS",
            stepsEn: "Phone Master > Auto-start Management > Allow PACS Day End. Also Settings > Battery > Battery Optimization > Don't optimize, and lock the app in Recents.",
            stepsHi: "Phone Master > Auto-start Management में PACS Day End चालू करें। साथ ही Settings > Battery > Battery Optimization में Unrestricted चुनें और Recents में ऐप लॉक करें।",
        };
    }
    if (m.includes("motorola") || m.includes("moto")) {
        return {
            vendor: "Motorola",
            stepsEn: "Settings > Apps > PACS Day End > App battery usage > Unrestricted. Also turn off Adaptive Battery restrictions if alarms are delayed.",
            stepsHi: "Settings > Apps > PACS Day End > App battery usage में Unrestricted चुनें। यदि अलार्म देर से आए तो Adaptive Battery प्रतिबंध बंद करें।",
        };
    }
    if (m.includes("xiaomi") || m.includes("redmi") || m.includes("poco")) {
        return {
            vendor: "Xiaomi / MIUI / HyperOS",
            stepsEn: "Security app > Permissions > Autostart > Enable PACS Day End. Also App Info > Battery saver > No restrictions, and enable Show on Lock screen.",
            stepsHi: "Security ऐप > Permissions > Autostart में PACS Day End चालू करें। App Info > Battery saver में No restrictions चुनें और Show on Lock screen अनुमति दें।",
        };
    }
    if (m.includes("samsung")) {
        return {
            vendor: "Samsung / One UI",
            stepsEn: "Settings > Apps > PACS Day End > Battery > Unrestricted. Also Device care > Battery > Background usage limits > Add to Never auto sleeping apps.",
            stepsHi: "Settings > Apps > PACS Day End > Battery में Unrestricted चुनें और Never auto sleeping apps में जोड़ें।",
        };
    }
    if (m.includes("vivo") || m.includes("iqoo")) {
        return {
            vendor: "Vivo / iQOO",
            stepsEn: "iManager > App manager > Autostart > Allow PACS Day End. Also Settings > Battery > Background power consumption management > High background power usage.",
            stepsHi: "iManager > App manager > Autostart में PACS Day End चालू करें और Battery में High background power usage चुनें।",
        };
    }
    if (m.includes("oppo")) {
        return {
            vendor: "Oppo / ColorOS",
            stepsEn: "Settings > Apps > App management > PACS Day End > Battery usage > Allow background activity & Allow auto-launch.",
            stepsHi: "Settings > Apps > PACS Day End > Battery usage में Allow background activity और Allow auto-launch चालू करें।",
        };
    }
    if (m.includes("realme")) {
        return {
            vendor: "Realme / Realme UI",
            stepsEn: "Settings > App management > PACS Day End > Battery usage > Allow background activity & Auto-launch. Disable Sleep Standby Optimization.",
            stepsHi: "Settings > App management > PACS Day End > Battery usage में Allow background activity और Auto-launch चालू करें।",
        };
    }
    return {
        vendor: manufacturerRaw?.trim() || "Android",
        stepsEn: "Allow Unrestricted Battery usage, Exact Alarms, Notifications, and keep the app out of sleeping apps lists. Do not force-stop the app.",
        stepsHi: "Unrestricted Battery, Exact Alarms और Notifications की अनुमति दें और ऐप को Force Stop न करें।",
    };
}
