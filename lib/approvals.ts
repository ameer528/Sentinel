// Approval engine rules. Pure functions: no database, easy to test.
// Principle: the AI and any single click can never move money. A human approves, and execution here is only ever SIMULATED.

import { parseAmount, formatAmount } from "./money.ts";
import { clean } from "./text.ts";
import { isValidSolanaAddress } from "./solana.ts";
import { lamportsToSol } from "./decimal.ts";

export const STATUSES = ["draft", "pending_approval", "approved", "rejected", "executed", "failed", "simulated"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  draft: "Draft",
  pending_approval: "Pending approval",
  approved: "Approved",
  rejected: "Rejected",
  executed: "Executed",
  failed: "Failed",
  simulated: "SIMULATED",
};

export const STATUS_STYLE: Record<Status, string> = {
  draft: "border-white/20 text-white/60",
  pending_approval: "border-violet-main/50 bg-violet-main/10 text-violet-soft",
  approved: "border-up/50 bg-up/10 text-up",
  rejected: "border-down/50 bg-down/10 text-down",
  executed: "border-up/50 bg-up/10 text-up",
  failed: "border-down/50 bg-down/10 text-down",
  simulated: "border-violet-main/60 bg-violet-main/20 text-violet-soft",
};

const NEXT: Record<Status, Status[]> = {
  draft: ["pending_approval"],
  pending_approval: ["approved", "rejected"],
  approved: ["simulated", "executed", "failed"],
  rejected: [],
  executed: [],
  failed: [],
  simulated: [],
};

export const canTransition = (from: string, to: string): boolean => (NEXT[from as Status] ?? []).includes(to as Status);
export const isStatus = (v: string): v is Status => (STATUSES as readonly string[]).includes(v);

// ---- roles ----
export const canCreate = (role: string) => ["owner", "admin", "member"].includes(role);
export const isApprover = (role: string) => ["owner", "admin"].includes(role);

export function canDecide(a: { role: string; userId: string; requesterId: string; approverCount: number }):
  { ok: true; selfApproval: boolean } | { ok: false; reason: string } {
  if (!isApprover(a.role)) return { ok: false, reason: "Only owners and admins can approve or reject requests." };
  if (a.userId === a.requesterId) {
    if (a.approverCount >= 2) {
      return { ok: false, reason: "You cannot approve your own request while another approver exists. Ask a colleague to decide." };
    }
    return { ok: true, selfApproval: true }; // sole approver: allowed, but recorded as self-approval
  }
  return { ok: true, selfApproval: false };
}

// ---- spending policy ----
export interface Policy { perRequestMinor: number; dailyMinor: number; maxSolLamports: bigint }
export const DEFAULT_POLICY: Policy = { perRequestMinor: 1_000_000, dailyMinor: 5_000_000, maxSolLamports: 10_000_000_000n };
export const POLICY_KEYS = {
  perRequest: "approval.per_request_minor",
  daily: "approval.daily_minor",
  maxSol: "approval.max_sol_lamports",
} as const;
const MAX_MINOR = 2_000_000_000;

export function parsePolicy(settings: Record<string, string>): Policy {
  const int = (v: string | undefined, fallback: number) =>
    v !== undefined && /^\d+$/.test(v) && Number(v) > 0 && Number(v) <= MAX_MINOR ? Number(v) : fallback;
  const sol = settings[POLICY_KEYS.maxSol];
  return {
    perRequestMinor: int(settings[POLICY_KEYS.perRequest], DEFAULT_POLICY.perRequestMinor),
    dailyMinor: int(settings[POLICY_KEYS.daily], DEFAULT_POLICY.dailyMinor),
    maxSolLamports: sol !== undefined && /^\d+$/.test(sol) && BigInt(sol) > 0n ? BigInt(sol) : DEFAULT_POLICY.maxSolLamports,
  };
}

export function solToLamports(text: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,9}))?$/.exec(text.trim());
  if (!m) return null;
  return BigInt(m[1]) * 1_000_000_000n + BigInt((m[2] ?? "").padEnd(9, "0") || "0");
}

export function minorToPlain(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}

export function validatePolicy(raw: Record<string, unknown>) {
  const errors: string[] = [];
  const perRequest = parseAmount(clean(raw.perRequest, 20));
  const daily = parseAmount(clean(raw.daily, 20));
  const maxSol = solToLamports(clean(raw.maxSol, 30));
  if (perRequest === null || perRequest <= 0 || perRequest > MAX_MINOR) errors.push("Enter a valid per-request limit.");
  if (daily === null || daily <= 0 || daily > MAX_MINOR) errors.push("Enter a valid daily limit.");
  if (perRequest !== null && daily !== null && perRequest > daily) errors.push("The per-request limit cannot be higher than the daily limit.");
  if (maxSol === null || maxSol <= 0n) errors.push("Enter a valid maximum SOL amount.");
  if (errors.length > 0 || perRequest === null || daily === null || maxSol === null) return { ok: false as const, errors };
  return { ok: true as const, value: { perRequestMinor: perRequest, dailyMinor: daily, maxSolLamports: maxSol } as Policy };
}

