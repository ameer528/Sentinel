import { getContext } from "@/lib/context";
import { lamportsToSol } from "@/lib/decimal";
import { rawToDecimal } from "@/lib/classify";
import { parsePeriod, periodStart } from "@/lib/agent-tools";
import { buildCsv } from "@/lib/treasury";
import { loadTreasuryTransactions } from "@/lib/treasury-db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { org } = await getContext();
  const period = parsePeriod(new URL(req.url).searchParams.get("period"), "week");
  const start = periodStart(period, new Date());

  const rows = (await loadTreasuryTransactions(org.id)).filter(
    (t) => !start || t.blockTime.getTime() >= start.getTime(),
  );

  const csv = buildCsv(
    ["date_utc", "wallet", "type", "direction", "asset", "amount", "category", "signature", "data_source"],
    rows.map((t) => {
      const valid = /^\d+$/.test(t.amountRaw);
      const amount = !valid
        ? ""
        : t.tokenMint === null
          ? lamportsToSol(BigInt(t.amountRaw))
          : rawToDecimal(BigInt(t.amountRaw), t.decimals);
      return [
        t.blockTime.toISOString(),
        t.wallet.name,
        t.type,
        t.direction,
        t.tokenMint === null ? "SOL" : (t.symbol ?? t.tokenMint),
        amount,
        t.category?.name ?? "Uncategorised",
        t.signature,
        t.isDemo ? "DEMO sample (not on-chain)" : "Live blockchain (synced)",
      ];
    }),
  );

  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="sentinel-treasury-${period}.csv"`,
    },
  });
}
