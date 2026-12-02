// CoinGecko (Pro API, hackathon Analyst plan). The key stays on the server in COINGECKO_API_KEY.
// Display "Data by Coingecko API" wherever this data appears.

const BASE = "https://pro-api.coingecko.com/api/v3";
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;
const PLAIN_SIGNED = /^-?\d+(\.\d+)?$/;

export interface TokenPrice { usd: string; change24h: string | null }

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** Reads /onchain/simple/networks/solana/token_price/... Ignores prices that are not plain decimals. */
export function parseTokenPrices(json: unknown): Record<string, TokenPrice> {
  const out: Record<string, TokenPrice> = {};
  if (!isRecord(json) || !isRecord(json.data) || !isRecord(json.data.attributes)) return out;
  const prices = json.data.attributes.token_prices;
  const changes = json.data.attributes.h24_price_change_percentage;
  if (!isRecord(prices)) return out;
  for (const [address, price] of Object.entries(prices)) {
    if (typeof price !== "string" || !PLAIN_NUMBER.test(price)) continue;
    const change = isRecord(changes) ? changes[address] : undefined;
    out[address] = {
      usd: price,
      change24h: typeof change === "string" && PLAIN_SIGNED.test(change) ? change : null,
    };
  }
  return out;
}

export async function fetchTokenPrices(addresses: string[]) {
  const key = process.env.COINGECKO_API_KEY;
  const prices: Record<string, TokenPrice> = {};
  if (!key) {
    return { prices, error: "Prices unavailable: no CoinGecko API key is set on the server." as string | null };
  }

  let error: string | null = null;
  for (let i = 0; i < addresses.length; i += 30) {
    const chunk = addresses.slice(i, i + 30);
    try {
      const res = await fetch(
        `${BASE}/onchain/simple/networks/solana/token_price/${chunk.join(",")}?include_24hr_price_change=true`,
        { headers: { "x-cg-pro-api-key": key }, next: { revalidate: 60 } },
      );
      if (res.status === 401 || res.status === 403) error = "CoinGecko rejected the API key.";
      else if (res.status === 429) error = "CoinGecko rate limit reached. Prices will return shortly.";
      else if (!res.ok) error = `CoinGecko returned an error (${res.status}).`;
      else Object.assign(prices, parseTokenPrices(await res.json()));
    } catch {
      error = "Could not reach CoinGecko.";
    }
  }
  return { prices, error };
}
