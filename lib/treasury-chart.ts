// Chart helpers for the treasury page. Pure functions, no database.
// Amounts stay in BigInt lamports. Percentages are whole numbers used only to size bars.

import type { StoredTx } from "./treasury.ts";

export interface DayFlow {
  day: string; // YYYY-MM-DD, UTC
  incomingLamports: bigint;
  outgoingLamports: bigint;
}

const DAY_MS = 86_400_000;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

type FlowTx = Pick<StoredTx, "direction" | "type" | "tokenMint" | "amountRaw" | "blockTime">;

/** One bucket per UTC day, oldest first, ending today. Counts plain SOL transfers only. */
export function dailyFlows(txs: FlowTx[], days: number, now: Date): DayFlow[] {
  const n = Math.max(1, Math.min(60, Math.floor(days)));
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const byDay = new Map<string, DayFlow>();
  const result: DayFlow[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const flow: DayFlow = { day: dayKey(new Date(todayStart - i * DAY_MS)), incomingLamports: 0n, outgoingLamports: 0n };
    byDay.set(flow.day, flow);
    result.push(flow);
  }
  for (const t of txs) {
    if (t.tokenMint !== null) continue;
    if (t.type !== "incoming_transfer" && t.type !== "outgoing_transfer") continue;
    if (!/^\d+$/.test(t.amountRaw)) continue;
    const flow = byDay.get(dayKey(t.blockTime));
    if (!flow) continue;
    const amount = BigInt(t.amountRaw);
    if (t.direction === "incoming") flow.incomingLamports += amount;
    else if (t.direction === "outgoing") flow.outgoingLamports += amount;
  }
  return result;
}

/** Bar size as a whole percent of the largest value. A non-zero value always shows at least 1 percent. */
export function percentOf(value: bigint, max: bigint): number {
  if (max <= 0n || value <= 0n) return 0;
  const p = Number((value * 100n) / max);
  return p < 1 ? 1 : p > 100 ? 100 : p;
}

export function largestFlow(flows: DayFlow[]): bigint {
  let max = 0n;
  for (const f of flows) {
    if (f.incomingLamports > max) max = f.incomingLamports;
    if (f.outgoingLamports > max) max = f.outgoingLamports;
  }
  return max;
}

export function totalFlows(flows: DayFlow[]) {
  let incoming = 0n;
  let outgoing = 0n;
  for (const f of flows) {
    incoming += f.incomingLamports;
    outgoing += f.outgoingLamports;
  }
  return { incoming, outgoing };
                          }
