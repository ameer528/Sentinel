// Lightweight read-only SOL balance lookup (one request per wallet). Never throws.

const DEFAULT_RPC = {
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  devnet: "https://api.devnet.solana.com",
} as const;

type Net = keyof typeof DEFAULT_RPC;

export async function getSolBalance(address: string, network: Net): Promise<{ lamports: bigint } | { error: string }> {
  const custom = network === "devnet" ? process.env.SOLANA_DEVNET_RPC : process.env.SOLANA_MAINNET_RPC;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(custom || DEFAULT_RPC[network], {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [address, { commitment: "confirmed" }] }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.status === 429) return { error: "The Solana server is busy (rate limited)." };
    if (!res.ok) return { error: `The Solana server returned an error (${res.status}).` };
    const json: unknown = await res.json();
    const result = typeof json === "object" && json !== null ? (json as { result?: { value?: unknown } }).result : undefined;
    const value = result?.value;
    return typeof value === "number" ? { lamports: BigInt(value) } : { error: "Unexpected answer from the Solana server." };
  } catch (e) {
    return { error: e instanceof Error && e.name === "AbortError" ? "The Solana server took too long to answer." : "Could not reach the Solana server." };
  } finally {
    clearTimeout(timer);
  }
}
