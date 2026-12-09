"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeSubscriptionUsername = normalizeSubscriptionUsername;
exports.isValidSubscriptionKey = isValidSubscriptionKey;
exports.getTodayIsoIst = getTodayIsoIst;
exports.isSubscriptionRecordActive = isSubscriptionRecordActive;
exports.parseFirestoreSubscriptionDoc = parseFirestoreSubscriptionDoc;
exports.IsUserActive = IsUserActive;
const firebaseConfig_1 = require("../firebaseConfig");
const USERNAME_KEY_RE = /^[a-z0-9._@-]{2,64}$/;
function normalizeSubscriptionUsername(username) {
    return username.trim().toLowerCase();
}
function isValidSubscriptionKey(key) {
    return USERNAME_KEY_RE.test(key);
}
function getTodayIsoIst(now = new Date()) {
    try {
        const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).formatToParts(now);
        const y = parts.find((p) => p.type === "year")?.value;
        const m = parts.find((p) => p.type === "month")?.value;
        const d = parts.find((p) => p.type === "day")?.value;
        if (y && m && d)
            return `${y}-${m}-${d}`;
    }
    catch { }
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}
function isSubscriptionRecordActive(record, todayIso = getTodayIsoIst()) {
    if (!record || record.active !== true)
        return false;
    const exp = (record.expiresAt ?? "").trim();
    if (exp) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(exp))
            return false;
        if (todayIso > exp)
            return false;
    }
    return true;
}
function parseFirestoreSubscriptionDoc(payload) {
    if (!payload || typeof payload !== "object")
        return null;
    const fields = payload.fields;
    if (!fields || typeof fields !== "object")
        return null;
    const activeVal = fields.active?.booleanValue;
    if (typeof activeVal !== "boolean")
        return null;
    const usernameVal = typeof fields.username?.stringValue === "string" ? fields.username.stringValue : undefined;
    const expiresAtVal = typeof fields.expiresAt?.stringValue === "string" ? fields.expiresAt.stringValue : "";
    return {
        username: usernameVal,
        active: activeVal,
        expiresAt: expiresAtVal,
    };
}
async function IsUserActive(username) {
    const key = normalizeSubscriptionUsername(username);
    if (!isValidSubscriptionKey(key))
        return false;
    const customEndpoint = typeof process !== "undefined" ? process.env?.EXPO_PUBLIC_SUBSCRIPTION_URL : undefined;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
    try {
        if (customEndpoint) {
            const res = await fetch(`${customEndpoint}?username=${encodeURIComponent(key)}`, {
                method: "GET",
                headers: { Accept: "application/json" },
                cache: "no-store",
                signal: controller?.signal,
            });
            if (!res.ok)
                return false;
            const body = (await res.json());
            return isSubscriptionRecordActive({
                active: body?.active === true,
                expiresAt: typeof body?.expiresAt === "string" ? body.expiresAt : "",
            });
        }
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig_1.FIREBASE_PUBLIC_CONFIG.projectId)}` +
            `/databases/${encodeURIComponent(firebaseConfig_1.FIREBASE_PUBLIC_CONFIG.firestoreDatabaseId)}` +
            `/documents/subscriptions/${encodeURIComponent(key)}` +
            `?key=${encodeURIComponent(firebaseConfig_1.FIREBASE_PUBLIC_CONFIG.apiKey)}`;
        const res = await fetch(url, {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: controller?.signal,
        });
        if (!res.ok)
            return false;
        const payload = await res.json();
        const record = parseFirestoreSubscriptionDoc(payload);
        return isSubscriptionRecordActive(record);
    }
    catch {
        // Fail-closed: deny login when subscription cannot be verified.
        return false;
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}
