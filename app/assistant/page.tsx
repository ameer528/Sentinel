import Link from "next/link";
import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { loadAgentContext } from "@/lib/agent-load";
import { askAgent } from "@/lib/agent";
import { clean } from "@/lib/text";
import { canCreate } from "@/lib/approvals";
import { lamportsToSol } from "@/lib/decimal";
import { classifyTransaction, rawToDecimal, TYPE_LABELS } from "@/lib/classify";
import { fetchParsedTransactions } from "@/lib/solana-tx";
import { explorerTx, shortAddress, type Network } from "@/lib/solana";
import { describeStoredTx, findSignature, shortSig } from "@/lib/explain-tx";

export const dynamic = "force-dynamic";

const BUSINESS_SUGGESTIONS = [
  "Which invoices are overdue?",
  "Which customers still owe us?",
  "How much did we receive this week?",
  "What are our largest expenses?",
  "Generate our weekly financial report",
  "Prepare payment reminders",
];

const WEB3_SUGGESTIONS = [
  "Which wallets have unusual activity?",
  "Generate a treasury report",
  "Show our largest outgoing transfers",
  "How much SOL moved this week?",
  "Create a payment request for 450 to RPC Provider Ltd",
];

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

type Explained = { text: string; link: string | null; mode: "saved" | "live" | "none" };

