export interface NormalizedDate {
  iso: string;
  year: number;
  month: number;
  day: number;
  epochDay: number;
}

export type DateComparison = 'advanced' | 'unchanged' | 'backwards' | 'invalid';

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const HI_MONTHS = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
];

function buildValidDate(year: number, month: number, day: number): NormalizedDate | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const epochDay = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  return { iso, year, month, day, epochDay };
}

export function normalizeErpDate(raw: string | null | undefined): NormalizedDate | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    return buildValidDate(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s.*)?$/);
  if (m) {
    return buildValidDate(Number(m[3]), Number(m[2]), Number(m[1]));
  }

  return null;
}

export function addDaysIso(iso: string, days: number): string {
  const n = normalizeErpDate(iso);
  if (!n) return iso;
  const dt = new Date(Date.UTC(n.year, n.month - 1, n.day + days));
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function compareNormalizedDates(
  originalRaw: string | NormalizedDate | null | undefined,
  nextRaw: string | NormalizedDate | null | undefined,
): DateComparison {
  const a = typeof originalRaw === 'string' || originalRaw == null ? normalizeErpDate(originalRaw) : originalRaw;
  const b = typeof nextRaw === 'string' || nextRaw == null ? normalizeErpDate(nextRaw) : nextRaw;
  if (!a || !b) return 'invalid';
  if (b.epochDay > a.epochDay) return 'advanced';
  if (b.epochDay === a.epochDay) return 'unchanged';
  return 'backwards';
}

export function formatDisplayDate(raw: string | null | undefined, lang: 'en' | 'hi' = 'en'): string {
  const n = normalizeErpDate(raw);
  if (!n) return '—';
  const monthName = lang === 'hi' ? HI_MONTHS[n.month - 1] : EN_MONTHS[n.month - 1];
  return `${String(n.day).padStart(2, '0')} ${monthName} ${n.year}`;
}

export function formatDdMmYyyy(iso: string): string {
  const n = normalizeErpDate(iso);
  if (!n) return iso;
  return `${String(n.day).padStart(2, '0')}-${String(n.month).padStart(2, '0')}-${n.year}`;
}
