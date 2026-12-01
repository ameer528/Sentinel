// All money is stored as integer minor units (e.g. cents). Never floats.

/** "12.34" -> 1234. Returns null if the text is not a valid amount. */
export function parseAmount(input: string): number | null {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0") || "0");
  if (!Number.isSafeInteger(cents)) return null;
  return m[1] ? -cents : cents;
}

/** 1234 -> "12.34" */
export function formatAmount(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}${whole}.${(abs % 100).toString().padStart(2, "0")}`;
}

export function sumAmounts(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

export interface InvoiceItem { quantity: number; unitPriceMinor: number }

export function invoiceTotal(items: InvoiceItem[]): number {
  return sumAmounts(items.map((i) => i.quantity * i.unitPriceMinor));
}

export type InvoiceStatus = "unpaid" | "partially_paid" | "paid" | "overdue";

export function invoiceStatus(
  totalMinor: number,
  paidMinor: number,
  dueDate: Date,
  now: Date,
): InvoiceStatus {
  if (paidMinor >= totalMinor && totalMinor > 0) return "paid";
  if (now.getTime() > dueDate.getTime()) return "overdue";
  return paidMinor > 0 ? "partially_paid" : "unpaid";
}