const toNetwork = (n: string): Network => (n === "devnet" ? "devnet" : "mainnet-beta");
const utcFromSec = (sec: number | null) =>
  sec === null ? "unknown time" : new Date(sec * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

// Explains one transaction. Saved records first, then a live lookup on the organisation's own wallets.
async function explainSignature(orgId: string, signature: string): Promise<Explained> {
  const stored = await db.transaction.findFirst({
    where: { orgId, signature },
    include: {
      wallet: { select: { name: true, network: true } },
      category: { select: { name: true } },
    },
  });

  if (stored) {
    const net = toNetwork(stored.wallet.network);
    const raw = /^\d+$/.test(stored.amountRaw) ? BigInt(stored.amountRaw) : null;
    let amountText = "";
    if (raw !== null && raw > 0n) {
      amountText =
        stored.tokenMint === null
          ? `${lamportsToSol(raw)} SOL`
          : `${rawToDecimal(raw, stored.decimals)} ${stored.symbol ?? `token ${shortAddress(stored.tokenMint)}`}`;
    }
    return {
      text: describeStoredTx({
        signature,
        walletName: stored.wallet.name,
        network: stored.wallet.network,
        direction: stored.direction,
        type: stored.type,
        amountText,
        blockTime: stored.blockTime,
        category: stored.category?.name ?? null,
        isDemo: stored.isDemo,
      }),
      link: stored.isDemo ? null : explorerTx(signature, net),
      mode: "saved",
    };
  }

  const wallets = await db.wallet.findMany({
    where: { orgId, isDemo: false },
    select: { name: true, address: true, network: true },
  });
  if (wallets.length === 0) {
    return {
      text:
        `I could not find transaction ${shortSig(signature)} in your saved records, and there are no registered live wallets to check it against. ` +
        "Register the wallet in Treasury and use Sync and analyse, or look the wallet up on the Wallets page.",
      link: null,
      mode: "none",
    };
  }

  const nets: Network[] = [];
  for (const w of wallets) {
    const n = toNetwork(w.network);
    if (!nets.includes(n)) nets.push(n);
  }

  const notes: string[] = [];
  let foundOn: Network | null = null;
  for (const net of nets) {
    const fetched = await fetchParsedTransactions(net, [signature]);
    const parsed = fetched.results[0];
    if (!parsed) {
      if (fetched.error) notes.push(fetched.error);
      continue;
    }
    if (foundOn === null) foundOn = net;
    for (const w of wallets) {
      if (toNetwork(w.network) !== net) continue;
      const c = classifyTransaction(signature, parsed, w.address);
      if (c.type === "other" || c.type === "unknown") continue;
      const lines = [
        `Live lookup on ${net}. This transaction is not saved in SENTINEL.`,
        `• Wallet: ${w.name}`,
        `• What it is: ${TYPE_LABELS[c.type]}`,
        `• ${c.explanation}`,
        ...c.evidence.map((e) => `   - ${e}`),
        `• When: ${utcFromSec(c.blockTime)}`,
        "I only describe what the blockchain data shows. I cannot tell who is behind an address or whether a transaction is legitimate.",
      ];
      return { text: lines.join("\n"), link: explorerTx(signature, net), mode: "live" };
    }
  }

  if (foundOn !== null) {
    return {
      text:
        `Transaction ${shortSig(signature)} exists on ${foundOn}, but it does not involve your registered wallets in a way I can classify, so I will not guess what it was. ` +
        "You can read it on Solana Explorer.",
      link: explorerTx(signature, foundOn),
      mode: "none",
    };
  }
  return {
    text:
      `I could not find transaction ${shortSig(signature)} on the networks your wallets use. It may be a typo, a different network, or the public server may be rate-limiting. Try again in a minute.` +
      (notes.length > 0 ? ` (${notes[0]})` : ""),
    link: null,
    mode: "none",
  };
}

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const question = clean(sp.q, 300);
  const { user, org, role } = await getContext();
  const isWeb3 = org.type === "web3_startup" || org.type === "dao";
  const suggestions = isWeb3 ? WEB3_SUGGESTIONS : BUSINESS_SUGGESTIONS;

  const aiConfigured = Boolean(process.env.OPENAI_API_KEY);
  let result: Awaited<ReturnType<typeof askAgent>> | null = null;
  let explained: Explained | null = null;
  const drafts: { id: string; title: string }[] = [];
  let draftNote: string | null = null;

  const signature = isWeb3 ? findSignature(question) : null;

  if (question && signature) {
    explained = await explainSignature(org.id, signature);
    await db.aiAction.create({
      data: {
        orgId: org.id,
        tool: "explain_transaction",
        input: JSON.stringify({ signature }),
        output: explained.text.slice(0, 2000),
        status: "ok",
      },
    });
  } else if (question) {
    const ctx = await loadAgentContext(org.id, org.currency, org.type);
    result = await askAgent(ctx, question);

    // Record every tool the assistant ran (AI action history).
    for (const t of result.toolsUsed) {
      await db.aiAction.create({
        data: {
          orgId: org.id,
          tool: t.name,
          input: JSON.stringify(t.args),
          output: t.summary.slice(0, 2000),
          status: "ok",
        },
      });
    }

    // Payment proposals are saved as DRAFTS only. A person must still submit and approve them.
    const proposals = result.toolsUsed.flatMap((t) => (t.proposal ? [t.proposal] : [])).slice(0, 3);
    if (proposals.length > 0 && !canCreate(role)) {
      draftNote = "Your role cannot create payment requests, so no draft was saved.";
    } else {
      for (const p of proposals) {
        // Refreshing the page must not create duplicate drafts.
        const existing = await db.approvalRequest.findFirst({
          where: {
            orgId: org.id,
            requestedById: user.id,
            kind: "payment",
            status: "draft",
            title: p.title,
            amountMinor: p.amountMinor,
            createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
          },
        });
        if (existing) {
          drafts.push({ id: existing.id, title: existing.title });
          continue;
        }
        const created = await db.approvalRequest.create({
          data: {
            orgId: org.id,
            requestedById: user.id,
            kind: "payment",
            title: p.title,
            amountMinor: p.amountMinor,
            currency: org.currency,
            status: "draft",
            simulated: true,
            payload: JSON.stringify({ payee: p.payee, purpose: p.purpose, reference: "", source: "assistant" }),
            isDemo: org.isDemo,
          },
        });
        await db.auditLog.create({
          data: {
            orgId: org.id,
            userId: user.id,
            action: "approval.create",
            entity: "ApprovalRequest",
            entityId: created.id,
            detail: `${created.title} (draft, prepared by the assistant)`,
          },
        });
        drafts.push({ id: created.id, title: created.title });
      }
    }
  }

  return (
    <Shell active="Assistant" orgName={org.name} isDemo={org.isDemo}>
      <h2 className="text-lg font-semibold">Assistant</h2>
      <p className="text-xs text-white/40">
        {isWeb3
          ? "Ask about your treasury, unusual activity and payments. Answers come from records saved in SENTINEL. Paste a transaction signature to have it explained."
          : "Ask about your invoices, payments and expenses. Every figure is calculated from your recorded data."}{" "}
        The assistant can prepare drafts but cannot send messages or move money.
      </p>

      <form method="get" className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <input
          name="q"
          defaultValue={question}
          required
          maxLength={300}
          placeholder={isWeb3 ? "Ask SENTINEL, or paste a transaction signature…" : "Ask SENTINEL…"}
          className={input}
        />
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
        >
          Ask
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <a
            key={s}
            href={`/assistant?q=${encodeURIComponent(s)}`}
            className="rounded-full border border-white/10 bg-ink-800 px-3 py-1 text-[11px] text-white/70"
          >
            {s}
          </a>
        ))}
      </div>

      {explained && (
        <section className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full border border-violet-main/40 bg-violet-main/10 px-2 py-0.5 text-violet-soft">
              TRANSACTION EXPLAINER ·{" "}
              {explained.mode === "live" ? "LIVE LOOKUP" : explained.mode === "saved" ? "SAVED RECORD" : "NOT FOUND"}
            </span>
          </div>
          <div className="whitespace-pre-wrap text-sm leading-relaxed">{explained.text}</div>
          {explained.link && (
            <a href={explained.link} target="_blank" rel="noreferrer" className="block text-xs text-violet-soft underline">
              Open on Solana Explorer
            </a>
          )}
        </section>
      )}

      {result && (
        <section className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="rounded-full border border-violet-main/40 bg-violet-main/10 px-2 py-0.5 text-violet-soft">
              {result.mode === "openai" ? "ADVANCED AI · OpenAI" : "BUILT-IN MODE · no AI key used"}
            </span>
            <span className="text-white/40">Question: {question}</span>
          </div>

          {result.note && (
            <div className="rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-xs text-white/60">{result.note}</div>
          )}

          <div className="whitespace-pre-wrap text-sm leading-relaxed">{result.answer}</div>

          {drafts.length > 0 && (
            <div className="space-y-2 rounded-xl border border-violet-main/40 bg-violet-main/10 p-3 text-xs">
              <div className="text-violet-soft">DRAFT saved. Nothing has been paid.</div>
              {drafts.map((d) => (
                <Link key={d.id} href={`/approvals/${d.id}`} className="block underline">
                  {d.title}: open to review and submit for approval
                </Link>
              ))}
            </div>
          )}
          {draftNote && (
            <div className="rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-xs text-white/60">{draftNote}</div>
          )}

          {result.toolsUsed.length > 0 && (
            <div className="border-t border-white/5 pt-3 text-[11px] text-white/40">
              Data tools used:{" "}
              {result.toolsUsed.map((t) => `${t.name}${Object.keys(t.args).length ? ` ${JSON.stringify(t.args)}` : ""}`).join(", ")}
            </div>
          )}
        </section>
      )}

      <p className="text-[11px] text-white/40">
        {aiConfigured
          ? "Advanced AI mode is on: your question and the figures the tools return (including wallet and payment details) are sent to OpenAI to write the answer. Transaction explanations are built by SENTINEL's own rules and are not sent to OpenAI."
          : "Built-in mode: nothing leaves this app. Add an OpenAI key on the server to enable advanced AI mode."}
      </p>
    </Shell>
  );
    }
