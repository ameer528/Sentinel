import { parseAmount } from "./money.ts";
import { clean, parseDate } from "./text.ts";

export const EXPENSE_CATEGORIES = [
  "Rent", "Utilities", "Stock", "Salaries", "Marketing", "Transport", "Software", "Other",
] as const;
const MAX_MINOR = 2_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

export function validateExpense(raw: Record<string, unknown>, now: Date = new Date()) {
  const errors: string[] = [];
  const category = clean(raw.category, 30);
  const description = clean(raw.description, 200);
  const amountMinor = parseAmount(clean(raw.amount, 20));
  const incurredAt = parseDate(clean(raw.incurredDate, 10));

  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) errors.push("Choose a category.");
  if (description.length < 2) errors.push("Description must be at least 2 characters.");
  if (amountMinor === null || amountMinor <= 0 || amountMinor > MAX_MINOR) {
    errors.push("Amount must be greater than zero.");
  }
  if (!incurredAt) errors.push("Date is invalid.");
  else if (incurredAt.getTime() > now.getTime() + DAY) errors.push("Date cannot be in the future.");

  if (errors.length > 0 || amountMinor === null || !incurredAt) return { ok: false as const, errors };
  return { ok: true as const, value: { category, description, amountMinor, incurredAt } };
}

/** Adds up expenses per category, biggest first. Whole minor units only. */
export function totalsByCategory(expenses: { category: string; amountMinor: number }[]) {
  const map = new Map<string, number>();
  for (const e of expenses) map.set(e.category, (map.get(e.category) ?? 0) + e.amountMinor);
  return [...map.entries()]
    .map(([category, totalMinor]) => ({ category, totalMinor }))
    .sort((a, b) => b.totalMinor - a.totalMinor);
      }
