"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_NAVIGATION_TIMEOUT_MS = exports.DEFAULT_OPERATION_TIMEOUT_MS = exports.ENGLISH_LANG_VALUE = exports.SEL = exports.DAY_END_URL = exports.DASHBOARD_URL = exports.LOGIN_URL = exports.ERP_ORIGIN = void 0;
exports.ERP_ORIGIN = "https://mp.uniteerp.in";
exports.LOGIN_URL = exports.ERP_ORIGIN + "/";
exports.DASHBOARD_URL = exports.ERP_ORIGIN + "/WorkFlow/Index";
exports.DAY_END_URL = exports.ERP_ORIGIN + "/FAS/DayEndDetails/DayEndDetails?formid=20040&moduleid=2";
exports.SEL = {
    userName: "#UserName",
    password: 'input#Password[type="password"]',
    language: "#Language",
    loginDate: "#LoginDataTime",
    captchaImg: "#imgcapt",
    hiddenCaptcha: '#Captcha, input[name="Captcha"]',
    captchaInput: "#ValidateCaptcha",
    captchaRefresh: "#btnResend",
    loginButton: 'button[value="Login"]',
    errorMsg: ".error-msg",
    signOutLink: 'a[href="/Account/signout"]',
};
exports.ENGLISH_LANG_VALUE = "en-GB";
exports.DEFAULT_OPERATION_TIMEOUT_MS = 900_000;
exports.DEFAULT_NAVIGATION_TIMEOUT_MS = 30_000;
