import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { db } from "./db";
import { COOKIE_NAME, SESSION_SECONDS, signToken, verifyToken } from "./session";

function secret(): string | null {
  const s = process.env.SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

// A short fingerprint of the password hash. If the password changes, old sessions stop working.
const fingerprint = (hash: string) => createHash("sha256").update(hash).digest("hex").slice(0, 16);

export async function startSession(user: { id: string; passwordHash: string }) {
  const s = secret();
  if (!s) throw new Error("SESSION_SECRET is missing or shorter than 32 characters.");
  const token = await signToken(
    { uid: user.id, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS, pv: fingerprint(user.passwordHash) },
    s,
  );
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE_NAME);
}

export async function getSessionUser() {
  const s = secret();
  if (!s) return null;
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifyToken(token, s);
  if (!payload) return null;
  const user = await db.user.findUnique({ where: { id: payload.uid } });
  if (!user || fingerprint(user.passwordHash) !== payload.pv) return null;
  return user;
}

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}
