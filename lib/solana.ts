// Read-only Solana access over plain JSON-RPC. No keys, no signing, no private keys.

export type Network = "mainnet-beta" | "devnet";

const DEFAULT_RPC: Record<Network, string> = {
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  devnet: "https://api.devnet.solana.com",
};
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** A Solana address is base58 text that decodes to exactly 32 bytes. */
export function isValidSolanaAddress(s: string): boolean {
  if (s.length < 32 || s.length > 44) return false;
  let n = 0n;
  for (const ch of s) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) return false;
    n = n * 58n + BigInt(i);
  }
  let leadingZeros = 0;
  for (const ch of s) {
    if (ch === "1") leadingZeros++;
    else break;
  }
  const hex = n === 0n ? "" : n.toString(16);
  return Math.ceil(hex.length / 2) + leadingZeros === 32;
}

export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

const cluster = (n: Network) => (n === "devnet" ? "?cluster=devnet" : "");
export const explorerAddress = (a: string, n: Network) => `https://explorer.solana.com/address/${a}${cluster(n)}`;
export const explorerTx = (sig: string, n: Network) => `https://explorer.solana.com/tx/${sig}${cluster(n)}`;

export interface TokenHolding { mint: string; uiAmount: string; decimals: number }
export interface SignatureInfo { signature: string; blockTime: number | null; failed: boolean }

/** Reads the RPC "jsonParsed" token account list. Skips zero balances and anything malformed. */
export function parseTokenAccounts(result: unknown): TokenHolding[] {
  const out: TokenHolding[] = [];
  if (!isRecord(result) || !Array.isArray(result.value)) return out;
  for (const item of result.value) {
    if (!isRecord(item) || !isRecord(item.account) || !isRecord(item.account.data)) continue;
    const parsed = item.account.data.parsed;
    if (!isRecord(parsed) || !isRecord(parsed.info)) continue;
    const info = parsed.info;
    const amt = info.tokenAmount;
    if (typeof info.mint !== "string" || !isRecord(amt)) continue;
    if (typeof amt.amount !== "string" || typeof amt.uiAmountString !== "string") continue;
    if (typeof amt.decimals !== "number") continue;
    if (!/^\d+$/.test(amt.amount) || BigInt(amt.amount) === 0n) continue;
    out.push({ mint: info.mint, uiAmount: amt.uiAmountString, decimals: amt.decimals });
  }
  return out;
}

export function parseSignatures(result: unknown): SignatureInfo[] {
  if (!Array.isArray(result)) return [];
  const out: SignatureInfo[] = [];
  for (const item of result) {
    if (!isRecord(item) || typeof item.signature !== "string") continue;
    out.push({
      signature: item.signature,
      blockTime: typeof item.blockTime === "number" ? item.blockTime : null,
      failed: item.err !== null && item.err !== undefined,
    });
  }
  return out;
}

function rpcUrl(n: Network): string {
  const custom = n === "devnet" ? process.env.SOLANA_DEVNET_RPC : process.env.SOLANA_MAINNET_RPC;
  return custom || DEFAULT_RPC[n];
}

async function rpc(network: Network, method: string, params: unknown[]): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(rpcUrl(network), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.status === 429) throw new Error("The public Solana server is busy (rate limited). Try again in a minute.");
    if (!res.ok) throw new Error(`The Solana server returned an error (${res.status}).`);
    const json: unknown = await res.json();
    if (isRecord(json) && isRecord(json.error)) {
      throw new Error(`The Solana server said: ${String(json.error.message ?? "error").slice(0, 120)}`);
    }
    return isRecord(json) ? json.result : undefined;
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("The Solana server took too long to answer.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadWallet(address: string, network: Network) {
  const [balance, tokens1, tokens2, sigs] = await Promise.all([
    rpc(network, "getBalance", [address, { commitment: "confirmed" }]),
    rpc(network, "getTokenAccountsByOwner", [address, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed" }]),
    rpc(network, "getTokenAccountsByOwner", [address, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed" }]),
    rpc(network, "getSignaturesForAddress", [address, { limit: 10 }]),
  ]);
  const lamportsRaw = isRecord(balance) ? balance.value : undefined;
  if (typeof lamportsRaw !== "number") throw new Error("The Solana server gave an unexpected balance answer.");
  return {
    lamports: BigInt(lamportsRaw),
    tokens: [...parseTokenAccounts(tokens1), ...parseTokenAccounts(tokens2)],
    signatures: parseSignatures(sigs),
  };
}
