import Link from "next/link";
import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { loadAgentContext } from "@/lib/agent-load";
import { askAgent } from "@/lib/agent";
import { clean } from "@/lib/text";
import { canCreate } from "@/lib/approvals";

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

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const question = clean(sp.q, 300);
  const { user, org, role } = await getContext();
  const isWeb3 = org.type === "web3_startup" || org.type === "dao";
  const suggestions = isWeb3 ? WEB3_SUGGESTIONS : BUSINESS_SUGGESTIONS;

  const aiConfigured = Boolean(process.env.OPENAI_API_KEY);
  let result: Awaited<ReturnType<typeof askAgent>> | null = null;
  const drafts: { id: string; title: string }[] = [];
  let draftNote: string | null = null;

  if (question) {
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
          ? "Ask about your treasury, unusual activity and payments. Answers come from records saved in SENTINEL."
          : "Ask about your invoices, payments and expenses. Every figure is calculated from your recorded data."}{" "}
        The assistant can prepare drafts but cannot send messages or move money.
      </p>

      <form method="get" className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <input name="q" defaultValue={question} required maxLength={300} placeholder="Ask SENTINEL…" className={input} />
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
          ? "Advanced AI mode is on: your question and the figures the tools return (including wallet and payment details) are sent to OpenAI to write the answer."
          : "Built-in mode: nothing leaves this app. Add an OpenAI key on the server to enable advanced AI mode."}
      </p>
    </Shell>
  );
}
