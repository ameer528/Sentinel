import test from "node:test";
import assert from "node:assert/strict";
import { parseAmount, formatAmount, invoiceTotal, invoiceStatus } from "./money.ts";

test("parseAmount handles valid and invalid input", () => {
  assert.equal(parseAmount("12.34"), 1234);
  assert.equal(parseAmount("12.3"), 1230);
  assert.equal(parseAmount("12"), 1200);
  assert.equal(parseAmount("0.10"), 10);
  assert.equal(parseAmount("abc"), null);
  assert.equal(parseAmount("1.234"), null);
});

test("no floating point errors", () => {
  // 0.1 + 0.2 is the classic float bug
  assert.equal(parseAmount("0.10")! + parseAmount("0.20")!, 30);
});

test("formatAmount", () => {
  assert.equal(formatAmount(1234567), "12,345.67");
  assert.equal(formatAmount(5), "0.05");
  assert.equal(formatAmount(-250), "-2.50");
});

test("invoiceTotal", () => {
  assert.equal(invoiceTotal([{ quantity: 3, unitPriceMinor: 1999 }, { quantity: 1, unitPriceMinor: 500 }]), 6497);
});

test("invoiceStatus", () => {
  const due = new Date("2026-12-10");
  assert.equal(invoiceStatus(1000, 1000, due, new Date("2026-12-20")), "paid");
  assert.equal(invoiceStatus(1000, 0, due, new Date("2026-12-20")), "overdue");
  assert.equal(invoiceStatus(1000, 400, due, new Date("2026-12-01")), "partially_paid");
  assert.equal(invoiceStatus(1000, 0, due, new Date("2026-12-01")), "unpaid");
});
