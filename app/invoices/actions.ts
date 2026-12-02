"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { validateInvoice, nextInvoiceNumber } from "@/lib/invoice-input";

const fail = (msg: string) => redirect("/invoices/new?error=" + encodeURIComponent(msg));

export async function createInvoice(formData: FormData) {
  const org = await getCurrentOrg();
  if (!org) fail("No workspace found.");

  const result = validateInvoice(Object.fromEntries(formData));
  if (!result.ok) fail(result.errors.join(" "));
  if (!org || !result.ok) return;

  // Data isolation: the customer must belong to this organisation.
  const customer = await db.customer.findFirst({
    where: { id: result.value.customerId, orgId: org.id },
  });
  if (!customer) fail("Customer not found.");
  if (!customer) return;

  let invoiceId: string | null = null;
  for (let attempt = 0; attempt < 3 && !invoiceId; attempt++) {
    const existing = await db.invoice.findMany({ where: { orgId: org.id }, select: { number: true } });
    const number = nextInvoiceNumber(existing.map((e) => e.number));
    try {
      const created = await db.invoice.create({
        data: {
          orgId: org.id,
          customerId: customer.id,
          number,
          issueDate: new Date(),
          dueDate: result.value.dueDate,
          notes: result.value.notes,
          isDemo: org.isDemo,
          items: { create: result.value.items },
        },
      });
      invoiceId = created.id;
    } catch (e) {
      // P2002 = another invoice took this number a moment ago; try the next one.
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  if (!invoiceId) fail("Could not assign an invoice number. Please try again.");
  if (!invoiceId) return;

  await db.auditLog.create({
    data: {
      orgId: org.id,
      action: "invoice.create",
      entity: "Invoice",
      entityId: invoiceId,
      detail: `${customer.name}, ${result.value.items.length} item(s)`,
    },
  });

  revalidatePath("/invoices");
  revalidatePath("/");
  redirect(`/invoices/${invoiceId}`);
                                   }
