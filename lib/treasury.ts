// Treasury rules: wallet input checks, transaction records, summaries and CSV. Pure functions, no database.

import { clean } from "./text.ts";
import { isValidSolanaAddress } from "./solana.ts";
import type { ClassifiedTx } from "./classify.ts";

export const MAX_WALLETS = 10;
export const DEFAULT_LABELS = ["Operations", "Payroll", "Marketing", "Development", "Reserves", "Community", "Other"] as const;

// Tokens we recognise as stablecoins by their exact mint address. Everything else is NOT assumed to be a stablecoin.
export const KNOWN_STABLECOINS: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU": "USDC (Devnet)",
};
export const stablecoinSymbol = (mint: string): string | null => KNOWN_STABLECOINS[mint] ?? null;

const LABEL_PATTERN = /^[\p{L}\p{N} &\-]{2,30}$/u;

export function validateCategoryName(raw: unknown) {
  const name = clean(raw, 30);
  return LABEL_PATTERN.test(name) ? { ok: true as const, name } : { ok: false as const };
}

export function validateWallet(raw: Record<string, unknown>) {
  const errors: string[] = [];
  const name = clean(raw.name, 60);
  const address = clean(raw.address, 60);
  const network = clean(raw.network, 20);
  const choice = clean(raw.label, 30);
  const custom = clean(raw.customLabel, 30);
  const label = custom || choice;

  if (name.length < 2) errors.push("Give the wallet a name.");
  if (!isValidSolanaAddress(address)) errors.push("That is not a valid Solana address.");
  if (network !== "devnet" && network !== "mainnet-beta") errors.push("Choose a network.");
  if (custom ? !LABEL_PATTERN.test(custom) : !(DEFAULT_LABELS as readonly string[]).includes(choice)) {
    errors.push("Choose a label, or type a custom label of 2 to 30 letters or numbers.");
  }
  if (errors.length > 0) return { ok: false as const, errors };
  return { ok: true as const, value: { name, address, network, label } };
}

// ---- stored transaction records ----
export interface TxRecord {
  direction: "incoming" | "outgoing" | "unknown";
  type: string;
  tokenMint: string | null;
  symbol: string | null;
  amountRaw: string;
  decimals: number;
}

const abs = (n: bigint) => (n < 0n ? -n : n);

/** Converts a classified on-chain transaction into what we store. Never invents an amount. */
export function toRecord(c: ClassifiedTx): TxRecord {
  if (c.type === "incoming_transfer" || c.type === "outgoing_transfer") {
    return {
      direction: c.direction === "incoming" ? "incoming" : "outgoing",
      type: c.type, tokenMint: null, symbol: "SOL", amountRaw: abs(c.solDeltaLamports).toString(), decimals: 9,
    };
  }
  if (c.type === "token_transfer" && c.tokenDeltas[0]) {
    const d = c.tokenDeltas[0];
    return {
      direction: c.direction === "incoming" ? "incoming" : "outgoing",
      type: c.type, tokenMint: d.mint, symbol: stablecoinSymbol(d.mint), amountRaw: abs(d.rawDelta).toString(), decimals: d.decimals,
    };
  }
  return { direction: "unknown", type: c.type, tokenMint: null, symbol: null, amountRaw: "0", decimals: 9 };
}

export interface StoredTx {
  direction: string;
  type: string;
  tokenMint: string | null;
  amountRaw: string;
  decimals: number;
  blockTime: Date;
  category: string | null;
}

export function summarizeTransactions(txs: StoredTx[], since: Date | null) {
  let incoming = 0n;
  let outgoing = 0n;
  let count = 0;
  let tokenMoves = 0;
  const spending = new Map<string, bigint>();
  const tokens = new Map<string, { incoming: bigint; outgoing: bigint; decimals: number }>();

  for (const t of txs) {
    if (since && t.blockTime.getTime() < since.getTime()) continue;
    count++;
    if (!/^\d+$/.test(t.amountRaw)) continue;
    const amount = BigInt(t.amountRaw);
    const isSolMove = t.tokenMint === null && (t.type === "incoming_transfer" || t.type === "outgoing_transfer");
    if (isSolMove) {
      if (t.direction === "incoming") incoming += amount;
      else if (t.direction === "outgoing") {
        outgoing += amount;
        const key = t.category ?? "Uncategorised";
        spending.set(key, (spending.get(key) ?? 0n) + amount);
      }
    } else if (t.tokenMint !== null && t.type === "token_transfer") {
      tokenMoves++;
      const e = tokens.get(t.tokenMint) ?? { incoming: 0n, outgoing: 0n, decimals: t.decimals };
      if (t.direction === "incoming") e.incoming += amount;
      else if (t.direction === "outgoing") e.outgoing += amount;
      tokens.set(t.tokenMint, e);
    }
  }

  return {
    count,
    incomingLamports: incoming,
    outgoingLamports: outgoing,
    netLamports: incoming - outgoing,
    tokenMoves,
    spendingByCategory: [...spending.entries()]
      .map(([category, lamports]) => ({ category, lamports }))
      .sort((a, b) => (b.lamports > a.lamports ? 1 : b.lamports < a.lamports ? -1 : 0)),
    tokens: [...tokens.entries()].map(([mint, v]) => ({
      mint, symbol: stablecoinSymbol(mint), incomingRaw: v.incoming, outgoingRaw: v.outgoing, decimals: v.decimals,
    })),
  };
}

// ---- CSV ----
/** Escapes a CSV cell and blocks spreadsheet formula injection (cells starting with = + - @). */
export function csvCell(value: string): string {
  let s = value;
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(header: string[], rows: string[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }
