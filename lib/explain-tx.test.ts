import test from "node:test";
import assert from "node:assert/strict";
import { describeStoredTx, findSignature, shortSig } from "./explain-tx.ts";

const SIG = "5".repeat(88);

test("finds a signature inside a question", () => {
  assert.equal(findSignature(`Explain this transaction ${SIG}`), SIG);
  assert.equal(findSignature(`what is ${SIG}?`), SIG);
});

test("ignores short text and addresses", () => {
  assert.equal(findSignature("Which wallets have unusual activity?"), null);
  assert.equal(findSignature("FXdhtN7KZfQjGugT6HkVvpLmsPAiPPr33VH17VSvzY8P"), null);
});

test("ignores strings with characters base58 never uses", () => {
  assert.equal(findSignature("0".repeat(88)), null);
});

test("shortens signatures", () => {
  assert.equal(shortSig("abcdefghijklmnopqrstuvwxyz"), "abcd…wxyz");
  assert.equal(shortSig("abc"), "abc");
});

const base = {
  signature: SIG,
  walletName: "Operations",
  network: "devnet",
  direction: "outgoing",
  type: "outgoing_transfer",
  amountText: "12.5 SOL",
  blockTime: new Date("2026-12-04T10:30:00Z"),
  category: null,
  isDemo: false,
};

test("describes a saved transaction", () => {
  const text = describeStoredTx(base);
  assert.match(text, /Outgoing transfer \(outgoing\)/);
  assert.match(text, /Amount: 12.5 SOL/);
  assert.match(text, /2026-12-04 10:30 UTC/);
  assert.match(text, /Uncategorised/);
  assert.match(text, /saved from the blockchain/);
});

test("labels demo records clearly", () => {
  assert.match(describeStoredTx({ ...base, isDemo: true }), /DEMO sample record/);
});

test("does not invent an amount", () => {
  const text = describeStoredTx({ ...base, type: "other", direction: "unknown", amountText: "" });
  assert.match(text, /did not record an amount/);
  assert.doesNotMatch(text, /Amount: \d/);
});
