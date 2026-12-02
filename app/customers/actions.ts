"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { validateCustomer } from "@/lib/validate";

export async function createCustomer(formData: FormData) {
  const org = await getCurrentOrg();
  if (!org) redirect("/customers?error=" + encodeURIComponent("No workspace found."));

  const result = validateCustomer(Object.fromEntries(formData));
  if (!result.ok) redirect("/customers?error=" + encodeURIComponent(result.errors.join(" ")));

  const customer = await db.customer.create({
    data: { ...result.value, orgId: org.id, isDemo: org.isDemo },
  });

  await db.auditLog.create({
    data: {
      orgId: org.id,
      action: "customer.create",
      entity: "Customer",
      entityId: customer.id,
      detail: customer.name,
    },
  });

  revalidatePath("/customers");
  redirect("/customers?saved=1");
}
