// Transparent unusual-activity rules. Every alert states its evidence.
// These rules flag patterns worth a human look. They never call anything fraud or malicious.

import { lamportsToSol } from "./decimal.ts";
import type { ClassifiedTx } from "./classify.ts";

export const LARGE_SHARE_PERCENT = 50n;
export const HIGH_SHARE_PERCENT = 90n;
export const MIN_LARGE_LAMPORTS = 100_000_000n; // 0.1 SOL
export const BURST_COUNT = 5;
export const BURST_WINDOW_SEC = 600; // 10 minutes
export const FAILED_COUNT = 3;
export const DUST_MAX_LAMPORTS = 1_000_000n; // 0.001 SOL
export const DUST_COUNT = 3;

export const RULE_SUMMARY = [
  `Large outgoing SOL: one transfer moved at least ${LARGE_SHARE_PERCENT}% of the wallet's SOL (and at least 0.1 SOL).`,
  `Burst of activity: ${BURST_COUNT} or more transactions within ${BURST_WINDOW_SEC / 60} minutes.`,
  `Repeated failures: ${FAILED_COUNT} or more failed transactions.`,
  `Dust deposits: ${DUST_COUNT} or more incoming transfers of 0.001 SOL or less from at least 2 different senders.`,
];

export interface RiskAlert {
  rule: "large_outgoing" | "burst" | "repeated_failures" | "dust_deposits";
  severity: "low" | "medium" | "high";
  title: string;
  whatHappened: string;
  when: string;
  wallet: string;
  evidence: string[];
  whyItMatters: string;
  toVerify: string[];
  signatures: string[];
}

const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
const iso = (sec: number | null) =>
  sec === null ? "time unknown" : new Date(sec * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

export function detectRisks(txs: ClassifiedTx[], wallet: string): RiskAlert[] {
  const alerts: RiskAlert[] = [];
  const scope = `Based only on the ${txs.length} most recent transactions that were checked.`;

  // Rule 1: large outgoing SOL transfer
  for (const t of txs) {
    if (t.failed || t.type !== "outgoing_transfer" || t.preBalanceLamports === null || t.preBalanceLamports <= 0n) continue;
    const amount = -t.solDeltaLamports;
    if (amount < MIN_LARGE_LAMPORTS) continue;
    const share = (amount * 100n) / t.preBalanceLamports;
    if (share < LARGE_SHARE_PERCENT) continue;
    alerts.push({
      rule: "large_outgoing",
      severity: share >= HIGH_SHARE_PERCENT ? "high" : "medium",
      title: "Large share of SOL balance sent in one transaction",
      whatHappened: `${lamportsToSol(amount)} SOL was sent${t.counterparty ? ` to ${short(t.counterparty)}` : ""}.`,
      when: iso(t.blockTime),
      wallet,
      evidence: [
        `Balance before the transaction: ${lamportsToSol(t.preBalanceLamports)} SOL.`,
        `Amount sent: ${lamportsToSol(amount)} SOL, which is ${share}% of that balance.`,
        `Threshold used: at least ${LARGE_SHARE_PERCENT}% of balance and at least 0.1 SOL.`,
        scope,
      ],
      whyItMatters:
        "Moving most of a wallet's SOL at once is how a full withdrawal looks. It is also normal for payroll, migrations and treasury rebalancing, so size alone proves nothing.",
      toVerify: [
        "Did someone on your team authorize this transfer?",
        t.counterparty ? `Is ${short(t.counterparty)} an address you recognize?` : "Do you recognize the destination address?",
        "Does it match a payment request or approval in your records?",
      ],
      signatures: [t.signature],
    });
  }

  // Rule 2: burst of activity
  const timed = txs.filter((t) => t.blockTime !== null);
  const times = timed.map((t) => t.blockTime as number).sort((a, b) => a - b);
  let best = { count: 0, start: 0, end: 0 };
  for (let i = 0; i < times.length; i++) {
    let j = i;
    while (j + 1 < times.length && times[j + 1] - times[i] <= BURST_WINDOW_SEC) j++;
    if (j - i + 1 > best.count) best = { count: j - i + 1, start: times[i], end: times[j] };
  }
  if (best.count >= BURST_COUNT) {
    const inWindow = timed.filter((t) => (t.blockTime as number) >= best.start && (t.blockTime as number) <= best.end);
    alerts.push({
      rule: "burst",
      severity: "low",
      title: "Burst of transactions in a short time",
      whatHappened: `${best.count} transactions happened within ${Math.max(1, Math.round((best.end - best.start) / 60))} minute(s).`,
      when: iso(best.end),
      wallet,
      evidence: [
        `First: ${iso(best.start)}. Last: ${iso(best.end)}.`,
        `Threshold used: ${BURST_COUNT} or more transactions within ${BURST_WINDOW_SEC / 60} minutes.`,
        scope,
      ],
      whyItMatters: "Sudden bursts can come from automation, batch payments or a bot. They can also mean someone else is using the wallet.",
      toVerify: ["Is a bot, payroll run or batch process expected to use this wallet?", "Check each transaction on Solana Explorer."],
      signatures: inWindow.map((t) => t.signature),
    });
  }

  // Rule 3: repeated failures
  const failed = txs.filter((t) => t.failed);
  if (failed.length >= FAILED_COUNT) {
    alerts.push({
      rule: "repeated_failures",
      severity: "low",
      title: "Several failed transactions",
      whatHappened: `${failed.length} recent transactions failed on-chain.`,
      when: iso(failed[0].blockTime),
      wallet,
      evidence: [`Failed: ${failed.length} of ${txs.length} checked.`, `Threshold used: ${FAILED_COUNT} or more.`, scope],
      whyItMatters: "Repeated failures can mean a misconfigured app, too little SOL for fees, or someone trying actions that are being rejected.",
      toVerify: ["Is an app or script using this wallet?", "Does the wallet hold enough SOL for fees?"],
      signatures: failed.map((t) => t.signature),
    });
  }

  // Rule 4: dust deposits
  const dust = txs.filter(
    (t) => !t.failed && t.type === "incoming_transfer" && t.solDeltaLamports > 0n && t.solDeltaLamports <= DUST_MAX_LAMPORTS,
  );
  const senders = new Set(dust.map((t) => t.counterparty).filter((c): c is string => c !== null));
  if (dust.length >= DUST_COUNT && senders.size >= 2) {
    alerts.push({
      rule: "dust_deposits",
      severity: "low",
      title: "Several tiny deposits from different senders",
      whatHappened: `${dust.length} incoming transfers of 0.001 SOL or less arrived from ${senders.size} different senders.`,
      when: iso(dust[0].blockTime),
      wallet,
      evidence: [
        `Amounts: ${dust.map((t) => lamportsToSol(t.solDeltaLamports)).join(", ")} SOL.`,
        `Threshold used: ${DUST_COUNT} or more transfers of 0.001 SOL or less, from at least 2 senders.`,
        scope,
      ],
      whyItMatters:
        "Tiny unsolicited deposits are sometimes used to place look-alike addresses in a wallet's history. This is a pattern worth knowing about, not proof that anything is wrong.",
      toVerify: [
        "Never copy a destination address from your transaction history. Copy it from a trusted source.",
        "Check whether you expected these deposits.",
      ],
      signatures: dust.map((t) => t.signature),
    });
  }

  return alerts;
        }
