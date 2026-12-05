// Helpers for the assistant's "explain this transaction" feature. Pure functions, no database, no network.

const SIGNATURE = /\b[1-9A-HJ-NP-Za-km-z]{80,90}\b/;

/** Finds a Solana transaction signature (base58, about 88 characters) inside a question. */
export function findSignature(question: string): string | null {
  const m = SIGNATURE.exec(question);
  return m ? m[0] : null;
}

export const shortSig = (s: string) => (s.length > 12 ? `${s.slice(0, 4)}…${s.slice(-4)}` : s);

const TYPE_LABEL: Record<string, string> = {
  incoming_transfer: "Incoming transfer",
  outgoing_transfer: "Outgoing transfer",
  token_transfer: "Token transfer",
  token_account_op: "Token account operation",
  swap: "Swap",
  other: "Other",
  unknown: "Unknown",
};

export interface StoredTxView {
  signature: string;
  walletName: string;
  network: string;
  direction: string;
  type: string;
  amountText: string; // empty when no amount was recorded
  blockTime: Date;
  category: string | null;
  isDemo: boolean;
}

const utc = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** Describes a transaction SENTINEL has saved. Only states what the record contains. */
export function describeStoredTx(t: StoredTxView): string {
  const label = TYPE_LABEL[t.type] ?? t.type;
  const lines = [
    `Transaction ${shortSig(t.signature)} is in your saved records, under wallet "${t.walletName}" (${t.network}).`,
    `• What it is: ${label}${t.direction === "incoming" || t.direction === "outgoing" ? ` (${t.direction})` : ""}`,
    t.amountText
      ? `• Amount: ${t.amountText}`
      : "• Amount: SENTINEL did not record an amount for this type of transaction.",
    `• When: ${utc(t.blockTime)}`,
    `• Category: ${t.category ?? "Uncategorised"}`,
    t.isDemo
      ? "• Source: DEMO sample record. It is not a real blockchain transaction."
      : "• Source: saved from the blockchain by SENTINEL.",
    "I can only describe what SENTINEL saved. I cannot tell who is behind an address or whether a transaction is legitimate.",
  ];
  return lines.join("\n");
}
