import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { summarizeInvoices } from "@/lib/reports";
import { formatAmount } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/payment-input";
import { recordPayment, verifyPayment } from "./actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const sp = await searchParams;
  const org = await getCurrentOrg();
  if (!org) {
    return (
      <Shell active="Payments">
        <p className="text-sm text-white/50">No workspace yet. Run the demo seed first.</p>
      </Shell>
    );
  }

  const [invoices, payments] = await Promise.all([
    db.invoice.findMany({
      where: { orgId: org.id },
      include: { customer: true, items: true, payments: true },
      orderBy: { createdAt: "desc" },
    }),
    db.payment.findMany({
      where: { orgId: org.id },
      include: { invoice: { select: { number: true } } },
      orderBy: { receivedAt: "desc" },
      take: 50,
    }),
  ]);

  const open = summarizeInvoices(
    invoices.map((i) => ({
      id: i.id,
      number: i.number,
      customerName: i.customer.name,
      dueDate: i.dueDate,
      items: i.items,
      payments: i.payments,
    })),
    new Date(),
  ).rows.filter((r) => r.balanceMinor > 0);

  const today = new Date().toISOString().slice(0, 10);
  const date = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: org.timezone, dateStyle: "medium" });

  return (
    <Shell active="Payments" orgName={org.name} isDemo={org.isDemo}>
      <h2 className="text-lg font-semibold">Payments</h2>
      <p className="text-xs text-white/40">
        Payments here are recorded by hand. SENTINEL does not move money or confirm bank transfers.
      </p>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}
      {sp.saved && (
        <div className="rounded-xl border border-up/40 bg-up/10 px-4 py-2 text-sm text-up">Payment recorded.</div>
      )}

      {open.length === 0 ? (
        <p className="text-sm text-white/50">No invoices with a balance due. Nothing to record a payment against.</p>
      ) : (
        <form action={recordPayment} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <div className="text-sm font-medium">Record a payment received</div>
          <select name="invoiceId" required defaultValue="" className={input}>
            <option value="" disabled>Choose an invoice</option>
            {open.map((r) => (
              <option key={r.id} value={r.id}>
                {r.number} · {r.customerName} · balance {formatAmount(r.balanceMinor)}
              </option>
            ))}
          </select>
          <input name="amount" required inputMode="decimal" maxLength={20} placeholder={`Amount (${org.currency})`} className={input} />
          <select name="method" required defaultValue="" className={input}>
            <option value="" disabled>Payment method</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{m.replace("_", " ")}</option>
            ))}
          </select>
          <input name="reference" maxLength={100} placeholder="Reference (optional)" className={input} />
          <input name="receivedDate" type="date" required defaultValue={today} className={input} />
          <button
            type="submit"
            className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
          >
            Record payment
          </button>
        </form>
      )}

      <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
        <div className="grid grid-cols-4 border-b border-white/5 px-4 py-2 text-[11px] text-white/40">
          <span>Invoice</span><span>Amount</span><span>Date</span><span>Status</span>
        </div>
        {payments.length === 0 && <p className="p-6 text-sm text-white/40">No payments recorded yet.</p>}
        {payments.map((p) => (
          <div key={p.id} className="grid grid-cols-4 items-center border-b border-white/5 px-4 py-3 text-xs">
            <span>
              {p.invoice?.number ?? "—"}
              <span className="block text-[10px] text-white/40">
                {p.method.replace("_", " ")}
                {p.reference ? ` · ${p.reference}` : ""}
                {p.isDemo ? " · demo" : ""}
              </span>
            </span>
            <span>{formatAmount(p.amountMinor)}</span>
            <span>{date(p.receivedAt)}</span>
            <span>
              {p.verified ? (
                <span className="text-up">verified</span>
              ) : (
                <form action={verifyPayment}>
                  <input type="hidden" name="id" value={p.id} />
                  <button type="submit" className="rounded-full border border-white/20 px-2 py-1 text-[10px] text-white/70">
                    Mark verified
                  </button>
                </form>
              )}
            </span>
          </div>
        ))}
      </section>
    </Shell>
  );
}
