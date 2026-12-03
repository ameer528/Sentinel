import test from "node:test";
import assert from "node:assert/strict";
import {
  canTransition, canDecide, canCreate, isApprover, parsePolicy, validatePolicy, checkLimits, DEFAULT_POLICY,
  POLICY_KEYS, solToLamports, minorToPlain, validatePaymentRequest, validateTransferRequest, parseTransferPayload,
  describePayload, STATUS_LABEL,
} from "./approvals.ts";

const ADDR = "So11111111111111111111111111111111111111112";

test("status flow: only legal moves are allowed", () => {
  assert.equal(canTransition("draft", "pending_approval"), true);
  assert.equal(canTransition("pending_approval", "approved"), true);
  assert.equal(canTransition("pending_approval", "rejected"), true);
  assert.equal(canTransition("approved", "simulated"), true);
  // the shortcuts that must never work
  assert.equal(canTransition("draft", "approved"), false);
  assert.equal(canTransition("draft", "simulated"), false);
  assert.equal(canTransition("pending_approval", "simulated"), false);
  assert.equal(canTransition("rejected", "approved"), false);
  assert.equal(canTransition("simulated", "approved"), false);
  assert.equal(canTransition("nonsense", "approved"), false);
  assert.equal(STATUS_LABEL.simulated, "SIMULATED");
});

test("roles", () => {
  assert.equal(canCreate("member"), true);
  assert.equal(canCreate("viewer"), false);
  assert.equal(isApprover("admin"), true);
  assert.equal(isApprover("member"), false);
});

test("who can approve: roles, and no self-approval when a second approver exists", () => {
  const base = { userId: "u1", requesterId: "u2", approverCount: 2 };
  assert.deepEqual(canDecide({ ...base, role: "owner" }), { ok: true, selfApproval: false });
  assert.equal(canDecide({ ...base, role: "member" }).ok, false);
  assert.equal(canDecide({ ...base, role: "viewer" }).ok, false);
  const own = { role: "admin", userId: "u1", requesterId: "u1" };
  assert.equal(canDecide({ ...own, approverCount: 2 }).ok, false);
  assert.deepEqual(canDecide({ ...own, approverCount: 1 }), { ok: true, selfApproval: true });
});

test("policy defaults, parsing and validation", () => {
  assert.deepEqual(parsePolicy({}), DEFAULT_POLICY);
  const p = parsePolicy({ [POLICY_KEYS.perRequest]: "250000", [POLICY_KEYS.daily]: "900000", [POLICY_KEYS.maxSol]: "2500000000" });
  assert.equal(p.perRequestMinor, 250000);
  assert.equal(p.maxSolLamports, 2_500_000_000n);
  assert.deepEqual(parsePolicy({ [POLICY_KEYS.perRequest]: "-5", [POLICY_KEYS.daily]: "abc" }), DEFAULT_POLICY);

  const ok = validatePolicy({ perRequest: "2500.00", daily: "9000.00", maxSol: "2.5" });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.value.maxSolLamports, 2_500_000_000n);
  assert.equal(validatePolicy({ perRequest: "9000", daily: "100", maxSol: "1" }).ok, false);
  assert.equal(validatePolicy({ perRequest: "0", daily: "100", maxSol: "1" }).ok, false);
  assert.equal(validatePolicy({ perRequest: "10", daily: "100", maxSol: "0" }).ok, false);
  assert.equal(minorToPlain(250005), "2500.05");
});

test("spending limits", () => {
  const policy = { perRequestMinor: 100_000, dailyMinor: 250_000, maxSolLamports: 5_000_000_000n };
  assert.deepEqual(checkLimits({ kind: "payment", amountMinor: 100_000 }, policy, 0), []);
  assert.equal(checkLimits({ kind: "payment", amountMinor: 100_001 }, policy, 0).length, 1);
  assert.equal(checkLimits({ kind: "payment", amountMinor: 100_000 }, policy, 200_000).length, 1); // daily exceeded
  assert.deepEqual(checkLimits({ kind: "payment", amountMinor: 100_000 }, policy, null), []); // daily skipped
  assert.deepEqual(checkLimits({ kind: "solana_transfer", lamports: 5_000_000_000n }, policy, 0), []);
  assert.equal(checkLimits({ kind: "solana_transfer", lamports: 5_000_000_001n }, policy, 0).length, 1);
});

test("SOL amounts convert exactly", () => {
  assert.equal(solToLamports("1.5"), 1_500_000_000n);
  assert.equal(solToLamports("0.000000001"), 1n);
  assert.equal(solToLamports("1.0000000001"), null);
  assert.equal(solToLamports("-1"), null);
  assert.equal(solToLamports("1e3"), null);
});

test("payment request validation", () => {
  const ok = validatePaymentRequest({ payee: "Lagos Supplies Ltd", amount: "1250.50", purpose: "Stock", reference: "PO-9" });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.amountMinor, 125050);
    assert.equal(ok.value.title, "Pay Lagos Supplies Ltd");
  }
  assert.equal(validatePaymentRequest({ payee: "X", amount: "10" }).ok, false);
  assert.equal(validatePaymentRequest({ payee: "Someone", amount: "0" }).ok, false);
  assert.equal(validatePaymentRequest({ payee: "Someone", amount: "abc" }).ok, false);
});

test("transfer request validation and preview rows", () => {
  const ok = validateTransferRequest({ to: ADDR, amountSol: "2.50", network: "devnet", memo: "Payroll" });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.lamports, 2_500_000_000n);
    assert.equal(ok.value.payload.amountSol, "2.5");
    const rows = describePayload("solana_transfer", JSON.stringify(ok.value.payload), null, "USD");
    assert.equal(rows[1].value, "2.5 SOL");
    assert.equal(parseTransferPayload(JSON.stringify(ok.value.payload))?.to, ADDR);
  }
  assert.equal(validateTransferRequest({ to: "not-an-address", amountSol: "1", network: "devnet" }).ok, false);
  assert.equal(validateTransferRequest({ to: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F", amountSol: "1", network: "devnet" }).ok, false);
  assert.equal(validateTransferRequest({ to: ADDR, amountSol: "0", network: "devnet" }).ok, false);
  assert.equal(validateTransferRequest({ to: ADDR, amountSol: "1", network: "testnet" }).ok, false);
  assert.equal(parseTransferPayload("garbage"), null);
});

test("payment preview rows", () => {
  const rows = describePayload("payment", JSON.stringify({ payee: "Acme", purpose: "", reference: "R1" }), 125050, "USD");
  assert.equal(rows[0].value, "Acme");
  assert.equal(rows[1].value, "USD 1,250.50");
  assert.equal(rows[2].value, "—");
});
