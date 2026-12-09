export function parseErpNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== "string") return null;

  const cleaned = raw
    .replace(/[₹,\s\u00A0\u200B-\u200D\uFEFF]/g, "")
    .replace(/^(rs\.?|inr)/i, "")
    .trim();

  if (!cleaned) return null;
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(cleaned)) return null;

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "—";
  }

  const negative = amount < 0;
  const abs = Math.abs(amount);
  const roundedPaise = Math.round(abs * 100);
  const whole = Math.floor(roundedPaise / 100);
  const paise = roundedPaise % 100;

  const formattedWhole = formatIndianInteger(whole);
  const dec = paise === 0 ? "" : "." + String(paise).padStart(2, "0");

  return `${negative ? "-" : ""}₹${formattedWhole}${dec}`;
}

function formatIndianInteger(n: number): string {
  const s = String(n);
  if (s.length <= 3) return s;
  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRest},${lastThree}`;
}
