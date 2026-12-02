import test from "node:test";
import assert from "node:assert/strict";
import { classifyTransaction, rawToDecimal, type ClassifiedTx } from "./classify.ts";
import { detectRisks } from "./risk.ts";

const W = "WalletAddr111111111111111111111111111111111";
const DEST = "DestAddr1111111111111111111111111111111111";
const SENDER = "SenderAddr11111111111111111111111111111111";
const JUP = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";

function mkTx(o: {
  keys: string[]; pre: number[]; post: number[]; fee?: number; err?: unknown;
  instructions?: unknown[]; preTok?: unknown[]; postTok?: unknown[]; blockTime?: number;
}) {
  return {
    blockTime: o.blockTime ?? 1796223468,
    meta: {
      err: o.err ?? null, fee: o.fee ?? 5000, preBalances: o.pre, postBalances: o.post,
      preTokenBalances: o.preTok ?? [], postTokenBalances: o.postTok ?? [], innerInstructions: [],
    },
    transaction: { message: { accountKeys: o.keys.map((pubkey) => ({ pubkey })), instructions: o.instructions ?? [] } },
  };
}
const sysTransfer = (source: string, destination: string, lamports: number) => ({
  program: "system", programId: "11111111111111111111111111111111",
  parsed: { type: "transfer", info: { source, destination, lamports } },
});
const tok = (mint: string, amount: string, decimals = 6) => ({
  accountIndex: 1, mint, owner: W, uiTokenAmount: { amount, decimals, uiAmountString: "x" },
});

test("outgoing SOL transfer (fee excluded from the amount)", () => {
  const tx = mkTx({ keys: [W, DEST], pre: [2_000_000_000, 0], post: [2_000_000_000 - 500_000_000 - 5000, 500_000_000],
    instructions: [sysTransfer(W, DEST, 500_000_000)] });
  const c = classifyTransaction("s1", tx, W);
  assert.equal(c.type, "outgoing_transfer");
  assert.equal(c.direction, "outgoing");
  assert.equal(c.solDeltaLamports, -500_000_000n);
  assert.equal(c.counterparty, DEST);
  assert.equal(c.preBalanceLamports, 2_000_000_000n);
});

test("incoming SOL transfer", () => {
  const tx = mkTx({ keys: [SENDER, W], pre: [5_000_000_000, 1_000_000_000], post: [4_799_995_000, 1_200_000_000],
    instructions: [sysTransfer(SENDER, W, 200_000_000)] });
  const c = classifyTransaction("s2", tx, W);
  assert.equal(c.type, "incoming_transfer");
  assert.equal(c.solDeltaLamports, 200_000_000n);
  assert.equal(c.counterparty, SENDER);
});

test("token transfer out", () => {
  const tx = mkTx({ keys: [W, DEST], pre: [1_000_000_000, 0], post: [999_995_000, 0],
    preTok: [tok("MintM", "5000000")], postTok: [tok("MintM", "2000000")] });
  const c = classifyTransaction("s3", tx, W);
  assert.equal(c.type, "token_transfer");
  assert.equal(c.direction, "outgoing");
  assert.equal(c.tokenDeltas[0].rawDelta, -3_000_000n);
  assert.match(c.explanation, /Sent 3 of token/);
});

test("swap is only labelled when a known DEX program is present", () => {
  const dexIx = [{ programId: JUP, accounts: [], data: "x" }];
  const base = { keys: [W, DEST], pre: [2_000_000_000, 0], post: [1_000_000_000, 0],
    preTok: [] as unknown[], postTok: [tok("MintM", "9000000")] };
  assert.equal(classifyTransaction("s4", mkTx({ ...base, instructions: dexIx }), W).type, "swap");
  assert.notEqual(classifyTransaction("s5", mkTx({ ...base, instructions: [] }), W).type, "swap");
});

test("failed transaction is 'other' and says no funds moved", () => {
  const tx = mkTx({ keys: [W], pre: [1_000_000_000], post: [999_995_000], err: { InstructionError: [0, "Custom"] } });
  const c = classifyTransaction("s6", tx, W);
  assert.equal(c.failed, true);
  assert.equal(c.type, "other");
  assert.match(c.explanation, /failed/);
});

