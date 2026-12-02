// Turns a parsed Solana transaction into a plain classification.
// Rule: never invent a type. If the data does not support one, say "other" or "unknown".

import { lamportsToSol } from "./decimal.ts";

export type TxType =
  | "incoming_transfer" | "outgoing_transfer" | "token_transfer"
  | "token_account_op" | "swap" | "other" | "unknown";

export const TYPE_LABELS: Record<TxType, string> = {
  incoming_transfer: "Incoming transfer",
  outgoing_transfer: "Outgoing transfer",
  token_transfer: "Token transfer",
  token_account_op: "Token account operation",
  swap: "Swap",
  other: "Other",
  unknown: "Unknown",
};

export interface TokenDelta { mint: string; rawDelta: bigint; decimals: number }

export interface ClassifiedTx {
  signature: string;
  blockTime: number | null;
  failed: boolean;
  type: TxType;
  direction: "incoming" | "outgoing" | "none";
  solDeltaLamports: bigint; // wallet SOL change, with the network fee added back when the wallet paid it
  preBalanceLamports: bigint | null;
  feeLamports: bigint;
  tokenDeltas: TokenDelta[];
  counterparty: string | null;
  programs: string[];
  explanation: string;
  evidence: string[];
}

const DEX_PROGRAMS: Record<string, string> = {
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca",
};
const TOKEN_ACCOUNT_TYPES = ["closeAccount", "initializeAccount", "initializeAccount2", "initializeAccount3", "syncNative"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export function rawToDecimal(raw: bigint, decimals: number): string {
  const neg = raw < 0n;
  const abs = neg ? -raw : raw;
  const s = abs.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals);
  const frac = decimals > 0 ? s.slice(-decimals).replace(/0+$/, "") : "";
  return (neg ? "-" : "") + (frac ? `${whole}.${frac}` : whole);
}

const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

function tokenAmounts(list: unknown, wallet: string) {
  const m = new Map<string, { amount: bigint; decimals: number }>();
  if (!Array.isArray(list)) return m;
  for (const b of list) {
    if (!isRecord(b) || b.owner !== wallet || typeof b.mint !== "string" || !isRecord(b.uiTokenAmount)) continue;
    const a = b.uiTokenAmount;
    if (typeof a.amount !== "string" || !/^\d+$/.test(a.amount) || typeof a.decimals !== "number") continue;
    const prev = m.get(b.mint);
    m.set(b.mint, { amount: (prev?.amount ?? 0n) + BigInt(a.amount), decimals: a.decimals });
  }
  return m;
}

