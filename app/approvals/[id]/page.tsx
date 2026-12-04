import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "../../components/Shell";
import { db } from "@/lib/db";
import { getContext } from "@/lib/context";
import { explorerAddress, type Network } from "@/lib/solana";
import {
  STATUS_LABEL,
  STATUS_STYLE,
  canDecide,
  describePayload,
  isApprover,
  isStatus,
  parseTransferPayload,
} from "@/lib/approvals";
import { decideRequest, runSimulation, submitRequest } from "../actions";
import { approveRequest, rejectRequest } from "../decide-actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

const dateText = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

const ACTION_LABEL: Record<string, string> = {
  "approval.create": "Created",
  "approval.submit": "Submitted for approval",
  "approval.approved": "Approved",
  "approval.rejected": "Rejected",
  "approval.simulated": "Simulated execution",
};

export default async function ApprovalDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { user, org, role } = await getContext();

  // Data isolation: only this organisation's requests can be opened.
  const req = await db.approvalRequest.findFirst({
    where: { id, orgId: org.id },
    include: {
      requestedBy: { select: { name: true } },
      decisions: { include: { decidedBy: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!req) notFound();

  const [logs, approverCount] = await Promise.all([
    db.auditLog.findMany({
      where: { orgId: org.id, entity: "ApprovalRequest", entityId: req.id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.membership.count({ where: { orgId: org.id, role: { in: ["owner", "admin"] } } }),
  ]);

  const status = isStatus(req.status) ? req.status : "draft";
  const rows = describePayload(req.kind, req.payload, req.amountMinor, req.currency);
  const verdict = canDecide({ role, userId: user.id, requesterId: req.requestedById, approverCount });
  const transfer = req.kind === "solana_transfer" ? parseTransferPayload(req.payload) : null;
  const canSubmit = status === "draft" && (req.requestedById === user.id || isApprover(role));

  return (
    <Shell active="Approvals" orgName={org.name} isDemo={org.isDemo}>
      <Link href="/approvals" className="text-sm text-violet-soft">← All requests</Link>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}

      {status === "simulated" && (
        <div className="rounded-xl border border-violet-main/60 bg-violet-main/20 px-4 py-3 text-sm text-violet-soft">
          SIMULATED. This request was run as a simulation. No money moved and nothing was sent to any bank or blockchain.
        </div>
      )}

      <section className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="text-base font-semibold">{req.title}</div>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] uppercase ${STATUS_STYLE[status]}`}>
            {STATUS_LABEL[status]}
          </span>
        </div>
        <div className="text-[11px] text-white/40">
          Requested by {req.requestedBy.name} on {dateText(req.createdAt)}
          {req.isDemo ? " · demo data" : ""}
        </div>

        <div className="space-y-2 border-t border-white/5 pt-3 text-xs">
          <div className="text-[11px] uppercase tracking-wide text-white/40">Preview</div>
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-4">
              <span className="text-white/40">{r.label}</span>
              <span className="break-all text-right">{r.value}</span>
            </div>
          ))}
          {transfer && (
            <>
              <a
                href={explorerAddress(transfer.to, transfer.network === "devnet" ? "devnet" : ("mainnet-beta" as Network))}
                target="_blank"
                rel="noreferrer"
                className="text-violet-soft underline"
              >
                Check the recipient on Solana Explorer
              </a>
              <p className="text-[11px] text-white/40">
                SENTINEL does not hold funds or keys and cannot sign. A real transfer would need a person to sign in their
                own wallet. Network fees are not included in the amount shown.
              </p>
            </>
          )}
        </div>
      </section>

      {/* Actions */}
      {canSubmit && (
        <form action={submitRequest} className="rounded-2xl border border-white/5 bg-ink-900 p-4">
          <input type="hidden" name="id" value={req.id} />
          <p className="mb-3 text-xs text-white/50">This is a draft. Submit it so an approver can review it.</p>
          <button type="submit" className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium">
            Submit for approval
          </button>
        </form>
      )}

      {status === "pending_approval" && (
        <form action={decideRequest} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <input type="hidden" name="id" value={req.id} />
          <div className="text-sm font-medium">Decision</div>
          {verdict.ok ? (
            <>
              {verdict.selfApproval && (
                <p className="text-[11px] text-violet-soft">
                  You are the only approver, so you can approve your own request. This will be recorded as a self-approval.
                </p>
              )}
              <input name="note" maxLength={300} placeholder="Note (optional)" className={input} />
              <div className="flex gap-2">
                <button
                  type="submit"
                  formAction={approveRequest}
                  className="rounded-full border border-up/50 bg-up/10 px-5 py-2 text-sm text-up"
                >
                  Approve
                </button>
                <button
                  type="submit"
                  formAction={rejectRequest}
                  className="rounded-full border border-down/50 bg-down/10 px-5 py-2 text-sm text-down"
                >
                  Reject
                </button>
              </div>
            </>
          ) : (
            <p className="text-xs text-white/50">{verdict.reason}</p>
          )}
        </form>
      )}

      {status === "approved" && isApprover(role) && (
        <form action={runSimulation} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <input type="hidden" name="id" value={req.id} />
          <div className="text-sm font-medium">Run this request</div>
          <p className="text-xs text-white/50">
            This runs a SIMULATION only. It is recorded in the history, but no money moves and nothing is sent anywhere.
          </p>
          <button type="submit" className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium">
            Run simulated execution
          </button>
        </form>
      )}

      {req.decisions.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-white/5 bg-ink-900 p-4 text-xs">
          <div className="text-[11px] uppercase tracking-wide text-white/40">Decisions</div>
          {req.decisions.map((d) => (
            <div key={d.id}>
              <span className={d.decision === "approved" ? "text-up" : "text-down"}>{d.decision}</span> by {d.decidedBy.name} ·{" "}
              {dateText(d.createdAt)}
              {d.note && <div className="text-white/50">“{d.note}”</div>}
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2 rounded-2xl border border-white/5 bg-ink-900 p-4 text-xs">
        <div className="text-[11px] uppercase tracking-wide text-white/40">Audit trail</div>
        {logs.length === 0 && <p className="text-white/40">No activity recorded.</p>}
        {logs.map((l) => (
          <div key={l.id} className="border-b border-white/5 pb-2">
            <div>
              {ACTION_LABEL[l.action] ?? l.action} · {l.user?.name ?? "system"}
            </div>
            <div className="text-[11px] text-white/40">{dateText(l.createdAt)}</div>
            {l.detail && <div className="text-[11px] text-white/50">{l.detail}</div>}
          </div>
        ))}
      </section>
    </Shell>
  );
            }