test("garbage input is 'unknown', never invented", () => {
  assert.equal(classifyTransaction("s7", null, W).type, "unknown");
  assert.equal(classifyTransaction("s8", { meta: {} }, W).type, "unknown");
});

test("token account creation is labelled as such", () => {
  const tx = mkTx({ keys: [W, DEST], pre: [1_000_000_000, 0], post: [997_950_000, 2_039_280],
    instructions: [{ program: "spl-associated-token-account", programId: "ATok", parsed: { type: "create", info: {} } }] });
  assert.equal(classifyTransaction("s9", tx, W).type, "token_account_op");
});

test("raw token amounts format exactly", () => {
  assert.equal(rawToDecimal(1_500_000n, 6), "1.5");
  assert.equal(rawToDecimal(-3_000_000n, 6), "-3");
  assert.equal(rawToDecimal(5n, 6), "0.000005");
  assert.equal(rawToDecimal(42n, 0), "42");
});

// ---- risk rules ----
const ct = (o: Partial<ClassifiedTx>): ClassifiedTx => ({
  signature: "sig" + Math.random(), blockTime: 1796223468, failed: false, type: "other", direction: "none",
  solDeltaLamports: 0n, preBalanceLamports: null, feeLamports: 5000n, tokenDeltas: [], counterparty: null,
  programs: [], explanation: "", evidence: [], ...o,
});

test("large outgoing transfer fires with evidence", () => {
  const a = detectRisks([ct({ type: "outgoing_transfer", solDeltaLamports: -1_500_000_000n, preBalanceLamports: 2_000_000_000n, counterparty: DEST })], W);
  assert.equal(a.length, 1);
  assert.equal(a[0].rule, "large_outgoing");
  assert.equal(a[0].severity, "medium");
  assert.ok(a[0].evidence.some((e) => e.includes("75%")));
  assert.ok(a[0].toVerify.length >= 2);
  assert.equal(a[0].wallet, W);
});

test("large outgoing: 90%+ is high; small share or tiny amount does not fire", () => {
  const high = detectRisks([ct({ type: "outgoing_transfer", solDeltaLamports: -1_900_000_000n, preBalanceLamports: 2_000_000_000n })], W);
  assert.equal(high[0].severity, "high");
  assert.equal(detectRisks([ct({ type: "outgoing_transfer", solDeltaLamports: -100_000_000n, preBalanceLamports: 10_000_000_000n })], W).length, 0);
  assert.equal(detectRisks([ct({ type: "outgoing_transfer", solDeltaLamports: -50_000_000n, preBalanceLamports: 60_000_000n })], W).length, 0);
});

test("burst fires for 5 in 5 minutes, not for 5 across 2 hours", () => {
  const close = [0, 60, 120, 180, 240].map((s) => ct({ blockTime: 1_796_000_000 + s }));
  assert.equal(detectRisks(close, W).some((a) => a.rule === "burst"), true);
  const spread = [0, 1800, 3600, 5400, 7200].map((s) => ct({ blockTime: 1_796_000_000 + s }));
  assert.equal(detectRisks(spread, W).some((a) => a.rule === "burst"), false);
});

test("repeated failures need 3", () => {
  assert.equal(detectRisks([ct({ failed: true }), ct({ failed: true })], W).length, 0);
  const a = detectRisks([ct({ failed: true }), ct({ failed: true }), ct({ failed: true, blockTime: 1796223999 })], W);
  assert.equal(a.some((x) => x.rule === "repeated_failures"), true);
});

test("dust deposits need 3 transfers from 2+ senders", () => {
  const d = (s: string) => ct({ type: "incoming_transfer", solDeltaLamports: 1000n, counterparty: s });
  assert.equal(detectRisks([d("A"), d("B")], W).length, 0);
  assert.equal(detectRisks([d("A"), d("A"), d("A")], W).length, 0);
  const a = detectRisks([d("A"), d("B"), d("C")], W);
  assert.equal(a[0].rule, "dust_deposits");
  assert.match(a[0].whyItMatters, /not proof/);
});

test("no activity means no alerts", () => {
  assert.deepEqual(detectRisks([], W), []);
});
