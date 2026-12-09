export type DayEndStatus =
  | 'disconnected'
  | 'logging_in'
  | 'navigating'
  | 'loading_data'
  | 'ready'
  | 'blocked'
  | 'confirming'
  | 'executing'
  | 'verifying'
  | 'success'
  | 'uncertain'
  | 'failed'
  | 'session_expired';

export type ConnectionStatus =
  | 'connecting'
  | 'loading_day_end'
  | 'connected'
  | 'session_expired'
  | 'failed';

export type ErpScenarioId =
  | 'ready_normal'
  | 'pending_vouchers'
  | 'reconciliation_mismatch'
  | 'denomination_required'
  | 'insurance_limit'
  | 'date_unchanged_uncertain';

export interface RawExtractedDayEnd {
  loginForm?: boolean;
  pageLoaded?: boolean;
  workingDate: string | null;
  openingBalance: string | null;
  receipts: string | null;
  payments: string | null;
  closingBalance: string | null;
  pendingGeneral: string | null;
  pendingSales: string | null;
  pendingPurchase: string | null;
  pendingSalesReturn: string | null;
  pendingPurchaseReturn: string | null;
  additionalPending?: Record<string, string | null>;
  noOfReceipts: string | null;
  noOfPayments: string | null;
  openingAssets: string | null;
  openingLiabilities: string | null;
  closingAssets: string | null;
  closingLiabilities: string | null;
  isDenominationRequired: boolean;
  denominationTotal: string | null;
  insuranceNote: string | null;
  erpButtonPresent: boolean;
  erpButtonVisible: boolean;
  erpButtonEnabled: boolean;
}

export interface DayEndData {
  workingDate: string;
  rawWorkingDate: string;
  openingBalance: number | null;
  receipts: number | null;
  payments: number | null;
  closingBalance: number | null;
  pendingVouchers: {
    general: number | null;
    sales: number | null;
    purchase: number | null;
    salesReturn: number | null;
    purchaseReturn: number | null;
    additional: Record<string, number | null>;
  };
  totalPending: number | null;
  numberOfReceipts: number | null;
  numberOfPayments: number | null;
  openingAssets: number | null;
  openingLiabilities: number | null;
  closingAssets: number | null;
  closingLiabilities: number | null;
  denominationRequired: boolean;
  denominationTotal: number | null;
  insuranceNote: string | null;
  erpButtonPresent: boolean;
  erpButtonVisible: boolean;
  erpButtonEnabled: boolean;
  canExecuteDayEnd: boolean;
  blockingReasons: string[];
  extractedAt: string;
}

export interface DayEndExecutionResult {
  ok: boolean;
  status: 'success' | 'uncertain' | 'failed' | 'session_expired';
  previousWorkingDate: string;
  newWorkingDate: string | null;
  message: string;
  errorCode?: string;
}

export type LogKey =
  | 'ready'
  | 'loggingIn'
  | 'loginOk'
  | 'loginFailed'
  | 'openingDashboard'
  | 'clickingFas'
  | 'openingDayEnd'
  | 'dataExtracted'
  | 'validating'
  | 'confirming'
  | 'executing'
  | 'monitoring'
  | 'verifying'
  | 'verifyOk'
  | 'verifyUnchanged'
  | 'verifyFailed'
  | 'sessionExpired'
  | 'websiteOpened'
  | 'websiteClosed'
  | 'stepFailed';

export interface ActivityEntry {
  id: string;
  at: number;
  key: LogKey;
  kind: 'info' | 'error' | 'success';
  detail?: string;
}

export interface MonitorServiceStep {
  id: string;
  serviceName: string;
  status: 'Pending' | 'Running' | 'Completed' | 'Failed';
  startedAt: string | null;
  completedAt: string | null;
}
