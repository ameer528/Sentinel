import { parseAmount, formatAmount } from "./money.ts";
import { clean, parseDate } from "./text.ts";

export const PAYMENT_METHODS = ["cash", "bank_transfer", "card", "mobile_money", "other"] as const;
// The database stores money as a 32-bit integer.
const MAX_MINOR = 2_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

export function validatePayment(raw: Record<string, unknown>, now: Date = new Date()) {
  const errors: string[] = [];
  const invoiceId = clean(raw.invoiceId, 100);
  const amountMinor = parseAmount(clean(raw.amount, 20));
  const method = clean(raw.method, 30);
  const reference = clean(raw.reference, 100);
  const receivedAt = parseDate(clean(raw.receivedDate, 10));

  if (!invoiceId) errors.push("Choose an invoice.");
  if (amountMinor === null || amountMinor <= 0 || amountMinor > MAX_MINOR) {
    errors.push("Amount must be greater than zero.");
  }
  if (!(PAYMENT_METHODS as readonly string[]).includes(method)) errors.push("Choose a payment method.");
  if (!receivedAt) errors.push("Date is invalid.");
  else if (receivedAt.getTime() > now.getTime() + DAY) errors.push("Date cannot be in the future.");

  if (errors.length > 0 || amountMinor === null || !receivedAt) return { ok: false as const, errors };
  return {
    ok: true as const,
    value: { invoiceId, amountMinor, method, reference: reference || null, receivedAt },
  };
}

/** Returns an error message, or null if the amount is acceptable. */
export function checkPaymentAmount(balanceMinor: number, amountMinor: number): string | null {
  if (balanceMinor <= 0) return "This invoice is already fully paid.";
  if (amountMinor > balanceMinor) {
    return `Amount is more than the balance due (${formatAmount(balanceMinor)}).`;
  }
  return null;
}
