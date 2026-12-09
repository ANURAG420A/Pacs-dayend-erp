import { useErp } from '@/src/context/ErpContext';
import { useLang } from '@/src/i18n/LanguageContext';

export function ErpPageInspector() {
  const erp = useErp();
  const { t } = useLang();
  const raw = erp.rawExtracted;

  if (!raw) return null;

  const domRows = [
    { selector: '#DayEndDate', label: 'Working Date', value: raw.workingDate ?? '—' },
    { selector: '#txtcashOB', label: 'Opening Cash Balance', value: raw.openingBalance ?? '—' },
    { selector: '#txtReceipts', label: 'Receipts', value: raw.receipts ?? '—' },
    { selector: '#txtPayments', label: 'Payments', value: raw.payments ?? '—' },
    { selector: '#txtClosingCashBalance', label: 'Closing Cash Balance', value: raw.closingBalance ?? '—' },
    { selector: '#txtPendingVouchers', label: 'Pending Vouchers (General)', value: raw.pendingGeneral ?? '—' },
    { selector: '#SalesPending', label: 'Pending Sales', value: raw.pendingSales ?? '—' },
    { selector: '#PurchasePending', label: 'Pending Purchase', value: raw.pendingPurchase ?? '—' },
    { selector: '#SalesReturnPending', label: 'Pending Sales Return', value: raw.pendingSalesReturn ?? '—' },
    { selector: '#PurchaseReturnPending', label: 'Pending Purchase Return', value: raw.pendingPurchaseReturn ?? '—' },
    { selector: '#isdenamination', label: 'Denomination Flag', value: raw.isDenominationRequired ? 'Y' : 'N' },
    { selector: '#objDenominationDTO_Total', label: 'Denomination Total', value: raw.denominationTotal || '(empty)' },
    {
      selector: '#btnexecuteprocess',
      label: 'ERP Day End Button',
      value: raw.erpButtonVisible && raw.erpButtonEnabled ? 'Visible & Enabled' : 'Hidden / Disabled',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#F8FAFC]">{t.common.showWebsite}</h2>
          <p className="text-sm text-[#94A3B8] mt-1">
            Live MP Unite ERP Day End DOM field extraction mapped from <span className="font-mono-tabular text-[#60A5FA]">/FAS/DayEndDetails/DayEndDetails</span>
          </p>
        </div>

        {erp.dayEndData?.denominationRequired ? (
          <div className="flex items-center gap-3">
            <label htmlFor="denom-input" className="text-xs font-semibold text-[#94A3B8] whitespace-nowrap">
              {t.dayend.denominationLabel}
            </label>
            <input
              id="denom-input"
              type="text"
              inputMode="decimal"
              value={erp.denominationOverride}
              onChange={(e) => erp.setDenominationOverride(e.target.value)}
              placeholder={String(erp.dayEndData.closingBalance ?? '')}
              className="w-40 rounded-xl bg-[#0F172A] border border-[#334155] px-3 py-2 text-sm font-mono-tabular text-[#F8FAFC] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        ) : null}
      </div>

      <div className="rounded-2xl border border-[#334155] bg-[#1E293B] overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#334155] bg-[#0F172A] text-xs font-semibold text-[#94A3B8]">
              <th className="py-3 px-5">DOM Selector</th>
              <th className="py-3 px-5">ERP Field</th>
              <th className="py-3 px-5 text-right">Extracted Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#334155]/70 text-sm">
            {domRows.map((row) => (
              <tr key={row.selector} className="hover:bg-[#0F172A]/40 transition-colors">
                <td className="py-3 px-5 font-mono-tabular text-xs text-[#60A5FA]">{row.selector}</td>
                <td className="py-3 px-5 text-[#F8FAFC]">{row.label}</td>
                <td className="py-3 px-5 text-right font-mono-tabular font-semibold text-[#F8FAFC]">
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
