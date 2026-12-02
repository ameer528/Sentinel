import test from "node:test";
import assert from "node:assert/strict";
import { summarizeInvoices } from "./reports.ts";

const now = new Date("2026-12-02");
const sample = [
  { id: "1", number: "A", customerName: "X", dueDate: new Date("2026-11-20"),
    items: [{ quantity: 2, unitPriceMinor: 4500000 }], payments: [{ amountMinor: 9000000 }] },
  { id: "2", number: "B", customerName: "Y", dueDate: new Date("2026-11-20"),
    items: [{ quantity: 10, unitPriceMinor: 1250000 }], payments: [{ amountMinor: 5000000 }] },
  { id: "3", number: "C", customerName: "Z", dueDate: new Date("2026-12-14"),
    items: [{ quantity: 1, unitPriceMinor: 4500000 }, { quantity: 1, unitPriceMinor: 300000 }], payments: [] },
];

test("matches the demo seed numbers", () => {
  const s = summarizeInvoices(sample, now);
  assert.deepEqual(s.rows.map((r) => r.status), ["paid", "overdue", "unpaid"]);
  assert.equal(s.rows[1].balanceMinor, 7500000);
  assert.equal(s.outstandingMinor, 7500000 + 4800000);
  assert.equal(s.overdueCount, 1);
});

test("empty list gives zeros", () => {
  const s = summarizeInvoices([], now);
  assert.equal(s.outstandingMinor, 0);
  assert.equal(s.rows.length, 0);
});
