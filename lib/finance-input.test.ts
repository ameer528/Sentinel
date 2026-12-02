import test from "node:test";
import assert from "node:assert/strict";
import { validatePayment, checkPaymentAmount } from "./payment-input.ts";
import { validateExpense, totalsByCategory } from "./expense-input.ts";

const now = new Date("2026-12-03T12:00:00Z");
const goodPay = { invoiceId: "i1", amount: "250.50", method: "cash", receivedDate: "2026-12-03", reference: " REF-1 " };

test("valid payment converts money and trims reference", () => {
  const r = validatePayment(goodPay, now);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.amountMinor, 25050);
    assert.equal(r.value.reference, "REF-1");
  }
});

test("payment rejects zero, negative, bad method, future date, no invoice", () => {
  assert.equal(validatePayment({ ...goodPay, amount: "0" }, now).ok, false);
  assert.equal(validatePayment({ ...goodPay, amount: "-5" }, now).ok, false);
  assert.equal(validatePayment({ ...goodPay, method: "bitcoin?" }, now).ok, false);
  assert.equal(validatePayment({ ...goodPay, receivedDate: "2027-01-10" }, now).ok, false);
  assert.equal(validatePayment({ ...goodPay, invoiceId: "" }, now).ok, false);
});

test("overpayment and already-paid are blocked", () => {
  assert.equal(checkPaymentAmount(10000, 10000), null);
  assert.equal(checkPaymentAmount(10000, 10001)?.includes("more than the balance"), true);
  assert.equal(checkPaymentAmount(0, 100), "This invoice is already fully paid.");
});

test("expense validation", () => {
  const good = { category: "Rent", description: "Shop rent", amount: "800.00", incurredDate: "2026-12-01" };
  const r = validateExpense(good, now);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.amountMinor, 80000);
  assert.equal(validateExpense({ ...good, category: "Gold bars" }, now).ok, false);
  assert.equal(validateExpense({ ...good, description: "x" }, now).ok, false);
  assert.equal(validateExpense({ ...good, amount: "abc" }, now).ok, false);
});

test("totals by category are exact and sorted", () => {
  const t = totalsByCategory([
    { category: "Rent", amountMinor: 10 },
    { category: "Stock", amountMinor: 40 },
    { category: "Rent", amountMinor: 20 },
  ]);
  assert.deepEqual(t, [
    { category: "Stock", totalMinor: 40 },
    { category: "Rent", totalMinor: 30 },
  ]);
});
