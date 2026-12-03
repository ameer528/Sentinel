import Link from "next/link";
import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { formatAmount } from "@/lib/money";
import { lamportsToSol } from "@/lib/decimal";
import {
  STATUSES,
  STATUS_LABEL,
  STATUS_STYLE,
  isApprover,
  isStatus,
  parsePolicy,
  parseTransferPayload,
} from "@/lib/approvals";

export const dynamic = "force-dynamic";

const dateText = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const { org, role } = await getContext();
  const filter = sp.status && isStatus(sp.status) ? sp.status : null;

  const [requests, settings] = await Promise.all([
    db.approvalRequest.findMany({
      where: { orgId: org.id, ...(filter ? { status: filter } : {}) },
      include: { requestedBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.orgSetting.findMany({ where: { orgId: org.id, key: { startsWith: "approval." } } }),
  ]);
  const policy = parsePolicy(Object.fromEntries(settings.map((s) => [s.key, s.value])));

  return (
    <Shell active="Approvals" orgName={org.name} isDemo={org.isDemo}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Approval centre</h2>
        <Link
          href="/approvals/new"
          className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-4 py-2 text-sm font-medium"
        >
          New request
        </Link>
      </div>
      <p className="text-xs text-white/40">
        Nothing is paid or sent without a human approving it here. In this version, running an approved request is a
        SIMULATION: it is recorded, but no money moves.
      </p>

      <div className="rounded-2xl border border-white/5 bg-ink-900 p-4 text-xs text-white/60">
        <div className="mb-1 text-[11px] uppercase tracking-wide text-white/40">Spending limits</div>
        Per request: {org.currency} {formatAmount(policy.perRequestMinor)} · Per day: {org.currency}{" "}
        {formatAmount(policy.dailyMinor)} · Max per SOL transfer: {lamportsToSol(policy.maxSolLamports)} SOL
        {isApprover(role) && (
          <Link href="/approvals/policy" className="ml-2 text-violet-soft underline">
            Edit
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-2 text-[11px]">
        <Link
          href="/approvals"
          className={`rounded-full border px-3 py-1 ${!filter ? "border-violet-main/60 text-violet-soft" : "border-white/10 text-white/50"}`}
        >
          All
        </Link>
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/approvals?status=${s}`}
            className={`rounded-full border px-3 py-1 ${filter === s ? "border-violet-main/60 text-violet-soft" : "border-white/10 text-white/50"}`}
          >
            {STATUS_LABEL[s]}
          </Link>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
        {requests.length === 0 && <p className="p-6 text-sm text-white/40">No requests here yet.</p>}
        {requests.map((r) => {
          const status = isStatus(r.status) ? r.status : "draft";
          const amount =
            r.kind === "payment" && r.amountMinor !== null
              ? `${r.currency} ${formatAmount(r.amountMinor)}`
              : `${parseTransferPayload(r.payload)?.amountSol ?? "?"} SOL`;
          return (
            <Link key={r.id} href={`/approvals/${r.id}`} className="block space-y-1 border-b border-white/5 px-4 py-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm">{r.title}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase ${STATUS_STYLE[status]}`}>
                  {STATUS_LABEL[status]}
                </span>
              </div>
              <div className="text-white/50">
                {amount} · by {r.requestedBy.name} · {dateText(r.createdAt)}
                {r.isDemo ? " · demo" : ""}
              </div>
            </Link>
          );
        })}
      </section>
    </Shell>
  );
                                                           }
