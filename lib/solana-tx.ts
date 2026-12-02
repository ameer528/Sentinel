// Fetches full parsed transactions (read-only). Kept in a separate file from solana.ts.

const DEFAULT_RPC = {
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  devnet: "https://api.devnet.solana.com",
} as const;

type Net = keyof typeof DEFAULT_RPC;

function endpoint(n: Net): string {
  const custom = n === "devnet" ? process.env.SOLANA_DEVNET_RPC : process.env.SOLANA_MAINNET_RPC;
  return custom || DEFAULT_RPC[n];
}

async function getParsedTransaction(network: Net, signature: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(endpoint(network), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTransaction",
        params: [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }],
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (res.status === 429) throw new Error("rate_limited");
    if (!res.ok) throw new Error(`status_${res.status}`);
    const json: unknown = await res.json();
    if (typeof json === "object" && json !== null && "result" in json) return (json as { result: unknown }).result;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Fetches a few at a time to stay polite to the free public server. Never throws. */
export async function fetchParsedTransactions(network: Net, signatures: string[]) {
  const results: unknown[] = signatures.map(() => null);
  let error: string | null = null;
  for (let i = 0; i < signatures.length; i += 3) {
    const slice = signatures.slice(i, i + 3);
    await Promise.all(
      slice.map(async (sig, k) => {
        try {
          results[i + k] = await getParsedTransaction(network, sig);
        } catch (e) {
          const m = e instanceof Error ? e.message : "";
          error = m === "rate_limited"
            ? "The public Solana server rate-limited some requests, so some transactions could not be analysed. Try again in a minute."
            : "Some transactions could not be fetched, so they are marked Unknown.";
        }
      }),
    );
  }
  return { results, error };
                                              }
