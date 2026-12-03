import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const SOL = 1_000_000_000n;

async function main() {
  // Reset: remove only previous DEMO organisations and the demo users.
  await db.organisation.deleteMany({ where: { isDemo: true } });
  await db.user.deleteMany({ where: { email: { in: ["demo@sentinel.local", "demo-web3@sentinel.local"] } } });

  // ============ Demo 1: retail business ============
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

  // ============ Demo 2: Solana Web3 startup ============
  const web3User = await db.user.create({
    data: { email: "demo-web3@sentinel.local", name: "Demo Treasurer", passwordHash: "DEMO-ACCOUNT-NO-LOGIN" },
  });
  const web3Org = await db.organisation.create({
    data: {
      name: "Demo Solana Startup (DEMO DATA)",
      type: "web3_startup",
      isDemo: true,
      memberships: { create: { userId: web3User.id, role: "owner" } },
    },
  });

  const categoryNames = ["Operations", "Payroll", "Marketing", "Development", "Reserves", "Community", "Other"];
  const cats: Record<string, string> = {};
  for (const name of categoryNames) {
    const c = await db.transactionCategory.create({ data: { orgId: web3Org.id, name } });
    cats[name] = c.id;
  }

  // Demo wallets use obviously fake addresses. They are NOT on the blockchain.
  const reserves = await db.wallet.create({
    data: { orgId: web3Org.id, address: "DEMO-RESERVES-WALLET", name: "Reserves (demo)", label: "Reserves", network: "devnet", isDemo: true },
  });
  const operations = await db.wallet.create({
    data: { orgId: web3Org.id, address: "DEMO-OPERATIONS-WALLET", name: "Operations (demo)", label: "Operations", network: "devnet", isDemo: true },
  });
  const payroll = await db.wallet.create({
    data: { orgId: web3Org.id, address: "DEMO-PAYROLL-WALLET", name: "Payroll (demo)", label: "Payroll", network: "devnet", isDemo: true },
  });

  let n = 0;
  const addTx = (walletId: string, direction: "incoming" | "outgoing", sol: number, days: number, category?: string) =>
    db.transaction.create({
      data: {
        orgId: web3Org.id,
        walletId,
        signature: `DEMO-SIG-${++n}`,
        direction,
        type: direction === "incoming" ? "incoming_transfer" : "outgoing_transfer",
        tokenMint: null,
        symbol: "SOL",
        amountRaw: (BigInt(sol) * SOL).toString(),
        decimals: 9,
        blockTime: daysAgo(days),
        categoryId: category ? cats[category] : null,
        source: "demo",
        isDemo: true,
      },
    });

  // Reserves: +500, -100, then a large uncategorised withdrawal of 350 (87% of 400)
  await addTx(reserves.id, "incoming", 500, 20);
  await addTx(reserves.id, "outgoing", 100, 12, "Operations");
  const largeTx = await addTx(reserves.id, "outgoing", 350, 2);

  // Operations: +100, then categorised spending
  await addTx(operations.id, "incoming", 100, 12);
  await addTx(operations.id, "outgoing", 12, 9, "Development");
  await addTx(operations.id, "outgoing", 8, 6, "Marketing");
  await addTx(operations.id, "outgoing", 3, 3, "Operations");

  // Payroll
  await addTx(payroll.id, "incoming", 40, 14);
  await addTx(payroll.id, "outgoing", 15, 7, "Payroll");
  await addTx(payroll.id, "outgoing", 15, 1, "Payroll");

  // A token transfer: the Devnet USDC address is recognised as a stablecoin by exact address.
  await db.transaction.create({
    data: {
      orgId: web3Org.id,
      walletId: operations.id,
      signature: `DEMO-SIG-${++n}`,
      direction: "incoming",
      type: "token_transfer",
      tokenMint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      symbol: "USDC (Devnet)",
      amountRaw: "25000000000",
      decimals: 6,
      blockTime: daysAgo(5),
      categoryId: null,
      source: "demo",
      isDemo: true,
    },
  });

  // An explainable alert that matches the real rule: 350 of 400 SOL = 87%
  await db.riskAlert.create({
    data: {
      orgId: web3Org.id,
      walletId: reserves.id,
      transactionId: largeTx.id,
      severity: "medium",
      title: "Large share of SOL balance sent in one transaction",
      whatHappened: "350 SOL was sent from Reserves (demo).",
      evidence: [
        "Balance before the transaction: 400 SOL.",
        "Amount sent: 350 SOL, which is 87% of that balance.",
        "Threshold used: at least 50% of balance and at least 0.1 SOL.",
        "Demo sample record: not a real blockchain transaction.",
      ].join("\n"),
      whyItMatters:
        "Moving most of a wallet's SOL at once is how a full withdrawal looks. It is also normal for payroll, migrations and treasury rebalancing, so size alone proves nothing.",
      toVerify: [
        "Did someone on your team authorize this transfer?",
        "Do you recognize the destination address?",
        "Does it match a payment request or approval in your records?",
      ].join("\n"),
      isDemo: true,
    },
  });

  // Two pending payment requests for the approval demo
  await db.approvalRequest.create({
    data: {
      orgId: web3Org.id, requestedById: web3User.id, kind: "payment", title: "Pay RPC Provider Ltd (demo)",
      amountMinor: 45000, currency: "USD", status: "pending_approval", simulated: true, isDemo: true,
      payload: JSON.stringify({ payee: "RPC Provider Ltd (demo)", purpose: "Monthly RPC plan", reference: "DEMO-INV-77" }),
    },
  });
  await db.approvalRequest.create({
    data: {
      orgId: web3Org.id, requestedById: web3User.id, kind: "payment", title: "Pay Marketing Agency (demo)",
      amountMinor: 180000, currency: "USD", status: "pending_approval", simulated: true, isDemo: true,
      payload: JSON.stringify({ payee: "Marketing Agency (demo)", purpose: "December campaign", reference: "DEMO-INV-78" }),
    },
  });

  console.log("Demo workspaces created (retail store and Solana startup). Every record is labelled demo data.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