export function classifyTransaction(signature: string, tx: unknown, wallet: string): ClassifiedTx {
  const blank: ClassifiedTx = {
    signature, blockTime: null, failed: false, type: "unknown", direction: "none",
    solDeltaLamports: 0n, preBalanceLamports: null, feeLamports: 0n, tokenDeltas: [],
    counterparty: null, programs: [],
    explanation: "Not enough data was returned for this transaction to classify it.",
    evidence: [],
  };
  if (!isRecord(tx)) return blank;
  const blockTime = typeof tx.blockTime === "number" ? tx.blockTime : null;
  const meta = tx.meta;
  const transaction = tx.transaction;
  if (!isRecord(meta) || !isRecord(transaction) || !isRecord(transaction.message)) return { ...blank, blockTime };
  const message = transaction.message;

  const keys = Array.isArray(message.accountKeys)
    ? message.accountKeys.map((k) => (typeof k === "string" ? k : isRecord(k) && typeof k.pubkey === "string" ? k.pubkey : ""))
    : [];
  const idx = keys.indexOf(wallet);
  const fee = typeof meta.fee === "number" ? BigInt(meta.fee) : 0n;
  const failed = meta.err !== null && meta.err !== undefined;

  // SOL change for the wallet
  let solDelta = 0n;
  let pre: bigint | null = null;
  if (idx >= 0 && Array.isArray(meta.preBalances) && Array.isArray(meta.postBalances)) {
    const a = meta.preBalances[idx];
    const b = meta.postBalances[idx];
    if (typeof a === "number" && typeof b === "number") {
      pre = BigInt(a);
      solDelta = BigInt(b) - BigInt(a) + (idx === 0 ? fee : 0n);
    }
  }

  // Token changes for the wallet
  const before = tokenAmounts(meta.preTokenBalances, wallet);
  const after = tokenAmounts(meta.postTokenBalances, wallet);
  const tokenDeltas: TokenDelta[] = [];
  for (const mint of new Set([...before.keys(), ...after.keys()])) {
    const b = before.get(mint);
    const a = after.get(mint);
    const delta = (a?.amount ?? 0n) - (b?.amount ?? 0n);
    if (delta !== 0n) tokenDeltas.push({ mint, rawDelta: delta, decimals: (a ?? b)!.decimals });
  }

  // Instructions
  const outer = Array.isArray(message.instructions) ? message.instructions.filter(isRecord) : [];
  const programs = new Set<string>();
  for (const ins of outer) if (typeof ins.programId === "string") programs.add(ins.programId);
  if (Array.isArray(meta.innerInstructions)) {
    for (const group of meta.innerInstructions) {
      if (!isRecord(group) || !Array.isArray(group.instructions)) continue;
      for (const ins of group.instructions) {
        if (isRecord(ins) && typeof ins.programId === "string") programs.add(ins.programId);
      }
    }
  }
  const dexNames = [...programs].filter((p) => DEX_PROGRAMS[p]).map((p) => DEX_PROGRAMS[p]);

  let transferInfo: { source: string; destination: string } | null = null;
  let tokenAccountOp = false;
  for (const ins of outer) {
    const parsed = isRecord(ins.parsed) ? ins.parsed : null;
    if (ins.program === "system" && parsed && (parsed.type === "transfer" || parsed.type === "transferWithSeed")) {
      const info = isRecord(parsed.info) ? parsed.info : null;
      if (info && typeof info.source === "string" && typeof info.destination === "string") {
        transferInfo = { source: info.source, destination: info.destination };
      }
    }
    if (ins.program === "spl-associated-token-account") tokenAccountOp = true;
    if (ins.program === "spl-token" && parsed && TOKEN_ACCOUNT_TYPES.includes(String(parsed.type))) tokenAccountOp = true;
  }

  const evidence: string[] = [];
  if (solDelta !== 0n) {
    evidence.push(`Wallet SOL balance changed by ${solDelta > 0n ? "+" : "-"}${lamportsToSol(solDelta < 0n ? -solDelta : solDelta)} SOL (from the transaction's balance records).`);
  }
  for (const d of tokenDeltas) {
    evidence.push(`Token ${short(d.mint)} balance changed by ${d.rawDelta > 0n ? "+" : ""}${rawToDecimal(d.rawDelta, d.decimals)}.`);
  }
  if (transferInfo) evidence.push("Contains a System Program transfer instruction.");
  if (dexNames.length > 0) evidence.push(`Calls a known DEX program: ${dexNames.join(", ")}.`);

  const base = { signature, blockTime, failed, solDeltaLamports: solDelta, preBalanceLamports: pre, feeLamports: fee, tokenDeltas, programs: [...programs], evidence };
  const counterparty =
    transferInfo && transferInfo.destination === wallet ? transferInfo.source
    : transferInfo && transferInfo.source === wallet ? transferInfo.destination
    : null;

  if (failed) {
    return { ...base, type: "other", direction: "none", counterparty: null,
      explanation: "This transaction failed on-chain, so no funds moved. Only the network fee was charged.",
      evidence: ["The network reported an error for this transaction."] };
  }

  const up = (solDelta > 0n ? 1 : 0) + tokenDeltas.filter((d) => d.rawDelta > 0n).length;
  const down = (solDelta < 0n ? 1 : 0) + tokenDeltas.filter((d) => d.rawDelta < 0n).length;

  if (dexNames.length > 0 && up >= 1 && down >= 1) {
    return { ...base, type: "swap", direction: "none", counterparty: null,
      explanation: `The wallet gave up one asset and received another in a transaction using ${dexNames.join(", ")}. This looks like a swap.` };
  }

  if (tokenDeltas.length > 0) {
    if (up > 0 && down > 0) {
      return { ...base, type: "other", direction: "none", counterparty: null,
        explanation: "Several assets moved in both directions, but no known DEX was involved, so this is not labelled a swap." };
    }
    const d = tokenDeltas[0];
    const incoming = d.rawDelta > 0n;
    const amount = rawToDecimal(incoming ? d.rawDelta : -d.rawDelta, d.decimals);
    return { ...base, type: "token_transfer", direction: incoming ? "incoming" : "outgoing", counterparty: null,
      explanation: `${incoming ? "Received" : "Sent"} ${amount} of token ${short(d.mint)}.` };
  }

  if (solDelta !== 0n && transferInfo) {
    const incoming = solDelta > 0n;
    const amount = lamportsToSol(incoming ? solDelta : -solDelta);
    const who = counterparty ? (incoming ? ` from ${short(counterparty)}` : ` to ${short(counterparty)}`) : "";
    return { ...base, type: incoming ? "incoming_transfer" : "outgoing_transfer", direction: incoming ? "incoming" : "outgoing", counterparty,
      explanation: `${incoming ? "Received" : "Sent"} ${amount} SOL${who}.` };
  }

  if (tokenAccountOp) {
    return { ...base, type: "token_account_op", direction: "none", counterparty: null,
      explanation: "A token account was created, closed or prepared. No tokens were sent." };
  }

  if (solDelta !== 0n) {
    return { ...base, type: "other", direction: "none", counterparty: null,
      explanation: "The SOL balance changed, but no plain transfer instruction was found, so the cause is not labelled." };
  }

  return { ...base, type: "other", direction: "none", counterparty: null,
    explanation: "This transaction did not change this wallet's balances in a way we can label." };
                      }
