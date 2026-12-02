import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "../../components/Shell";
import PrintButton from "../../components/PrintButton";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { summarizeInvoices } from "@/lib/reports";
import { formatAmount } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function InvoiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await getCurrentOrg();
  if (!org) notFound();

  // Data isolation: only invoices of this organisation can be opened.
  const invoice = await db.invoice.findFirst({
    where: { id, orgId: org.id },
    include: { customer: true, items: true, payments: true },
  });
  if (!invoice) notFound();

  const row = summarizeInvoices(
    [
      {
        id: invoice.id,
        number: invoice.number,
        customerName: invoice.customer.name,
        dueDate: invoice.dueDate,
        items: invoice.items,
        payments: invoice.payments,
      },
    ],
    new Date(),
  ).rows[0];

  const money = (n: number) => `${org.currency} ${formatAmount(n)}`;
  const date = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: org.timezone, dateStyle: "medium" });

  return (
    <Shell active="Invoices" orgName={org.name} isDemo={org.isDemo}>
      <div className="flex items-center justify-between print:hidden">
        <Link href="/invoices" className="text-sm text-violet-soft">← All invoices</Link>
        <PrintButton />
      </div>

      <article className="rounded-2xl bg-white p-6 text-neutral-900 print:rounded-none print:p-0">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-lg font-semibold">{org.name}</div>
            {invoice.isDemo && (
              <div className="mt-1 text-xs font-medium text-purple-700">DEMO DATA: not a real invoice</div>
            )}
          </div>
          <div className="text-right">
            <div className="text-xl font-bold tracking-wide">INVOICE</div>
            <div className="text-sm">{invoice.number}</div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs uppercase text-neutral-500">Bill to</div>
            <div className="font-medium">{invoice.customer.name}</div>
            {invoice.customer.email && <div>{invoice.customer.email}</div>}
            {invoice.customer.phone && <div>{invoice.customer.phone}</div>}
          </div>
          <div className="text-right">
            <div><span className="text-neutral-500">Issued:</span> {date(invoice.issueDate)}</div>
            <div><span className="text-neutral-500">Due:</span> {date(invoice.dueDate)}</div>
            <div className="font-medium uppercase">{row.status.replace("_", " ")}</div>
          </div>
        </div>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-300 text-left text-xs uppercase text-neutral-500">
              <th className="py-2">Description</th>
              <th className="py-2 text-right">Qty</th>
              <th className="py-2 text-right">Unit</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((it) => (
              <tr key={it.id} className="border-b border-neutral-200">
                <td className="py-2">{it.description}</td>
                <td className="py-2 text-right">{it.quantity}</td>
                <td className="py-2 text-right">{formatAmount(it.unitPriceMinor)}</td>
                <td className="py-2 text-right">{formatAmount(it.quantity * it.unitPriceMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 ml-auto w-full max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><span>Total</span><span>{money(row.totalMinor)}</span></div>
          <div className="flex justify-between"><span>Paid</span><span>{money(row.paidMinor)}</span></div>
          <div className="flex justify-between border-t border-neutral-300 pt-1 font-semibold">
            <span>Balance due</span><span>{money(row.balanceMinor)}</span>
          </div>
        </div>

        {invoice.notes && <p className="mt-6 text-sm text-neutral-600">{invoice.notes}</p>}
      </article>
    </Shell>
  );
}
