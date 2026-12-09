import { useState, type FormEvent } from 'react';
import { Check, LogOut, Trash2 } from 'lucide-react';
import { useErp } from '@/src/context/ErpContext';
import { useLang } from '@/src/i18n/LanguageContext';

export function SettingsView() {
  const erp = useErp();
  const { t, lang, setLang } = useLang();

  const [username, setUsername] = useState(
    erp.savedCredentials?.username ?? erp.loggedInUser ?? '',
  );
  const [password, setPassword] = useState(erp.savedCredentials?.password ?? '');
  const [remember, setRemember] = useState(erp.savedCredentials?.remember ?? false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    erp.saveCredentials({ username: username.trim(), password, remember });
    setFeedback(t.settings.saved);
    setTimeout(() => setFeedback(null), 2500);
  };

  const handleRemove = () => {
    erp.removeCredentials();
    setUsername('');
    setPassword('');
    setRemember(false);
    setFeedback(t.settings.removed);
    setTimeout(() => setFeedback(null), 2500);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#F8FAFC]">{t.settings.title}</h2>
        <p className="text-sm text-[#94A3B8] mt-1">{t.settings.subtitle}</p>
      </div>

      {feedback ? (
        <div className="rounded-xl border border-[#86EFAC]/50 bg-[#064E3B] px-4 py-3 text-sm font-medium text-[#F8FAFC] flex items-center gap-2">
          <Check className="w-4 h-4 text-[#86EFAC]" />
          <span>{feedback}</span>
        </div>
      ) : null}

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-[#334155] bg-[#1E293B] p-6 space-y-4"
      >
        <h3 className="text-base font-bold text-[#F8FAFC]">{t.settings.accountTitle}</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-user" className="block text-xs font-semibold text-[#94A3B8] mb-2">
              {t.settings.username}
            </label>
            <input
              id="set-user"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-4 py-2.5 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label htmlFor="set-pass" className="block text-xs font-semibold text-[#94A3B8] mb-2">
              {t.settings.password}
            </label>
            <input
              id="set-pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl bg-[#0F172A] border border-[#334155] px-4 py-2.5 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2.5 text-sm text-[#94A3B8] cursor-pointer">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="w-4 h-4 rounded border-[#334155] bg-[#0F172A] accent-[#2563EB]"
            />
            <span>{t.settings.remember}</span>
          </label>
          <span className="text-xs text-[#94A3B8]">{t.settings.passwordHint}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white transition-colors cursor-pointer"
          >
            {t.settings.save}
          </button>
          <button
            type="button"
            onClick={handleRemove}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] border border-[#334155] text-sm font-semibold text-[#F87171] hover:border-[#F87171]/60 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t.settings.remove}</span>
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-6 space-y-4">
        <h3 className="text-base font-bold text-[#F8FAFC]">{t.settings.prefsTitle}</h3>
        <div className="flex items-center justify-between">
          <span className="text-sm text-[#94A3B8]">{t.settings.language}</span>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0F172A] border border-[#334155]">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                lang === 'en' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                lang === 'hi' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              हिंदी
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-6 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[#F8FAFC]">{t.settings.sessionTitle}</h3>
          <p className="text-xs text-[#94A3B8] mt-1">{t.settings.testModeDesc}</p>
        </div>
        <button
          type="button"
          onClick={erp.logout}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#450A0A] border border-[#F87171]/60 text-sm font-bold text-[#F8FAFC] hover:bg-[#7F1D1D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{t.settings.clearSession}</span>
        </button>
      </div>
    </div>
  );
}
