import Link from "next/link";
import Shell from "../../components/Shell";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { lamportsToSol } from "@/lib/decimal";
import { isApprover, minorToPlain, parsePolicy } from "@/lib/approvals";
import { updatePolicy } from "../actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function PolicyPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const sp = await searchParams;
  const { org, role } = await getContext();
  const settings = await db.orgSetting.findMany({ where: { orgId: org.id, key: { startsWith: "approval." } } });
  const policy = parsePolicy(Object.fromEntries(settings.map((s) => [s.key, s.value])));

  return (
    <Shell active="Approvals" orgName={org.name} isDemo={org.isDemo}>
      <Link href="/approvals" className="text-sm text-violet-soft">← Approval centre</Link>
      <h2 className="text-lg font-semibold">Spending limits</h2>
      <p className="text-xs text-white/40">
        Requests above these limits are blocked. They apply to everyone, and approvers cannot approve past them.
      </p>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}
      {sp.saved && (
        <div className="rounded-xl border border-up/40 bg-up/10 px-4 py-2 text-sm text-up">Limits saved.</div>
      )}

      {!isApprover(role) ? (
        <p className="text-sm text-white/50">Only owners and admins can change spending limits.</p>
      ) : (
        <form action={updatePolicy} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <label className="block text-xs text-white/50">Maximum per payment request ({org.currency})</label>
          <input name="perRequest" required inputMode="decimal" defaultValue={minorToPlain(policy.perRequestMinor)} className={input} />
          <label className="block text-xs text-white/50">Maximum approved per 24 hours ({org.currency})</label>
          <input name="daily" required inputMode="decimal" defaultValue={minorToPlain(policy.dailyMinor)} className={input} />
          <label className="block text-xs text-white/50">Maximum per SOL transfer request (SOL)</label>
          <input name="maxSol" required inputMode="decimal" defaultValue={lamportsToSol(policy.maxSolLamports)} className={input} />
          <button type="submit" className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium">
            Save limits
          </button>
        </form>
      )}
    </Shell>
  );
        }
