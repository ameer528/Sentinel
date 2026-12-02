import test from "node:test";
import assert from "node:assert/strict";
import { validateCustomer } from "./validate.ts";

test("accepts a good customer and trims spaces", () => {
  const r = validateCustomer({ name: "  Amina Yusuf ", email: "a@b.com", phone: "+234 801 234" });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.name, "Amina Yusuf");
});

test("rejects short name, bad email, bad phone", () => {
  const r = validateCustomer({ name: "A", email: "nope", phone: "abc" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.errors.length, 3);
});

test("empty optional fields become null", () => {
  const r = validateCustomer({ name: "Bola Traders" });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.email, null);
});

test("long input is cut, control characters removed", () => {
  const r = validateCustomer({ name: "X".repeat(500) + "\u0000" });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.name.length, 120);
});

test("non-text input is rejected safely", () => {
  assert.equal(validateCustomer({ name: { a: 1 } }).ok, false);
});