/** Returns a list of problems. Empty means within policy. Pass committedTodayMinor = null to skip the daily check. */
export function checkLimits(
  input: { kind: "payment"; amountMinor: number } | { kind: "solana_transfer"; lamports: bigint },
  policy: Policy,
  committedTodayMinor: number | null,
): string[] {
  const errors: string[] = [];
  if (input.kind === "payment") {
    if (input.amountMinor > policy.perRequestMinor) {
      errors.push(`Amount is above the per-request limit of ${formatAmount(policy.perRequestMinor)}.`);
    }
    if (committedTodayMinor !== null && committedTodayMinor + input.amountMinor > policy.dailyMinor) {
      errors.push(`Approving this would exceed the daily limit of ${formatAmount(policy.dailyMinor)} (${formatAmount(committedTodayMinor)} already approved in the last 24 hours).`);
    }
  } else if (input.lamports > policy.maxSolLamports) {
    errors.push(`Amount is above the maximum of ${lamportsToSol(policy.maxSolLamports)} SOL per transfer request.`);
  }
  return errors;
}

// ---- request input ----
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

export function validatePaymentRequest(raw: Record<string, unknown>) {
  const errors: string[] = [];
  const payee = clean(raw.payee, 120);
  const purpose = clean(raw.purpose, 300);
  const reference = clean(raw.reference, 100);
  const amountMinor = parseAmount(clean(raw.amount, 20));
  if (payee.length < 2) errors.push("Enter who is being paid.");
  if (amountMinor === null || amountMinor <= 0 || amountMinor > MAX_MINOR) errors.push("Amount must be greater than zero.");
  if (errors.length > 0 || amountMinor === null) return { ok: false as const, errors };
  return { ok: true as const, value: { title: `Pay ${payee}`, amountMinor, payload: { payee, purpose, reference } } };
}

export function validateTransferRequest(raw: Record<string, unknown>) {
  const errors: string[] = [];
  const to = clean(raw.to, 60);
  const lamports = solToLamports(clean(raw.amountSol, 30));
  const network = clean(raw.network, 20);
  const memo = clean(raw.memo, 100);
  if (!isValidSolanaAddress(to)) errors.push("Enter a valid Solana address to send to.");
  if (lamports === null || lamports <= 0n) errors.push("Enter an amount of SOL greater than zero (up to 9 decimal places).");
  if (network !== "devnet" && network !== "mainnet-beta") errors.push("Choose a network.");
  if (errors.length > 0 || lamports === null) return { ok: false as const, errors };
  const amountSol = lamportsToSol(lamports);
  return {
    ok: true as const,
    value: { title: `Send ${amountSol} SOL to ${short(to)}`, lamports, payload: { to, amountSol, network, memo } },
  };
}

export function parseTransferPayload(payload: string): { to: string; amountSol: string; network: string; memo: string } | null {
  try {
    const p: unknown = JSON.parse(payload);
    if (typeof p !== "object" || p === null) return null;
    const { to, amountSol, network, memo } = p as Record<string, unknown>;
    if (typeof to !== "string" || typeof amountSol !== "string" || typeof network !== "string") return null;
    return { to, amountSol, network, memo: typeof memo === "string" ? memo : "" };
  } catch {
    return null;
  }
}

/** Human-readable rows for the preview card. */
export function describePayload(kind: string, payload: string, amountMinor: number | null, currency: string) {
  const rows: { label: string; value: string }[] = [];
  try {
    const p = JSON.parse(payload) as Record<string, unknown>;
    const s = (v: unknown) => (typeof v === "string" && v ? v : "—");
    if (kind === "payment") {
      rows.push({ label: "Pay to", value: s(p.payee) });
      rows.push({ label: "Amount", value: amountMinor === null ? "—" : `${currency} ${formatAmount(amountMinor)}` });
      rows.push({ label: "Purpose", value: s(p.purpose) });
      rows.push({ label: "Reference", value: s(p.reference) });
    } else if (kind === "solana_transfer") {
      rows.push({ label: "Send to", value: s(p.to) });
      rows.push({ label: "Amount", value: `${s(p.amountSol)} SOL` });
      rows.push({ label: "Network", value: s(p.network) });
      rows.push({ label: "Memo", value: s(p.memo) });
    }
  } catch {
    rows.push({ label: "Details", value: "Could not read the request details." });
  }
  return rows;
  }
