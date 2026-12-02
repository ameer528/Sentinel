import test from "node:test";
import assert from "node:assert/strict";
import { valueInCents, lamportsToSol, parseDec } from "./decimal.ts";
import { isValidSolanaAddress, parseTokenAccounts, parseSignatures, shortAddress } from "./solana.ts";
import { parseTokenPrices } from "./coingecko.ts";

test("lamports convert exactly to SOL text", () => {
  assert.equal(lamportsToSol(0n), "0");
  assert.equal(lamportsToSol(5n), "0.000000005");
  assert.equal(lamportsToSol(1_500_000_000n), "1.5");
  assert.equal(lamportsToSol(123_456_789_012n), "123.456789012");
});

test("USD value is exact and rounds half up", () => {
  assert.equal(valueInCents("1.5", "70.478747156686824083840624901"), 10572n);
  assert.equal(valueInCents("2", "0.5"), 100n);
  assert.equal(valueInCents("1", "0.005"), 1n);
  assert.equal(valueInCents("0.000001", "3"), 0n);
  assert.equal(valueInCents("abc", "3"), null);
  assert.equal(valueInCents("1", "1e-7"), null);
  assert.equal(parseDec("12.50")?.scale, 2);
});

test("address validation", () => {
  assert.equal(isValidSolanaAddress("So11111111111111111111111111111111111111112"), true);
  assert.equal(isValidSolanaAddress("11111111111111111111111111111111"), true);
  assert.equal(isValidSolanaAddress("So1111111111111111111111111111111111111111O"), false); // letter O not allowed
  assert.equal(isValidSolanaAddress("short"), false);
  assert.equal(isValidSolanaAddress(""), false);
  assert.equal(isValidSolanaAddress("0x71C7656EC7ab88b098defB751B7401B5f6d8976F"), false); // Ethereum address
  assert.equal(isValidSolanaAddress("z".repeat(44)), false); // right alphabet, wrong length once decoded
  assert.equal(shortAddress("So11111111111111111111111111111111111111112"), "So11…1112");
});

test("token accounts parse and zero balances are skipped", () => {
  const sample = {
    value: [
      { account: { data: { parsed: { info: { mint: "MintA", tokenAmount: { amount: "1500000", decimals: 6, uiAmountString: "1.5" } } } } } },
      { account: { data: { parsed: { info: { mint: "MintB", tokenAmount: { amount: "0", decimals: 6, uiAmountString: "0" } } } } } },
      { nonsense: true },
    ],
  };
  const t = parseTokenAccounts(sample);
  assert.equal(t.length, 1);
  assert.deepEqual(t[0], { mint: "MintA", uiAmount: "1.5", decimals: 6 });
  assert.deepEqual(parseTokenAccounts(null), []);
});

test("signatures parse with failed flag", () => {
  const s = parseSignatures([
    { signature: "sig1", blockTime: 1796223468, err: null },
    { signature: "sig2", blockTime: null, err: { InstructionError: [0, "Custom"] } },
    { bad: 1 },
  ]);
  assert.equal(s.length, 2);
  assert.equal(s[0].failed, false);
  assert.equal(s[1].failed, true);
  assert.equal(s[1].blockTime, null);
});

test("CoinGecko response from the kit parses; odd formats are ignored", () => {
  const sample = {
    data: {
      type: "simple_token_price",
      attributes: {
        token_prices: {
          So11111111111111111111111111111111111111112: "70.478747156686824083840624901",
          WeirdToken: "1e-7",
          NullToken: null,
        },
        h24_price_change_percentage: { So11111111111111111111111111111111111111112: "-2.319434412162657" },
      },
    },
  };
  const p = parseTokenPrices(sample);
  assert.equal(Object.keys(p).length, 1);
  assert.equal(p["So11111111111111111111111111111111111111112"].change24h, "-2.319434412162657");
  assert.deepEqual(parseTokenPrices({}), {});
  assert.deepEqual(parseTokenPrices(null), {});
});
