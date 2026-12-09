import { CheckCircle2, Loader2 } from 'lucide-react';
import { useErp } from '@/src/context/ErpContext';
import { useLang } from '@/src/i18n/LanguageContext';

export function ErpMonitorModal() {
  const erp = useErp();
  const { t } = useLang();

  const showVerifying = erp.dayEndStatus === 'verifying';
  const showVisible = erp.monitorOpen || showVerifying;

  if (!showVisible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="erp-monitor-title"
      className="fixed inset-0 z-50 bg-[#101827]/85 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#1E293B] border border-[#334155] p-6 space-y-5">
        <div className="flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-[#60A5FA] animate-spin shrink-0" />
          <div>
            <h2 id="erp-monitor-title" className="text-base font-bold text-[#F8FAFC]">
              {showVerifying ? t.dayend.verifyingDate : t.dayend.monitorTitle}
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {showVerifying ? t.log.verifying : t.dayend.processing}
            </p>
          </div>
        </div>

        <div className="border border-[#334155] rounded-xl overflow-hidden bg-[#0F172A]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#334155] text-xs font-semibold text-[#94A3B8]">
                <th className="py-2.5 px-4">ERP Service</th>
                <th className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#334155]/70 text-sm">
              {erp.monitorSteps.map((step) => (
                <tr key={step.id}>
                  <td className="py-2.5 px-4 text-[#F8FAFC] font-medium">
                    {step.serviceName}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular text-xs">
                    {step.status === 'Completed' ? (
                      <span className="inline-flex items-center gap-1.5 text-[#86EFAC] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Completed
                      </span>
                    ) : step.status === 'Running' ? (
                      <span className="inline-flex items-center gap-1.5 text-[#60A5FA] font-semibold">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Running
                      </span>
                    ) : (
                      <span className="text-[#94A3B8]">Pending</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
