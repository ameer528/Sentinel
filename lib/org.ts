import { redirect } from "next/navigation";
import { db } from "./db";
import { requireUser } from "./auth";

// The current organisation is the one the signed-in user belongs to.
// Every page and action calls this, so data can only be reached through a valid sign-in.
export async function getCurrentOrg() {
  const user = await requireUser();
  const membership = await db.membership.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: { org: true },
  });
  if (!membership) redirect("/login?error=" + encodeURIComponent("This account has no workspace."));
  return membership.org;
}
