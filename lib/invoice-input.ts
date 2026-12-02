import { parseAmount } from "./money.ts";

export const MAX_ITEMS = 5;
// The database stores money as a 32-bit integer, so one price must stay below this.
const MAX_UNIT_PRICE_MINOR = 2_000_000_000;

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, max);
}

function parseDate(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text ? null : d;
}

export function validateInvoice(raw: Record<string, unknown>) {
  const errors: string[] = [];
  const customerId = clean(raw.customerId, 100);
  const dueDate = parseDate(clean(raw.dueDate, 10));
  const notes = clean(raw.notes, 1000);

  if (!customerId) errors.push("Choose a customer.");
  if (!dueDate) errors.push("Due date is invalid.");

  const items: { description: string; quantity: number; unitPriceMinor: number }[] = [];
  let itemErrors = 0;
  for (let i = 0; i < MAX_ITEMS; i++) {
    const description = clean(raw[`item${i}_desc`], 200);
    const qtyText = clean(raw[`item${i}_qty`], 10);
    const priceText = clean(raw[`item${i}_price`], 20);
    if (!description && !qtyText && !priceText) continue; // empty row, skip

    const quantity = /^\d+$/.test(qtyText) ? Number(qtyText) : NaN;
    const unitPriceMinor = parseAmount(priceText);
    const bad =
      !description ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 100000 ||
      unitPriceMinor === null || unitPriceMinor < 0 || unitPriceMinor > MAX_UNIT_PRICE_MINOR;
    if (bad) {
      errors.push(`Item ${i + 1} is incomplete or invalid.`);
      itemErrors++;
      continue;
    }
    items.push({ description, quantity, unitPriceMinor: unitPriceMinor as number });
  }
  if (items.length === 0 && itemErrors === 0) errors.push("Add at least one item.");

  if (errors.length > 0 || !dueDate) return { ok: false as const, errors };
  return { ok: true as const, value: { customerId, dueDate, notes: notes || null, items } };
}

/** INV-0001, INV-0002 ... Ignores numbers in other formats (e.g. DEMO-001). */
export function nextInvoiceNumber(existing: string[]): string {
  let max = 0;
  for (const n of existing) {
    const m = /^INV-(\d+)$/.exec(n);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `INV-${String(max + 1).padStart(4, "0")}`;
                                      }
