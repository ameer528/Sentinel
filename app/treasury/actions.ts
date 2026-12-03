"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { clean } from "@/lib/text";
import { canCreate } from "@/lib/approvals";
import { loadWallet } from "@/lib/solana";
import { fetchParsedTransactions } from "@/lib/solana-tx";
import { classifyTransaction } from "@/lib/classify";
import { detectRisks } from "@/lib/risk";
import { ensureDefaultCategories } from "@/lib/treasury-db";
import { MAX_WALLETS, toRecord, validateCategoryName, validateWallet } from "@/lib/treasury";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function addWallet(formData: FormData) {
  const { user, org, role } = await getContext();
  if (!canCreate(role)) fail("/treasury", "Your role cannot add wallets.");

  const v = validateWallet(Object.fromEntries(formData));
  if (!v.ok) fail("/treasury", v.errors.join(" "));

  const count = await db.wallet.count({ where: { orgId: org.id } });
  if (count >= MAX_WALLETS) fail("/treasury", `You can register up to ${MAX_WALLETS} wallets.`);

  let walletId: string | null = null;
  try {
    const created = await db.wallet.create({ data: { orgId: org.id, ...v.value, isDemo: org.isDemo } });
    walletId = created.id;
  } catch (e) {
    if ((e as { code?: string }).code !== "P2002") throw e;
  }
  if (!walletId) fail("/treasury", "That wallet address is already registered.");

  await db.auditLog.create({
    data: { orgId: org.id, userId: user.id, action: "wallet.add", entity: "Wallet", entityId: walletId, detail: `${v.value.name} (${v.value.network})` },
  });
  revalidatePath("/treasury");
  redirect(`/treasury/${walletId}`);
}

export async function syncWallet(formData: FormData) {
  const { user, org, role } = await getContext();
  const id = clean(formData.get("id"), 100);
  const wallet = await db.wallet.findFirst({ where: { id, orgId: org.id } });
  if (!wallet) fail("/treasury", "Wallet not found.");
  const path = `/treasury/${wallet.id}`;

  if (!canCreate(role)) fail(path, "Your role cannot sync wallets.");
  if (wallet.isDemo) fail(path, "Demo wallets hold sample records only. There is nothing on the blockchain to sync.");

  const network = wallet.network === "devnet" ? "devnet" : "mainnet-beta";
  const loaded = await loadWallet(wallet.address, network).catch((e: unknown) =>
    fail(path, e instanceof Error ? e.message : "Could not reach Solana."),
  );

  const fetched = await fetchParsedTransactions(network, loaded.signatures.map((s) => s.signature));
  const classified = loaded.signatures.map((s, i) => {
    const c = classifyTransaction(s.signature, fetched.results[i], wallet.address);
    return { ...c, blockTime: c.blockTime ?? s.blockTime };
  });

  // Only store transactions we could actually read. Unreadable ones are retried on the next sync.
  const usable = classified.filter((c) => c.type !== "unknown" && c.blockTime !== null);
  await db.transaction.createMany({
    data: usable.map((c) => {
      const r = toRecord(c);
      return {
        orgId: org.id,
        walletId: wallet.id,
        signature: c.signature,
        direction: r.direction,
        type: r.type,
        tokenMint: r.tokenMint,
        symbol: r.symbol,
        amountRaw: r.amountRaw,
        decimals: r.decimals,
        blockTime: new Date((c.blockTime as number) * 1000),
        source: "live",
        isDemo: false,
      };
    }),
    skipDuplicates: true,
  });

  // Save any unusual-activity alerts we have not saved before.
  let created = 0;
  for (const a of detectRisks(classified, wallet.address)) {
    const whatHappened = `${a.whatHappened} (${a.when})`;
    const exists = await db.riskAlert.findFirst({
      where: { orgId: org.id, walletId: wallet.id, title: a.title, whatHappened },
    });
    if (exists) continue;
    const tx = await db.transaction.findFirst({ where: { walletId: wallet.id, signature: a.signatures[0] } });
    await db.riskAlert.create({
      data: {
        orgId: org.id,
        walletId: wallet.id,
        transactionId: tx?.id ?? null,
        severity: a.severity,
        title: a.title,
        whatHappened,
        evidence: a.evidence.join("\n"),
        whyItMatters: a.whyItMatters,
        toVerify: a.toVerify.join("\n"),
        isDemo: false,
      },
    });
    created++;
  }

  await db.auditLog.create({
    data: {
      orgId: org.id,
      userId: user.id,
      action: "wallet.sync",
      entity: "Wallet",
      entityId: wallet.id,
      detail: `${usable.length} transactions read, ${created} new alert(s)`,
    },
  });

  revalidatePath("/treasury");
  const warn = fetched.error ? `&warn=${encodeURIComponent(fetched.error)}` : "";
  redirect(`${path}?synced=${usable.length}&alerts=${created}${warn}`);
}

export async function setCategory(formData: FormData) {
  const { user, org, role } = await getContext();
  if (!canCreate(role)) fail("/treasury", "Your role cannot categorise transactions.");

  const txId = clean(formData.get("txId"), 100);
  const catId = clean(formData.get("categoryId"), 100);
  const tx = await db.transaction.findFirst({ where: { id: txId, orgId: org.id } });
  if (!tx) fail("/treasury", "Transaction not found.");
  const path = `/treasury/${tx.walletId}`;

  let categoryId: string | null = null;
  if (catId) {
    const cat = await db.transactionCategory.findFirst({ where: { id: catId, orgId: org.id } });
    if (!cat) fail(path, "Category not found.");
    categoryId = cat.id;
  }

  await db.transaction.update({ where: { id: tx.id }, data: { categoryId } });
  await db.auditLog.create({
    data: { orgId: org.id, userId: user.id, action: "transaction.categorize", entity: "Transaction", entityId: tx.id, detail: categoryId ?? "none" },
  });
  revalidatePath("/treasury");
  redirect(path);
}

export async function addCategory(formData: FormData) {
  const { org, role } = await getContext();
  if (!canCreate(role)) fail("/treasury", "Your role cannot add categories.");
  const v = validateCategoryName(formData.get("name"));
  if (!v.ok) fail("/treasury", "Category names use 2 to 30 letters, numbers, spaces, & or -.");

  await ensureDefaultCategories(org.id);
  await db.transactionCategory.createMany({ data: [{ orgId: org.id, name: v.name }], skipDuplicates: true });
  revalidatePath("/treasury");
  redirect("/treasury?saved=1");
}

export async function setAlertStatus(formData: FormData) {
  const { user, org, role } = await getContext();
  if (!canCreate(role)) fail("/treasury", "Your role cannot change alerts.");

  const id = clean(formData.get("id"), 100);
  const raw = formData.get("status");
  const status = raw === "reviewed" ? "reviewed" : raw === "dismissed" ? "dismissed" : null;
  if (!status) fail("/treasury", "Choose a status.");

  const alert = await db.riskAlert.findFirst({ where: { id, orgId: org.id } });
  if (!alert) fail("/treasury", "Alert not found.");

  await db.riskAlert.update({ where: { id: alert.id }, data: { status } });
  await db.auditLog.create({
    data: { orgId: org.id, userId: user.id, action: `alert.${status}`, entity: "RiskAlert", entityId: alert.id, detail: alert.title },
  });
  revalidatePath("/treasury");
  redirect(alert.walletId ? `/treasury/${alert.walletId}` : "/treasury");
      }
