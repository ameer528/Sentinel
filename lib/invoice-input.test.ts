import test from "node:test";
import assert from "node:assert/strict";
import { validateInvoice, nextInvoiceNumber } from "./invoice-input.ts";

const good = {
  customerId: "c1",
  dueDate: "2026-12-20",
  item0_desc: "Rice 50kg bag", item0_qty: "2", item0_price: "45000.00",
  item1_desc: "", item1_qty: "", item1_price: "",
};

test("accepts a valid invoice and converts money to minor units", () => {
  const r = validateInvoice(good);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.items.length, 1);
    assert.equal(r.value.items[0].unitPriceMinor, 4500000);
    assert.equal(r.value.dueDate.toISOString().slice(0, 10), "2026-12-20");
  }
});

test("rejects missing customer, bad date, no items", () => {
  const r = validateInvoice({ dueDate: "2026-13-45" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.errors.length, 3);
});

test("rejects half-filled row and bad quantity or price", () => {
  assert.equal(validateInvoice({ ...good, item1_desc: "Oil" }).ok, false);
  assert.equal(validateInvoice({ ...good, item0_qty: "0" }).ok, false);
  assert.equal(validateInvoice({ ...good, item0_qty: "1.5" }).ok, false);
  assert.equal(validateInvoice({ ...good, item0_price: "-5" }).ok, false);
  assert.equal(validateInvoice({ ...good, item0_price: "99999999999" }).ok, false);
});

test("rejects impossible calendar date", () => {
  assert.equal(validateInvoice({ ...good, dueDate: "2026-02-30" }).ok, false);
});

test("invoice numbers continue the sequence and ignore other formats", () => {
  assert.equal(nextInvoiceNumber([]), "INV-0001");
  assert.equal(nextInvoiceNumber(["DEMO-001", "DEMO-002"]), "INV-0001");
  assert.equal(nextInvoiceNumber(["INV-0001", "INV-0009", "DEMO-003"]), "INV-0010");
});
