import { db } from "./db";
import { DEFAULT_LABELS } from "./treasury.ts";

/** Makes sure the standard categories exist for this organisation. Safe to call repeatedly. */
export async function ensureDefaultCategories(orgId: string) {
  await db.transactionCategory.createMany({
    data: DEFAULT_LABELS.map((name) => ({ orgId, name })),
    skipDuplicates: true,
  });
}

/** Stored transactions for one organisation only. */
export async function loadTreasuryTransactions(orgId: string) {
  return db.transaction.findMany({
    where: { orgId },
    include: { wallet: { select: { name: true } }, category: { select: { name: true } } },
    orderBy: { blockTime: "desc" },
    take: 2000,
  });
}
