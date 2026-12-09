export const ERP_ORIGIN = "https://mp.uniteerp.in";
export const LOGIN_URL = ERP_ORIGIN + "/";
export const DASHBOARD_URL = ERP_ORIGIN + "/WorkFlow/Index";
export const DAY_END_URL =
  ERP_ORIGIN + "/FAS/DayEndDetails/DayEndDetails?formid=20040&moduleid=2";

export const SEL = {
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
} as const;

export const ENGLISH_LANG_VALUE = "en-GB";

export const DEFAULT_OPERATION_TIMEOUT_MS = 900_000;
export const DEFAULT_NAVIGATION_TIMEOUT_MS = 30_000;
