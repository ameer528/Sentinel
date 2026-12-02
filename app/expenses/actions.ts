"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { validateExpense } from "@/lib/expense-input";

const fail = (msg: string) => redirect("/expenses?error=" + encodeURIComponent(msg));

export async function recordExpense(formData: FormData) {
  const org = await getCurrentOrg();
  if (!org) fail("No workspace found.");

  const result = validateExpense(Object.fromEntries(formData));
  if (!result.ok) fail(result.errors.join(" "));
  if (!org || !result.ok) return;

  const expense = await db.expense.create({
    data: { ...result.value, orgId: org.id, isDemo: org.isDemo },
  });

  await db.auditLog.create({
    data: {
      orgId: org.id,
      action: "expense.record",
      entity: "Expense",
      entityId: expense.id,
      detail: `${expense.category}: ${expense.description}`,
    },
  });

  revalidatePath("/expenses");
  revalidatePath("/");
  redirect("/expenses?saved=1");
}
