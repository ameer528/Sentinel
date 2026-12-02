import Link from "next/link";
import Shell from "../../components/Shell";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { MAX_ITEMS } from "@/lib/invoice-input";
import { createInvoice } from "../actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const sp = await searchParams;
  const org = await getCurrentOrg();
  if (!org) {
    return (
      <Shell active="Invoices">
        <p className="text-sm text-white/50">No workspace yet. Run the demo seed first.</p>
      </Shell>
    );
  }

  const customers = await db.customer.findMany({ where: { orgId: org.id }, orderBy: { name: "asc" } });
  const defaultDue = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return (
    <Shell active="Invoices" orgName={org.name} isDemo={org.isDemo}>
      <h2 className="text-lg font-semibold">New invoice</h2>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}

      {customers.length === 0 ? (
        <p className="text-sm text-white/50">
          You need a customer first.{" "}
          <Link href="/customers" className="text-violet-soft underline">Add one here</Link>.
        </p>
      ) : (
        <form action={createInvoice} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
          <label className="block text-xs text-white/50">Customer *</label>
          <select name="customerId" required className={input} defaultValue="">
            <option value="" disabled>Choose a customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <label className="block text-xs text-white/50">Due date *</label>
          <input name="dueDate" type="date" required defaultValue={defaultDue} className={input} />

          <div className="pt-2 text-xs text-white/50">
            Items (amounts in {org.currency}, e.g. 4500.00). Leave unused rows empty.
          </div>
          {Array.from({ length: MAX_ITEMS }, (_, i) => (
            <div key={i} className="grid grid-cols-6 gap-2">
              <input name={`item${i}_desc`} maxLength={200} placeholder="Description" className={`${input} col-span-6`} />
              <input name={`item${i}_qty`} inputMode="numeric" maxLength={10} placeholder="Qty" className={`${input} col-span-2`} />
              <input name={`item${i}_price`} inputMode="decimal" maxLength={20} placeholder="Unit price" className={`${input} col-span-4`} />
            </div>
          ))}

          <textarea name="notes" maxLength={1000} rows={2} placeholder="Notes (optional)" className={input} />
          <button
            type="submit"
            className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
          >
            Create invoice
          </button>
        </form>
      )}
    </Shell>
  );
            }
