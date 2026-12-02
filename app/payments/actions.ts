"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { validatePayment, checkPaymentAmount } from "@/lib/payment-input";
import { summarizeInvoices } from "@/lib/reports";

const fail = (msg: string) => redirect("/payments?error=" + encodeURIComponent(msg));

export async function recordPayment(formData: FormData) {
  const org = await getCurrentOrg();
  if (!org) fail("No workspace found.");

  const result = validatePayment(Object.fromEntries(formData));
  if (!result.ok) fail(result.errors.join(" "));
  if (!org || !result.ok) return;

  // Data isolation: the invoice must belong to this organisation.
  const invoice = await db.invoice.findFirst({
    where: { id: result.value.invoiceId, orgId: org.id },
    include: { customer: true, items: true, payments: true },
  });
  if (!invoice) fail("Invoice not found.");
  if (!invoice) return;

  const row = summarizeInvoices(
    [
      {
        id: invoice.id,
        number: invoice.number,
        customerName: invoice.customer.name,
        dueDate: invoice.dueDate,
        items: invoice.items,
        payments: invoice.payments,
      },
    ],
    new Date(),
  ).rows[0];

  const amountError = checkPaymentAmount(row.balanceMinor, result.value.amountMinor);
  if (amountError) fail(amountError);

  // Duplicate protection 1: same reference already used.
  if (result.value.reference) {
    const sameRef = await db.payment.findFirst({
      where: { orgId: org.id, reference: result.value.reference },
    });
    if (sameRef) fail("A payment with this reference already exists.");
  }

  // Duplicate protection 2: identical payment in the last minute (double tap).
  const recent = await db.payment.findFirst({
    where: {
      orgId: org.id,
      invoiceId: invoice.id,
      amountMinor: result.value.amountMinor,
      createdAt: { gte: new Date(Date.now() - 60_000) },
    },
  });
  if (recent) fail("This looks like a duplicate of a payment recorded a moment ago.");

  const payment = await db.payment.create({
    data: {
      orgId: org.id,
      invoiceId: invoice.id,
      amountMinor: result.value.amountMinor,
      method: result.value.method,
      reference: result.value.reference,
      receivedAt: result.value.receivedAt,
      verified: false,
      isDemo: org.isDemo,
    },
  });

  await db.auditLog.create({
    data: {
      orgId: org.id,
      action: "payment.record",
      entity: "Payment",
      entityId: payment.id,
      detail: `${invoice.number}, ${result.value.amountMinor} minor units, ${result.value.method}`,
    },
  });

  revalidatePath("/payments");
  revalidatePath("/invoices");
  revalidatePath("/");
  redirect("/payments?saved=1");
}

export async function verifyPayment(formData: FormData) {
  const org = await getCurrentOrg();
  const id = String(formData.get("id") ?? "");
  if (!org || !id) return;

  const payment = await db.payment.findFirst({ where: { id, orgId: org.id } });
  if (!payment || payment.verified) return;

  await db.payment.update({ where: { id: payment.id }, data: { verified: true } });
  await db.auditLog.create({
    data: { orgId: org.id, action: "payment.verify", entity: "Payment", entityId: payment.id },
  });
  revalidatePath("/payments");
        }
