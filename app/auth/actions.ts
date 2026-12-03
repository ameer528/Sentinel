"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { endSession, startSession } from "@/lib/auth";
import { validateLogin, validateSignup } from "@/lib/auth-input";
import { createLimiter } from "@/lib/rate-limit";

const loginLimiter = createLimiter(5, 10 * 60 * 1000);
const signupLimiter = createLimiter(5, 60 * 60 * 1000);
const demoLimiter = createLimiter(30, 10 * 60 * 1000);

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

async function clientKey(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
}

async function createAccount(v: { name: string; email: string; passwordHash: string; orgName: string; orgType: string; currency: string }) {
  try {
    return await db.user.create({
      data: {
        email: v.email,
        name: v.name,
        passwordHash: v.passwordHash,
        memberships: {
          create: {
            role: "owner",
            org: { create: { name: v.orgName, type: v.orgType, currency: v.currency, isDemo: false } },
          },
        },
      },
      include: { memberships: true },
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return null; // email already taken
    throw e;
  }
}

export async function signup(formData: FormData) {
  const key = await clientKey();
  if (!signupLimiter.hit(key).allowed) fail("/signup", "Too many attempts. Please wait a while and try again.");

  const result = validateSignup(Object.fromEntries(formData));
  if (!result.ok) fail("/signup", result.errors.join(" "));
  const v = result.value;

  const passwordHash = await hashPassword(v.password);
  const user = await createAccount({ ...v, passwordHash });
  if (!user) fail("/signup", "An account with this email already exists. Try signing in.");

  await db.auditLog.create({
    data: { orgId: user.memberships[0].orgId, userId: user.id, action: "user.signup", entity: "User", entityId: user.id },
  });

  await startSession(user);
  redirect("/");
}

export async function login(formData: FormData) {
  const result = validateLogin(Object.fromEntries(formData));
  if (!result.ok) fail("/login", "Enter your email and password.");
  const { email, password } = result.value;

  const limitKey = `${await clientKey()}:${email}`;
  const gate = loginLimiter.hit(limitKey);
  if (!gate.allowed) fail("/login", `Too many attempts. Try again in ${Math.ceil(gate.retryAfterSec / 60)} minute(s).`);

  const user = await db.user.findUnique({ where: { email } });
  let ok = false;
  if (user) {
    ok = await verifyPassword(password, user.passwordHash);
  } else {
    await hashPassword(password); // spend similar time so unknown emails cannot be detected by speed
  }
  if (!user || !ok) fail("/login", "Email or password is incorrect.");

  loginLimiter.reset(limitKey);
  await startSession(user);

  const membership = await db.membership.findFirst({ where: { userId: user.id } });
  if (membership) {
    await db.auditLog.create({
      data: { orgId: membership.orgId, userId: user.id, action: "user.login", entity: "User", entityId: user.id },
    });
  }
  redirect("/");
}

export async function demoLogin() {
  if (!demoLimiter.hit(await clientKey()).allowed) fail("/login", "Too many demo requests. Please wait a few minutes.");
  const user = await db.user.findUnique({ where: { email: "demo@sentinel.local" } });
  if (!user) fail("/login", "The demo workspace is not loaded yet.");
  await startSession(user);
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/login");
      }
