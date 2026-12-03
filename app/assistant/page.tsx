import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { loadAgentContext } from "@/lib/agent-load";
import { askAgent } from "@/lib/agent";
import { clean } from "@/lib/text";

export const dynamic = "force-dynamic";

const SUGGESTIONS = [
  "Which invoices are overdue?",
  "Which customers still owe us?",
  "How much did we receive this week?",
  "What are our largest expenses?",
  "Generate our weekly financial report",
  "Prepare payment reminders",
];

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const question = clean(sp.q, 300);
  const org = await getCurrentOrg();

  if (!org) {
    return (
      <Shell active="Assistant">
        <p className="text-sm text-white/50">No workspace yet. Run the demo seed first.</p>
      </Shell>
    );
  }

  const aiConfigured = Boolean(process.env.OPENAI_API_KEY);
  let result: Awaited<ReturnType<typeof askAgent>> | null = null;

  if (question) {
    const ctx = await loadAgentContext(org.id, org.currency);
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
  }

  return (
    <Shell active="Assistant" orgName={org.name} isDemo={org.isDemo}>
      <h2 className="text-lg font-semibold">Assistant</h2>
      <p className="text-xs text-white/40">
        Ask about your invoices, payments and expenses. Every figure is calculated from your recorded data. The assistant
        can prepare drafts but cannot send messages or move money.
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
        {SUGGESTIONS.map((s) => (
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
          ? "Advanced AI mode is on: your question and the figures the tools return are sent to OpenAI to write the answer."
          : "Built-in mode: nothing leaves this app. Add an OpenAI key on the server to enable advanced AI mode."}
      </p>
    </Shell>
  );
}
