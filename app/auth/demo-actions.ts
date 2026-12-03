"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { createLimiter } from "@/lib/rate-limit";

const limiter = createLimiter(30, 10 * 60 * 1000);

export async function demoLoginWeb3() {
  const h = await headers();
  const key = (h.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (!limiter.hit(key).allowed) {
    redirect("/login?error=" + encodeURIComponent("Too many demo requests. Please wait a few minutes."));
  }
  const user = await db.user.findUnique({ where: { email: "demo-web3@sentinel.local" } });
  if (!user) redirect("/login?error=" + encodeURIComponent("The Web3 demo workspace is not loaded yet."));
  await startSession(user);
  redirect("/");
}
