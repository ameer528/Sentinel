// Chooses the mode. OpenAI if a key is set and working, otherwise the built-in rules. Never silent.

import { toolsFor, type AgentContext } from "./agent-tools.ts";
import { answerWithRules, type AgentAnswer } from "./agent-rules.ts";
import { makeOpenAICaller, runAgentLoop } from "./openai-agent.ts";

export async function askAgent(ctx: AgentContext, question: string): Promise<AgentAnswer & { note: string | null }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { ...answerWithRules(ctx, question), note: null };
  try {
    const r = await runAgentLoop(makeOpenAICaller(key, process.env.OPENAI_MODEL || "gpt-4o-mini", toolsFor(ctx)), ctx, question);
    return { ...r, mode: "openai", note: null };
  } catch (e) {
    const why = e instanceof Error ? e.message : "unknown error";
    return { ...answerWithRules(ctx, question), note: `Advanced AI (OpenAI) was unavailable: ${why} Showing the built-in answer instead.` };
  }
}
