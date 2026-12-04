import test from "node:test";
import assert from "node:assert/strict";
import {
  validateWallet, validateCategoryName, toRecord, summarizeTransactions, buildCsv, csvCell, stablecoinSymbol,
  type StoredTx,
} from "./treasury.ts";
import type { ClassifiedTx } from "./classify.ts";

const ADDR = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

test("wallet validation", () => {
  const ok = validateWallet({ name: "Ops wallet", address: ADDR, network: "devnet", label: "Operations", customLabel: "" });
  assert.equal(ok.ok, true);
  const custom = validateWallet({ name: "Grants", address: ADDR, network: "mainnet-beta", label: "", customLabel: "Grants & Fund" });
  assert.equal(custom.ok, true);
  if (custom.ok) assert.equal(custom.value.label, "Grants & Fund");
  assert.equal(validateWallet({ name: "X", address: ADDR, network: "devnet", label: "Operations" }).ok, false);
  assert.equal(validateWallet({ name: "Ops", address: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F", network: "devnet", label: "Operations" }).ok, false);
  assert.equal(validateWallet({ name: "Ops", address: ADDR, network: "testnet", label: "Operations" }).ok, false);
  assert.equal(validateWallet({ name: "Ops", address: ADDR, network: "devnet", label: "NotAThing" }).ok, false);
  assert.equal(validateWallet({ name: "Ops", address: ADDR, network: "devnet", label: "", customLabel: "<script>" }).ok, false);
});

test("category names", () => {
  assert.equal(validateCategoryName("Legal & Audit").ok, true);
  assert.equal(validateCategoryName("x").ok, false);
  assert.equal(validateCategoryName("<b>hi</b>").ok, false);
});

test("only exact known mints count as stablecoins", () => {
  assert.equal(stablecoinSymbol(USDC), "USDC");
  assert.equal(stablecoinSymbol("SomeRandomToken111111111111111111111111111"), null);
});

const ct = (o: Partial<ClassifiedTx>): ClassifiedTx => ({
  signature: "s", blockTime: 1, failed: false, type: "other", direction: "none", solDeltaLamports: 0n,
  preBalanceLamports: null, feeLamports: 0n, tokenDeltas: [], counterparty: null, programs: [], explanation: "", evidence: [], ...o,
});

test("records: SOL, token and unlabelled transactions", () => {
  const out = toRecord(ct({ type: "outgoing_transfer", direction: "outgoing", solDeltaLamports: -1_500_000_000n }));
  assert.deepEqual(out, { direction: "outgoing", type: "outgoing_transfer", tokenMint: null, symbol: "SOL", amountRaw: "1500000000", decimals: 9 });
  const tok = toRecord(ct({ type: "token_transfer", direction: "incoming", tokenDeltas: [{ mint: USDC, rawDelta: 25_000_000n, decimals: 6 }] }));
  assert.equal(tok.symbol, "USDC");
  assert.equal(tok.amountRaw, "25000000");
  const swap = toRecord(ct({ type: "swap" }));
  assert.equal(swap.direction, "unknown");
  assert.equal(swap.amountRaw, "0");
});

const d = (daysAgo: number) => new Date(Date.UTC(2026, 11, 3) - daysAgo * 86_400_000);
const stx = (o: Partial<StoredTx>): StoredTx => ({
  direction: "outgoing", type: "outgoing_transfer", tokenMint: null, amountRaw: "0", decimals: 9, blockTime: d(1), category: null, ...o,
});

test("summaries add up exactly and respect the period", () => {
  const txs: StoredTx[] = [
    stx({ direction: "incoming", type: "incoming_transfer", amountRaw: "100000000000", blockTime: d(10) }),
    stx({ amountRaw: "12000000000", category: "Development", blockTime: d(2) }),
    stx({ amountRaw: "8000000000", category: "Marketing", blockTime: d(3) }),
    stx({ amountRaw: "3000000000", blockTime: d(1) }),
    stx({ type: "token_transfer", direction: "incoming", tokenMint: USDC, amountRaw: "25000000", decimals: 6, blockTime: d(2) }),
  ];
  const all = summarizeTransactions(txs, null);
  assert.equal(all.count, 5);
  assert.equal(all.incomingLamports, 100_000_000_000n);
  assert.equal(all.outgoingLamports, 23_000_000_000n);
  assert.equal(all.netLamports, 77_000_000_000n);
  assert.equal(all.spendingByCategory[0].category, "Development");
  assert.equal(all.spendingByCategory.find((c) => c.category === "Uncategorised")?.lamports, 3_000_000_000n);
  assert.equal(all.tokenMoves, 1);
  assert.equal(all.tokens[0].symbol, "USDC");

  const week = summarizeTransactions(txs, d(7));
  assert.equal(week.count, 4);
  assert.equal(week.incomingLamports, 0n); // the 100 SOL deposit was 10 days ago
  assert.equal(summarizeTransactions([], null).count, 0);
});

test("unknown or broken amounts are ignored, not guessed", () => {
  const s = summarizeTransactions([stx({ amountRaw: "not-a-number" }), stx({ type: "swap", direction: "unknown", amountRaw: "0" })], null);
  assert.equal(s.outgoingLamports, 0n);
  assert.equal(s.count, 2);
});

test("CSV escaping and formula-injection protection", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.equal(buildCsv(["a", "b"], [["1", "x,y"]]), 'a,b\r\n1,"x,y"\r\n');
});
