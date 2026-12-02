import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { summarizeInvoices } from "@/lib/reports";
import { formatAmount } from "@/lib/money";
import { createCustomer } from "./actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const sp = await searchParams;
  const org = await getCurrentOrg();

  if (!org) {
    return (
      <Shell active="Customers">
        <p className="text-sm text-white/50">No workspace yet. Run the demo seed first.</p>
      </Shell>
    );
  }

  const customers = await db.customer.findMany({
    where: { orgId: org.id },
    include: { invoices: { include: { items: true, payments: true } } },
    orderBy: { createdAt: "desc" },
  });

  const rows = customers.map((c) => {
    const summary = summarizeInvoices(
      c.invoices.map((i) => ({
        id: i.id,
        number: i.number,
        customerName: c.name,
        dueDate: i.dueDate,
        items: i.items,
        payments: i.payments,
      })),
      new Date(),
    );
    return { customer: c, owedMinor: summary.outstandingMinor, invoiceCount: c.invoices.length };
  });

  return (
    <Shell active="Customers" orgName={org.name} isDemo={org.isDemo}>
      <h2 className="text-lg font-semibold">Customers</h2>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}
      {sp.saved && (
        <div className="rounded-xl border border-up/40 bg-up/10 px-4 py-2 text-sm text-up">Customer saved.</div>
      )}

      <form action={createCustomer} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <div className="text-sm font-medium">Add a customer</div>
        <input name="name" required minLength={2} maxLength={120} placeholder="Name *" className={input} />
        <input name="email" type="email" maxLength={200} placeholder="Email (optional)" className={input} />
        <input name="phone" maxLength={40} placeholder="Phone (optional)" className={input} />
        <textarea name="notes" maxLength={1000} rows={2} placeholder="Notes (optional)" className={input} />
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
        >
          Save customer
        </button>
      </form>

      <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
        <div className="grid grid-cols-3 border-b border-white/5 px-4 py-2 text-[11px] text-white/40">
          <span>Customer</span>
          <span>Invoices</span>
          <span>Owes ({org.currency})</span>
        </div>
        {rows.length === 0 && <p className="p-6 text-sm text-white/40">No customers yet. Add one above.</p>}
        {rows.map(({ customer, owedMinor, invoiceCount }) => (
          <div key={customer.id} className="grid grid-cols-3 items-center border-b border-white/5 px-4 py-3 text-xs">
            <span>
              {customer.name}
              <span className="block text-[10px] text-white/40">
                {customer.email ?? customer.phone ?? "No contact info"}
                {customer.isDemo ? " · demo" : ""}
              </span>
            </span>
            <span>{invoiceCount}</span>
            <span className={owedMinor > 0 ? "text-down" : "text-white/50"}>{formatAmount(owedMinor)}</span>
          </div>
        ))}
      </section>
    </Shell>
  );
}
