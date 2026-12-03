import test from "node:test";
import assert from "node:assert/strict";
import { signToken, verifyToken, type SessionPayload } from "./session.ts";
import { hashPassword, verifyPassword } from "./password.ts";
import { createLimiter } from "./rate-limit.ts";
import { validateSignup, validateLogin } from "./auth-input.ts";

const SECRET = "a-test-secret-that-is-definitely-long-enough-123";
const payload = (over: Partial<SessionPayload> = {}): SessionPayload => ({
  uid: "user1", exp: Math.floor(Date.now() / 1000) + 3600, pv: "abc123", ...over,
});

test("a signed session verifies and returns the same data", async () => {
  const p = payload();
  const token = await signToken(p, SECRET);
  assert.deepEqual(await verifyToken(token, SECRET), p);
});

test("tampered, wrong-secret, expired and malformed tokens are rejected", async () => {
  const token = await signToken(payload(), SECRET);
  const [body, sig] = token.split(".");
  const forged = Buffer.from(JSON.stringify(payload({ uid: "someone-else" }))).toString("base64url");
  assert.equal(await verifyToken(`${forged}.${sig}`, SECRET), null); // changed data, old signature
  assert.equal(await verifyToken(`${body}.${sig.slice(0, -2)}AA`, SECRET), null); // changed signature
  assert.equal(await verifyToken(token, "another-secret-that-is-also-long-enough-999"), null);
  const expired = await signToken(payload({ exp: Math.floor(Date.now() / 1000) - 10 }), SECRET);
  assert.equal(await verifyToken(expired, SECRET), null);
  assert.equal(await verifyToken("garbage", SECRET), null);
  assert.equal(await verifyToken("a.b.c", SECRET), null);
  assert.equal(await verifyToken("", SECRET), null);
});

test("short secrets are refused", async () => {
  await assert.rejects(signToken(payload(), "short"), /too short/);
  const token = await signToken(payload(), SECRET);
  assert.equal(await verifyToken(token, "short"), null);
});

test("passwords: correct works, wrong fails, hashes are salted", async () => {
  const h1 = await hashPassword("correct horse battery");
  const h2 = await hashPassword("correct horse battery");
  assert.notEqual(h1, h2);
  assert.match(h1, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword("correct horse battery", h1), true);
  assert.equal(await verifyPassword("correct horse batterY", h1), false);
  assert.equal(await verifyPassword("", h1), false);
});

test("the demo placeholder and malformed hashes never verify", async () => {
  assert.equal(await verifyPassword("DEMO-ACCOUNT-NO-LOGIN", "DEMO-ACCOUNT-NO-LOGIN"), false);
  assert.equal(await verifyPassword("x", "scrypt$1$2$3"), false);
  assert.equal(await verifyPassword("x", "scrypt$a$b$c$d$e"), false);
});

test("rate limiter blocks after the limit and recovers after the window", () => {
  const l = createLimiter(3, 60_000);
  const t0 = 1_000_000;
  assert.equal(l.hit("k", t0).allowed, true);
  assert.equal(l.hit("k", t0 + 1).allowed, true);
  assert.equal(l.hit("k", t0 + 2).allowed, true);
  const blocked = l.hit("k", t0 + 3);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0 && blocked.retryAfterSec <= 60);
  assert.equal(l.hit("other", t0 + 3).allowed, true); // other keys unaffected
  assert.equal(l.hit("k", t0 + 61_000).allowed, true); // window passed
  l.reset("k");
  assert.equal(l.hit("k", t0 + 61_001).allowed, true);
});

const goodSignup = {
  name: "Ameer", orgName: "Noctheos Ltd", orgType: "web3_startup", currency: "USD",
  email: "  Ameer@Example.COM ", password: "a-long-safe-password", confirm: "a-long-safe-password",
};

test("signup validation accepts good input and normalizes the email", () => {
  const r = validateSignup(goodSignup);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.email, "ameer@example.com");
});

test("signup validation rejects weak or mismatched input", () => {
  const bad = (over: Record<string, unknown>) => validateSignup({ ...goodSignup, ...over }).ok;
  assert.equal(bad({ password: "short", confirm: "short" }), false);
  assert.equal(bad({ confirm: "different-password-here" }), false);
  assert.equal(bad({ password: "password123", confirm: "password123" }), false);
  assert.equal(bad({ email: "nope" }), false);
  assert.equal(bad({ orgType: "pirate" }), false);
  assert.equal(bad({ currency: "BTC" }), false);
  assert.equal(bad({ name: "A" }), false);
});

test("login validation", () => {
  assert.equal(validateLogin({ email: "a@b.com", password: "x" }).ok, true);
  assert.equal(validateLogin({ email: "a@b.com", password: "" }).ok, false);
  assert.equal(validateLogin({ email: "bad", password: "x" }).ok, false);
  assert.equal(validateLogin({}).ok, false);
});
