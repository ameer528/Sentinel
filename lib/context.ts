import { redirect } from "next/navigation";
import { db } from "./db";
import { requireUser } from "./auth";

// Who is signed in, which organisation they work in, and their role there.
export async function getContext() {
  const user = await requireUser();
  const membership = await db.membership.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: { org: true },
  });
  if (!membership) redirect("/login?error=" + encodeURIComponent("This account has no workspace."));
  return { user, org: membership.org, role: membership.role };
}
