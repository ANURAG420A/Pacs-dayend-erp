import type { DayEndData, RawExtractedDayEnd } from '@/src/types/dayend';
import { compareNormalizedDates } from './date';
import { buildDayEndData } from './validation';

export interface DateVerificationOutcome {
  verified: boolean;
  status: 'success' | 'unchanged' | 'backwards' | 'invalid';
  previousWorkingDate: string;
  newWorkingDate: string | null;
  errorCode?: string;
}

export function parseExtractedPayload(
  raw: RawExtractedDayEnd | null,
  opts?: { sessionAuthenticated?: boolean; dayEndPageLoaded?: boolean; isExecuting?: boolean },
): { ok: boolean; data?: DayEndData; error?: string } {
  if (!raw) return { ok: false, error: 'extraction_failed' };
  if (raw.loginForm) return { ok: false, error: 'session_expired' };
  if (!raw.pageLoaded) return { ok: false, error: 'dayend_page_missing' };
  return { ok: true, data: buildDayEndData(raw, opts) };
}

export function verifyWorkingDateAdvancement(
  previousWorkingDate: string,
  postReloadData: DayEndData | null,
): DateVerificationOutcome {
  if (!postReloadData || !postReloadData.workingDate) {
    return {
      verified: false,
      status: 'invalid',
      previousWorkingDate,
      newWorkingDate: null,
      errorCode: 'working_date_missing',
    };
  }

  const cmp = compareNormalizedDates(previousWorkingDate, postReloadData.workingDate);
  if (cmp === 'advanced') {
    return {
      verified: true,
      status: 'success',
      previousWorkingDate,
      newWorkingDate: postReloadData.workingDate,
    };
  }
  if (cmp === 'unchanged') {
    return {
      verified: false,
      status: 'unchanged',
      previousWorkingDate,
      newWorkingDate: postReloadData.workingDate,
      errorCode: 'date_unchanged',
    };
  }
  if (cmp === 'backwards') {
    return {
      verified: false,
      status: 'backwards',
      previousWorkingDate,
      newWorkingDate: postReloadData.workingDate,
      errorCode: 'date_backwards',
    };
  }
  return {
    verified: false,
    status: 'invalid',
    previousWorkingDate,
    newWorkingDate: postReloadData.rawWorkingDate || null,
    errorCode: 'date_invalid',
  };
}
