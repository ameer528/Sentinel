// Signed session tokens using Web Crypto (works in both the middleware and the server).
// A token is: base64url(payload) + "." + base64url(HMAC-SHA256 signature). It cannot be changed without the secret.

export const COOKIE_NAME = "sentinel_session";
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MIN_SECRET_LENGTH = 32;

export interface SessionPayload { uid: string; exp: number; pv: string }

const enc = new TextEncoder();
const buf = (u: Uint8Array) => u as unknown as BufferSource;

function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(text: string): Uint8Array | null {
  try {
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", buf(enc.encode(secret)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signToken(payload: SessionPayload, secret: string): Promise<string> {
  if (secret.length < MIN_SECRET_LENGTH) throw new Error("Session secret is too short.");
  const body = toB64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), buf(enc.encode(body)));
  return `${body}.${toB64url(new Uint8Array(sig))}`;
}

/** Returns the payload if the signature is valid and the token has not expired. Otherwise null. */
export async function verifyToken(token: string, secret: string, nowMs: number = Date.now()): Promise<SessionPayload | null> {
  if (secret.length < MIN_SECRET_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const sigBytes = fromB64url(sig);
  if (!sigBytes) return null;
  const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), buf(sigBytes), buf(enc.encode(body)));
  if (!valid) return null;
  const bodyBytes = fromB64url(body);
  if (!bodyBytes) return null;
  try {
    const p: unknown = JSON.parse(new TextDecoder().decode(bodyBytes));
    if (typeof p !== "object" || p === null) return null;
    const { uid, exp, pv } = p as Record<string, unknown>;
    if (typeof uid !== "string" || typeof exp !== "number" || typeof pv !== "string") return null;
    if (exp * 1000 <= nowMs) return null;
    return { uid, exp, pv };
  } catch {
    return null;
  }
}
