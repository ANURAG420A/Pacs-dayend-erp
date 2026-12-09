import { useState, type FormEvent } from 'react';
import { Building2, Eye, EyeOff, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useErp } from '@/src/context/ErpContext';
import { useLang } from '@/src/i18n/LanguageContext';

interface LoginViewProps {
  onOpenAdmin?: () => void;
}

export function LoginView({ onOpenAdmin }: LoginViewProps) {
  const erp = useErp();
  const { t, lang, setLang } = useLang();

  const [username, setUsername] = useState(erp.savedCredentials?.username ?? 'PACS_SEC_01');
  const [password, setPassword] = useState(erp.savedCredentials?.password ?? '••••••••');
  const [captcha, setCaptcha] = useState('');
  const [rememberUsername, setRememberUsername] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await erp.login(username, password, captcha, rememberUsername);
    setSubmitting(false);
    if (!res.ok) {
      setCaptcha('');
      if (res.error === 'wrongCaptcha') {
        setErrorMsg(t.errors.wrongCaptcha);
      } else if (res.error === 'subscriptionInactive') {
        setErrorMsg(t.errors.subscriptionInactive);
      } else {
        setErrorMsg(t.errors.invalidCredentials);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#101827] text-[#F8FAFC] flex flex-col">
      {/* Top Bar */}
      <header className="h-16 border-b border-[#334155] bg-[#1E293B] px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <Building2 className="w-5 h-5 text-[#60A5FA]" aria-hidden="true" />
          <span className="text-base font-bold tracking-tight text-[#F8FAFC]">
            {t.common.appName}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {onOpenAdmin ? (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0F172A] border border-[#334155] text-[#86EFAC] hover:border-[#475569] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t.admin.navLabel}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0F172A] border border-[#334155] text-[#60A5FA] hover:border-[#475569] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'en' ? 'हिंदी' : 'English'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 border border-[#334155] rounded-2xl bg-[#1E293B] overflow-hidden">
          {/* Left Context Column */}
          <div className="lg:col-span-5 bg-[#0F172A] p-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#334155]">
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#60A5FA]">
                {t.login.subtitle}
              </p>
              <h1 className="text-2xl font-bold text-[#F8FAFC] leading-snug text-balance">
                {t.login.title}
              </h1>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                {t.login.demoHint}
              </p>
            </div>

            <div className="pt-8 border-t border-[#334155] space-y-2 text-xs text-[#94A3B8]">
              <div className="flex items-center justify-between">
                <span>Working Date Target</span>
                <span className="font-mono-tabular text-[#F8FAFC]">{erp.workingDate}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>ERP Target</span>
                <span className="font-mono-tabular text-[#F8FAFC]">mp.uniteerp.in</span>
              </div>
            </div>
          </div>

          {/* Right Form Column */}
          <form onSubmit={handleSubmit} className="lg:col-span-7 p-8 space-y-5">
            {errorMsg ? (
              <div
                role="alert"
                className="rounded-xl border border-[#F87171]/60 bg-[#450A0A] px-4 py-3 text-sm font-medium text-[#F8FAFC]"
              >
                {errorMsg}
              </div>
            ) : null}

            <div>
              <label htmlFor="erp-username" className="block text-xs font-semibold text-[#94A3B8] mb-2">
                {t.login.username}
              </label>
              <input
                id="erp-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t.login.username}
                autoComplete="username"
                className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-4 py-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="erp-password" className="block text-xs font-semibold text-[#94A3B8] mb-2">
                {t.login.password}
              </label>
              <div className="relative">
                <input
                  id="erp-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.login.password}
                  autoComplete="current-password"
                  className="w-full rounded-xl bg-[#0F172A] border border-[#334155] pl-4 pr-11 py-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2.5 text-sm text-[#94A3B8] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberUsername}
                  onChange={(e) => setRememberUsername(e.target.checked)}
                  className="w-4 h-4 rounded border-[#334155] bg-[#0F172A] accent-[#2563EB]"
                />
                <span>{t.login.rememberUsername}</span>
              </label>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="erp-captcha" className="block text-xs font-semibold text-[#94A3B8]">
                  {t.login.captcha}
                </label>
                <span className="text-xs text-[#94A3B8] font-mono-tabular">
                  {t.login.captchaHint} ({erp.captchaCode})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-xl border border-[#334155] bg-[#F8FAFC] overflow-hidden shrink-0">
                  <img
                    src={erp.captchaImage}
                    alt="ERP security CAPTCHA"
                    className="h-[52px] w-[160px] object-contain block"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCaptcha('');
                    erp.refreshCaptcha();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] border border-[#334155] text-xs font-semibold text-[#60A5FA] hover:border-[#475569] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.common.refresh}</span>
                </button>
              </div>

              <input
                id="erp-captcha"
                type="text"
                inputMode="numeric"
                value={captcha}
                onChange={(e) => setCaptcha(e.target.value.replace(/\s+/g, ''))}
                placeholder={t.login.captchaPlaceholder}
                className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-4 py-3 text-sm font-mono-tabular tracking-widest text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !username.trim() || !password || !captcha.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 disabled:cursor-not-allowed px-6 py-3.5 text-sm font-bold text-white transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>{submitting ? t.login.loggingIn : t.login.loginBtn}</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
