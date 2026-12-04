import { db } from "./db";
import { summarizeInvoices } from "./reports.ts";
import { parsePolicy } from "./approvals.ts";
import type { AgentContext } from "./agent-tools.ts";

/** Loads one organisation's records. Every query is limited to that organisation. */
export async function loadAgentContext(orgId: string, currency: string, orgType: string): Promise<AgentContext> {
  const isWeb3 = orgType === "web3_startup" || orgType === "dao";

  const [invoices, payments, expenses, settings] = await Promise.all([
    db.invoice.findMany({ where: { orgId }, include: { customer: true, items: true, payments: true } }),
    db.payment.findMany({ where: { orgId }, select: { amountMinor: true, receivedAt: true } }),
    db.expense.findMany({ where: { orgId }, select: { category: true, description: true, amountMinor: true, incurredAt: true } }),
    db.orgSetting.findMany({ where: { orgId, key: { startsWith: "approval." } } }),
  ]);
  const now = new Date();
  const { rows } = summarizeInvoices(
    invoices.map((i) => ({
      id: i.id,
      number: i.number,
      customerName: i.customer.name,
      dueDate: i.dueDate,
      items: i.items,
      payments: i.payments,
    })),
    now,
  );
  const policy = parsePolicy(Object.fromEntries(settings.map((s) => [s.key, s.value])));

  if (!isWeb3) return { currency, now, invoices: rows, payments, expenses, policy };

  const [wallets, txs, alerts, pendingApprovals] = await Promise.all([
    db.wallet.findMany({ where: { orgId }, select: { id: true, name: true, label: true, network: true, isDemo: true } }),
    db.transaction.findMany({
      where: { orgId },
      include: { wallet: { select: { name: true } }, category: { select: { name: true } } },
      orderBy: { blockTime: "desc" },
      take: 500,
    }),
    db.riskAlert.findMany({
      where: { orgId, status: "open" },
      include: { wallet: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    db.approvalRequest.count({ where: { orgId, status: "pending_approval" } }),
  ]);

  return {
    currency,
    now,
    invoices: rows,
    payments,
    expenses,
    policy,
    isWeb3: true,
    treasury: {
      wallets,
      txs: txs.map((t) => ({
        walletName: t.wallet.name,
        direction: t.direction,
        type: t.type,
        tokenMint: t.tokenMint,
        symbol: t.symbol,
        amountRaw: t.amountRaw,
        decimals: t.decimals,
        blockTime: t.blockTime,
        category: t.category?.name ?? null,
        isDemo: t.isDemo,
      })),
      alerts: alerts.map((a) => ({
        walletName: a.wallet?.name ?? null,
        severity: a.severity,
        title: a.title,
        whatHappened: a.whatHappened,
        evidence: a.evidence,
        whyItMatters: a.whyItMatters,
        toVerify: a.toVerify,
        isDemo: a.isDemo,
      })),
      pendingApprovals,
    },
  };
}
