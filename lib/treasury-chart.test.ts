import test from "node:test";
import assert from "node:assert/strict";
import { dailyFlows, largestFlow, percentOf, totalFlows } from "./treasury-chart.ts";

const now = new Date("2026-12-05T10:00:00Z");
const tx = (over: Partial<Parameters<typeof dailyFlows>[0][number]>) => ({
  direction: "incoming",
  type: "incoming_transfer",
  tokenMint: null,
  amountRaw: "1000000000",
  blockTime: new Date("2026-12-05T01:00:00Z"),
  ...over,
});

test("makes one bucket per day, oldest first, ending today", () => {
  const f = dailyFlows([], 3, now);
  assert.deepEqual(f.map((x) => x.day), ["2026-12-03", "2026-12-04", "2026-12-05"]);
});

test("sums incoming and outgoing SOL per UTC day", () => {
  const f = dailyFlows(
    [
      tx({}),
      tx({ amountRaw: "500000000" }),
      tx({ direction: "outgoing", type: "outgoing_transfer", amountRaw: "250000000", blockTime: new Date("2026-12-04T23:59:59Z") }),
    ],
    3,
    now,
  );
  assert.equal(f[2].incomingLamports, 1_500_000_000n);
  assert.equal(f[1].outgoingLamports, 250_000_000n);
  assert.equal(f[0].incomingLamports, 0n);
});

test("ignores token transfers, other types, bad amounts and days outside the window", () => {
  const f = dailyFlows(
    [
      tx({ tokenMint: "Mint1" }),
      tx({ type: "token_account_op" }),
      tx({ amountRaw: "12.5" }),
      tx({ blockTime: new Date("2026-11-01T00:00:00Z") }),
    ],
    3,
    now,
  );
  assert.deepEqual(totalFlows(f), { incoming: 0n, outgoing: 0n });
});

test("handles lamport amounts above the safe integer limit exactly", () => {
  const f = dailyFlows([tx({ amountRaw: "9007199254740993" })], 1, now);
  assert.equal(f[0].incomingLamports, 9007199254740993n);
});

test("largestFlow and percentOf size bars", () => {
  const f = dailyFlows([tx({ amountRaw: "400" }), tx({ direction: "outgoing", type: "outgoing_transfer", amountRaw: "100" })], 1, now);
  const max = largestFlow(f);
  assert.equal(max, 400n);
  assert.equal(percentOf(400n, max), 100);
  assert.equal(percentOf(100n, max), 25);
  assert.equal(percentOf(0n, max), 0);
  assert.equal(percentOf(5n, 100000n), 1);
  assert.equal(percentOf(5n, 0n), 0);
});
