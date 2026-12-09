import { AlertTriangle, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { useLang } from '@/src/i18n/LanguageContext';
import { formatDisplayDate } from '@/src/utils/date';

export type DialogState =
  | { kind: 'none' }
  | { kind: 'confirm'; workingDate: string }
  | { kind: 'success'; previousWorkingDate: string; newWorkingDate: string }
  | { kind: 'uncertain'; message: string }
  | { kind: 'failed'; message: string };

export function ResultModal({
  state,
  onCancelConfirm,
  onConfirmExecute,
  onDismissResult,
}: {
  state: DialogState;
  onCancelConfirm: () => void;
  onConfirmExecute: () => void;
  onDismissResult: () => void;
}) {
  const { t, lang } = useLang();

  if (state.kind === 'none') return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#101827]/85 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#1E293B] border border-[#334155] p-6 space-y-5">
        {state.kind === 'confirm' ? (
          <>
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#1E3A8A] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6 text-[#60A5FA]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#F8FAFC]">{t.dayend.confirmTitle}</h2>
                <p className="text-sm text-[#94A3B8]">{t.dayend.confirmMessage}</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0F172A] border border-[#334155] px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[#94A3B8]">
                {t.dayend.currentWorkingDate}
              </span>
              <span className="text-base font-bold font-mono-tabular text-[#60A5FA]">
                {formatDisplayDate(state.workingDate, lang)}
              </span>
            </div>

            <p className="text-xs text-[#94A3B8] leading-relaxed">{t.dayend.confirmNote}</p>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onCancelConfirm}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#0F172A] border border-[#334155] text-sm font-semibold text-[#F8FAFC] hover:border-[#475569] transition-colors whitespace-nowrap cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={onConfirmExecute}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                {t.dayend.confirmProceed}
              </button>
            </div>
          </>
        ) : null}

        {state.kind === 'success' ? (
          <>
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#064E3B] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6 text-[#86EFAC]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#86EFAC]">{t.dayend.successTitle}</h2>
                <p className="text-sm text-[#F8FAFC]">{t.dayend.successBody}</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#0F172A] border border-[#334155] p-4 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#94A3B8]">{t.dayend.previousWorkingDate}</span>
                <span className="font-mono-tabular font-semibold text-[#F8FAFC]">
                  {formatDisplayDate(state.previousWorkingDate, lang)}
                </span>
              </div>
              <div className="h-px bg-[#334155]" />
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#94A3B8]">{t.dayend.newWorkingDate}</span>
                <span className="font-mono-tabular font-bold text-[#86EFAC]">
                  {formatDisplayDate(state.newWorkingDate, lang)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissResult}
              className="w-full px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white transition-colors cursor-pointer"
            >
              {t.common.ok}
            </button>
          </>
        ) : null}

        {state.kind === 'uncertain' ? (
          <>
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#451A03] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6 text-[#FBBF24]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#FBBF24]">{t.dayend.uncertainTitle}</h2>
                <p className="text-sm text-[#F8FAFC]">{state.message}</p>
              </div>
            </div>

            <p className="text-xs text-[#94A3B8] leading-relaxed">
              {t.dayend.uncertainInstructions}
            </p>

            <button
              type="button"
              onClick={onDismissResult}
              className="w-full px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white transition-colors cursor-pointer"
            >
              {t.common.ok}
            </button>
          </>
        ) : null}

        {state.kind === 'failed' ? (
          <>
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#450A0A] flex items-center justify-center shrink-0">
                <XCircle className="w-6 h-6 text-[#F87171]" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#F87171]">{t.dayend.failedTitle}</h2>
                <p className="text-sm text-[#F8FAFC]">{state.message}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismissResult}
              className="w-full px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-bold text-white transition-colors cursor-pointer"
            >
              {t.common.ok}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
