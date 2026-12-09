import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Code2,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useErp } from '@/src/context/ErpContext';
import { useLang } from '@/src/i18n/LanguageContext';
import type { ErpScenarioId } from '@/src/types/dayend';
import { formatINR } from '@/src/utils/currency';
import { formatDisplayDate } from '@/src/utils/date';
import { canStartExecution, isOperationActive, type BlockingReasonCode } from '@/src/utils/validation';
import { ErpMonitorModal } from './ErpMonitorModal';
import { ErpPageInspector } from './ErpPageInspector';
import { ResultModal, type DialogState } from './ResultModal';
import { SettingsView } from './SettingsView';
import { SubscriptionAdminView } from './SubscriptionAdminView';

type NavTab = 'dayend' | 'inspector' | 'admin' | 'settings';

const SCENARIO_IDS: ErpScenarioId[] = [
  'ready_normal',
  'pending_vouchers',
  'reconciliation_mismatch',
  'denomination_required',
  'insurance_limit',
  'date_unchanged_uncertain',
];

export function DayEndDashboard() {
  const erp = useErp();
  const { t, lang, setLang } = useLang();

  const [activeTab, setActiveTab] = useState<NavTab>('dayend');
  const [dialog, setDialog] = useState<DialogState>({ kind: 'none' });

  const data = erp.dayEndData;
  const activeOp = isOperationActive(erp.dayEndStatus);
  const canExecute = canStartExecution(erp.dayEndStatus, data);

  const translateBlockingReason = (code: string): string => {
    if (code.startsWith('erp_note:')) {
      return code.slice('erp_note:'.length);
    }
    const map = t.reasons as Record<string, string>;
    return map[code as BlockingReasonCode] || code;
  };

  const handleOpenConfirm = () => {
    if (!data || !canExecute) return;
    erp.setConfirmingState(true);
    setDialog({ kind: 'confirm', workingDate: data.workingDate });
  };

  const handleCancelConfirm = () => {
    setDialog({ kind: 'none' });
    erp.setConfirmingState(false);
  };

  const handleConfirmExecute = async () => {
    if (dialog.kind !== 'confirm') return;
    const originalDate = dialog.workingDate;
    setDialog({ kind: 'none' });

    const res = await erp.executeDayEnd(originalDate);
    if (res.ok && res.status === 'success' && res.newWorkingDate) {
      setDialog({
        kind: 'success',
        previousWorkingDate: res.previousWorkingDate,
        newWorkingDate: res.newWorkingDate,
      });
    } else if (res.status === 'uncertain') {
      setDialog({
        kind: 'uncertain',
        message:
          res.errorCode === 'date_unchanged'
            ? t.dayend.uncertainUnchanged
            : t.errors.dateUnchanged,
      });
    } else {
      setDialog({
        kind: 'failed',
        message:
          res.errorCode === 'date_backwards'
            ? t.dayend.dateBackwards
            : translateBlockingReason(res.errorCode || res.message),
      });
    }
  };

  const handleDismissResult = () => {
    setDialog({ kind: 'none' });
    erp.clearExecutionResult();
  };

  const voucherRows = [
    { id: 'general', label: t.dayend.generalVouchers, count: data?.pendingVouchers.general },
    { id: 'sales', label: t.dayend.sales, count: data?.pendingVouchers.sales },
    { id: 'purchase', label: t.dayend.purchase, count: data?.pendingVouchers.purchase },
    { id: 'salesReturn', label: t.dayend.salesReturn, count: data?.pendingVouchers.salesReturn },
    { id: 'purchaseReturn', label: t.dayend.purchaseReturn, count: data?.pendingVouchers.purchaseReturn },
  ];

  const connectionLabel =
    erp.connectionStatus === 'connected'
      ? t.connection.connected
      : erp.connectionStatus === 'loading_day_end'
        ? t.connection.loadingDayEnd
        : erp.connectionStatus === 'session_expired'
          ? t.connection.sessionExpired
          : t.connection.connecting;

  return (
    <div className="min-h-screen bg-[#101827] text-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col bg-[#0F172A] border-r border-[#334155] justify-between">
        <div>
          <div className="h-16 px-5 border-b border-[#334155] flex items-center gap-3">
            <Building2 className="w-5 h-5 text-[#60A5FA] shrink-0" aria-hidden="true" />
            <span className="text-base font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap">
              {t.common.appName}
            </span>
          </div>

          <nav className="p-3 space-y-1">
            <button
              type="button"
              onClick={() => setActiveTab('dayend')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'dayend'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F8FAFC]'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>{t.common.dashboard}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('inspector')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'inspector'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F8FAFC]'
              }`}
            >
              <Code2 className="w-4 h-4 shrink-0" />
              <span>{t.common.website}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'admin'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F8FAFC]'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>{t.admin.navLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F8FAFC]'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>{t.common.settings}</span>
            </button>
          </nav>

          {/* Scenario Selector */}
          <div className="px-4 py-4 mt-2 border-t border-[#334155] space-y-2.5">
            <label htmlFor="scenario-select" className="block text-xs font-semibold text-[#94A3B8]">
              {t.dayend.scenarioLabel}
            </label>
            <select
              id="scenario-select"
              value={erp.scenario}
              disabled={activeOp}
              onChange={(e) => erp.setScenario(e.target.value as ErpScenarioId)}
              className="w-full rounded-xl bg-[#1E293B] border border-[#334155] px-3 py-2 text-xs font-medium text-[#F8FAFC] focus:outline-none focus:border-[#2563EB] disabled:opacity-50"
            >
              {SCENARIO_IDS.map((id) => (
                <option key={id} value={id}>
                  {t.scenarios[id]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Operator Footer */}
        <div className="p-4 border-t border-[#334155] space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#94A3B8]">Operator</span>
            <span className="font-mono-tabular font-semibold text-[#F8FAFC] truncate max-w-[130px]">
              {erp.loggedInUser}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#94A3B8]">ERP</span>
            <span className="text-[#86EFAC] font-medium">{connectionLabel}</span>
          </div>
          <button
            type="button"
            onClick={erp.logout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#1E293B] border border-[#334155] text-xs font-semibold text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#475569] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.common.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-[#1E293B] border-b border-[#334155] px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm font-semibold text-[#F8FAFC] truncate">
              {activeTab === 'dayend'
                ? t.dayend.title
                : activeTab === 'inspector'
                  ? t.common.showWebsite
                  : activeTab === 'admin'
                    ? t.admin.title
                    : t.settings.title}
            </span>
            <span aria-hidden="true" className="text-[#475569] hidden sm:inline">
              ·
            </span>
            <span className="text-xs text-[#94A3B8] hidden sm:inline whitespace-nowrap">
              {connectionLabel}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="px-3.5 py-1.5 rounded-lg bg-[#0F172A] border border-[#334155] text-xs font-semibold text-[#60A5FA] hover:border-[#475569] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'en' ? 'हिंदी' : 'English'}
            </button>
            <button
              type="button"
              onClick={() => erp.refreshDayEndData()}
              disabled={activeOp}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${activeOp ? 'animate-spin' : ''}`} />
              <span>{t.common.refresh}</span>
            </button>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="flex lg:hidden items-center gap-2 px-4 py-2.5 bg-[#0F172A] border-b border-[#334155] overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('dayend')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              activeTab === 'dayend' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
            }`}
          >
            {t.common.dashboard}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inspector')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              activeTab === 'inspector' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
            }`}
          >
            {t.common.website}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              activeTab === 'admin' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
            }`}
          >
            {t.admin.navLabel}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
              activeTab === 'settings' ? 'bg-[#2563EB] text-white' : 'text-[#94A3B8]'
            }`}
          >
            {t.common.settings}
          </button>
          <select
            aria-label={t.dayend.scenarioLabel}
            value={erp.scenario}
            disabled={activeOp}
            onChange={(e) => erp.setScenario(e.target.value as ErpScenarioId)}
            className="ml-auto rounded-lg bg-[#1E293B] border border-[#334155] px-2.5 py-1 text-xs text-[#F8FAFC]"
          >
            {SCENARIO_IDS.map((id) => (
              <option key={id} value={id}>
                {t.scenarios[id]}
              </option>
            ))}
          </select>
        </div>

        {/* Workspace Viewport */}
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-6">
          {activeTab === 'inspector' ? <ErpPageInspector /> : null}
          {activeTab === 'admin' ? <SubscriptionAdminView /> : null}
          {activeTab === 'settings' ? <SettingsView /> : null}

          {activeTab === 'dayend' ? (
            <>
              {/* Hero Working Date & Primary Action Row */}
              <section className="rounded-2xl border border-[#334155] bg-[#1E293B] p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#94A3B8]">
                    <Calendar className="w-4 h-4 text-[#60A5FA]" aria-hidden="true" />
                    <span>{t.dayend.currentWorkingDate}</span>
                  </div>
                  <div className="text-3xl font-extrabold font-mono-tabular tracking-tight text-[#F8FAFC]">
                    {formatDisplayDate(data?.workingDate, lang)}
                  </div>
                  <div className="flex items-center gap-2 text-sm pt-1">
                    {data?.canExecuteDayEnd ? (
                      <span className="inline-flex items-center gap-1.5 text-[#86EFAC] font-semibold">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>{t.dayend.readyForDayEnd}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[#F87171] font-semibold">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>
                          {data?.blockingReasons[0]
                            ? translateBlockingReason(data.blockingReasons[0])
                            : t.dayend.waitingForData}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  {data?.denominationRequired ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('inspector')}
                      className="px-4 py-3 rounded-xl bg-[#0F172A] border border-[#FBBF24]/60 text-xs font-semibold text-[#FBBF24] hover:border-[#FBBF24] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {t.dayend.denominationLabel} →
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={!canExecute}
                    onClick={handleOpenConfirm}
                    className="px-7 py-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-[#0F172A] disabled:text-[#64748B] disabled:border disabled:border-[#334155] disabled:cursor-not-allowed text-sm font-bold text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {t.dayend.dayEndButton}
                  </button>
                </div>
              </section>

              {/* Blocking / Uncertain Banner */}
              {erp.dayEndStatus === 'uncertain' ? (
                <div className="rounded-2xl border border-[#FBBF24]/60 bg-[#451A03] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-[#FBBF24] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-[#FBBF24]">{t.dayend.uncertainTitle}</p>
                      <p className="text-sm text-[#F8FAFC]">
                        {t.dayend.uncertainUnchanged} {t.dayend.uncertainInstructions}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => erp.refreshDayEndData()}
                    className="px-4 py-2 rounded-xl bg-[#0F172A] border border-[#FBBF24]/50 text-xs font-bold text-[#FBBF24] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t.dayend.recheckStatus}
                  </button>
                </div>
              ) : null}

              {data && !data.canExecuteDayEnd && data.blockingReasons.length > 0 ? (
                <div className="rounded-2xl border border-[#F87171]/50 bg-[#450A0A]/80 px-5 py-4 space-y-1.5">
                  {data.blockingReasons.map((reason) => (
                    <div key={reason} className="flex items-center gap-2.5 text-sm text-[#F8FAFC]">
                      <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0" />
                      <span>{translateBlockingReason(reason)}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* 4-Column Cash Summary Strip */}
              <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-5 space-y-2">
                  <p className="text-xs font-semibold text-[#94A3B8]">{t.dayend.openingBalance}</p>
                  <p className="text-2xl font-bold font-mono-tabular text-[#F8FAFC]">
                    {formatINR(data?.openingBalance)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-5 space-y-2">
                  <p className="text-xs font-semibold text-[#94A3B8]">{t.dayend.receipts}</p>
                  <p className="text-2xl font-bold font-mono-tabular text-[#86EFAC]">
                    {formatINR(data?.receipts)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-5 space-y-2">
                  <p className="text-xs font-semibold text-[#94A3B8]">{t.dayend.payments}</p>
                  <p className="text-2xl font-bold font-mono-tabular text-[#F8FAFC]">
                    {formatINR(data?.payments)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#334155] bg-[#1E293B] p-5 space-y-2">
                  <p className="text-xs font-semibold text-[#94A3B8]">{t.dayend.closingBalance}</p>
                  <p className="text-2xl font-bold font-mono-tabular text-[#60A5FA]">
                    {formatINR(data?.closingBalance)}
                  </p>
                </div>
              </section>

              {/* 2-Column Details Split */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Left: Pending Vouchers Table */}
                <div className="lg:col-span-6 rounded-2xl border border-[#334155] bg-[#1E293B] p-6 flex flex-col justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#F8FAFC] mb-4">
                      {t.dayend.pendingVouchers}
                    </h2>

                    <div className="divide-y divide-[#334155]">
                      {voucherRows.map((row) => {
                        const known =
                          row.count !== null &&
                          row.count !== undefined &&
                          Number.isFinite(row.count);
                        const hasPending = known && (row.count as number) > 0;
                        return (
                          <div
                            key={row.id}
                            className="py-3 flex items-center justify-between text-sm"
                          >
                            <span className="text-[#94A3B8] font-medium">{row.label}</span>
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`font-mono-tabular font-bold ${
                                  hasPending
                                    ? 'text-[#F87171]'
                                    : known
                                      ? 'text-[#86EFAC]'
                                      : 'text-[#94A3B8]'
                                }`}
                              >
                                {known ? row.count : '—'}
                              </span>
                              {hasPending ? (
                                <AlertTriangle className="w-4 h-4 text-[#F87171]" />
                              ) : known ? (
                                <CheckCircle2 className="w-4 h-4 text-[#86EFAC]" />
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-4 mt-4 border-t border-[#334155] flex items-center justify-between">
                    <span className="text-sm font-bold text-[#F8FAFC]">
                      {t.dayend.totalPending}
                    </span>
                    <span
                      className={`text-lg font-extrabold font-mono-tabular ${
                        (data?.totalPending ?? 0) > 0 ? 'text-[#F87171]' : 'text-[#86EFAC]'
                      }`}
                    >
                      {data?.totalPending ?? '—'}
                    </span>
                  </div>
                </div>

                {/* Right: Ledger Totals & Operation Log */}
                <div className="lg:col-span-6 rounded-2xl border border-[#334155] bg-[#1E293B] p-6 flex flex-col justify-between space-y-6">
                  <div>
                    <h2 className="text-base font-bold text-[#F8FAFC] mb-4">
                      {t.dayend.assetsLiabilities}
                    </h2>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-xs text-[#94A3B8]">{t.dayend.openingAssets}</p>
                        <p className="font-mono-tabular font-semibold text-[#F8FAFC] mt-1">
                          {formatINR(data?.openingAssets)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[#94A3B8]">{t.dayend.openingLiabilities}</p>
                        <p className="font-mono-tabular font-semibold text-[#F8FAFC] mt-1">
                          {formatINR(data?.openingLiabilities)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[#94A3B8]">{t.dayend.closingAssets}</p>
                        <p className="font-mono-tabular font-semibold text-[#F8FAFC] mt-1">
                          {formatINR(data?.closingAssets)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[#94A3B8]">{t.dayend.closingLiabilities}</p>
                        <p className="font-mono-tabular font-semibold text-[#F8FAFC] mt-1">
                          {formatINR(data?.closingLiabilities)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 pt-4 border-t border-[#334155] flex items-center justify-between text-xs text-[#94A3B8]">
                      <span>
                        {t.dayend.receiptCount}:{' '}
                        <strong className="font-mono-tabular text-[#F8FAFC]">
                          {data?.numberOfReceipts ?? '—'}
                        </strong>
                      </span>
                      <span>
                        {t.dayend.paymentCount}:{' '}
                        <strong className="font-mono-tabular text-[#F8FAFC]">
                          {data?.numberOfPayments ?? '—'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Operation Log */}
                  <div className="pt-4 border-t border-[#334155]">
                    <h3 className="text-xs font-semibold text-[#94A3B8] mb-3">
                      {t.dayend.activityTitle}
                    </h3>
                    <div className="max-h-36 overflow-y-auto space-y-2 pr-1">
                      {erp.activity.length === 0 ? (
                        <p className="text-xs text-[#94A3B8]">{t.log.ready}</p>
                      ) : (
                        erp.activity.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-start gap-3 text-xs leading-relaxed"
                          >
                            <span className="font-mono-tabular text-[#94A3B8] shrink-0">
                              {new Date(entry.at).toTimeString().slice(0, 8)}
                            </span>
                            <span
                              className={
                                entry.kind === 'error'
                                  ? 'text-[#F87171] font-semibold'
                                  : entry.kind === 'success'
                                    ? 'text-[#86EFAC]'
                                    : 'text-[#F8FAFC]'
                              }
                            >
                              {t.log[entry.key]}
                              {entry.detail ? ` · ${entry.detail}` : ''}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </>
          ) : null}
        </main>
      </div>

      <ErpMonitorModal />
      <ResultModal
        state={dialog}
        onCancelConfirm={handleCancelConfirm}
        onConfirmExecute={handleConfirmExecute}
        onDismissResult={handleDismissResult}
      />
    </div>
  );
}
