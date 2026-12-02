import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

async function main() {
  // Reset: remove only previous DEMO organisations and the demo user.
  await db.organisation.deleteMany({ where: { isDemo: true } });
  await db.user.deleteMany({ where: { email: "demo@sentinel.local" } });

  const user = await db.user.create({
    data: {
      email: "demo@sentinel.local",
      name: "Demo Owner",
      passwordHash: "DEMO-ACCOUNT-NO-LOGIN",
    },
  });

  const org = await db.organisation.create({
    data: {
      name: "Demo Corner Store (DEMO DATA)",
      type: "retail",
      isDemo: true,
      memberships: { create: { userId: user.id, role: "owner" } },
    },
  });

  const mk = (name: string, email: string, phone: string) =>
    db.customer.create({ data: { orgId: org.id, name, email, phone, isDemo: true } });
  const amina = await mk("Amina Yusuf (demo)", "amina@example.com", "+000 000 0001");
  const bola = await mk("Bola Traders (demo)", "bola@example.com", "+000 000 0002");
  const chidi = await mk("Chidi Catering (demo)", "chidi@example.com", "+000 000 0003");

  await db.product.createMany({
    data: [
      { orgId: org.id, name: "Rice 50kg bag", priceMinor: 4500000, isDemo: true },
      { orgId: org.id, name: "Cooking oil 5L", priceMinor: 1250000, isDemo: true },
      { orgId: org.id, kind: "service", name: "Local delivery", priceMinor: 300000, isDemo: true },
    ],
  });

  // Invoice 1: fully paid
  const inv1 = await db.invoice.create({
    data: {
      orgId: org.id, customerId: amina.id, number: "DEMO-001",
      issueDate: daysAgo(20), dueDate: daysAgo(6), isDemo: true,
      items: { create: [{ description: "Rice 50kg bag", quantity: 2, unitPriceMinor: 4500000 }] },
    },
  });
  await db.payment.create({
    data: { orgId: org.id, invoiceId: inv1.id, amountMinor: 9000000, reference: "DEMO-REF-1", verified: true, receivedAt: daysAgo(8), isDemo: true },
  });

  // Invoice 2: partially paid, overdue
  const inv2 = await db.invoice.create({
    data: {
      orgId: org.id, customerId: bola.id, number: "DEMO-002",
      issueDate: daysAgo(25), dueDate: daysAgo(10), isDemo: true,
      items: { create: [{ description: "Cooking oil 5L", quantity: 10, unitPriceMinor: 1250000 }] },
    },
  });
  await db.payment.create({
    data: { orgId: org.id, invoiceId: inv2.id, amountMinor: 5000000, reference: "DEMO-REF-2", verified: true, receivedAt: daysAgo(12), isDemo: true },
  });

  // Invoice 3: unpaid, not yet due
  await db.invoice.create({
    data: {
      orgId: org.id, customerId: chidi.id, number: "DEMO-003",
      issueDate: daysAgo(2), dueDate: new Date(Date.now() + 12 * DAY), isDemo: true,
      items: {
        create: [
          { description: "Rice 50kg bag", quantity: 1, unitPriceMinor: 4500000 },
          { description: "Local delivery", quantity: 1, unitPriceMinor: 300000 },
        ],
      },
    },
  });

  await db.expense.createMany({
    data: [
      { orgId: org.id, category: "Rent", description: "Shop rent (demo)", amountMinor: 8000000, incurredAt: daysAgo(15), isDemo: true },
      { orgId: org.id, category: "Utilities", description: "Electricity (demo)", amountMinor: 1200000, incurredAt: daysAgo(9), isDemo: true },
      { orgId: org.id, category: "Stock", description: "Wholesale restock (demo)", amountMinor: 6500000, incurredAt: daysAgo(4), isDemo: true },
    ],
  });

  console.log("Demo retail workspace created. Every record is labelled demo data.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
