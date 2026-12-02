import { invoiceTotal, invoiceStatus, sumAmounts, type InvoiceStatus } from "./money.ts";

export interface InvoiceInput {
  id: string;
  number: string;
  customerName: string;
  dueDate: Date;
  items: { quantity: number; unitPriceMinor: number }[];
  payments: { amountMinor: number }[];
}

export interface InvoiceRow {
  id: string;
  number: string;
  customerName: string;
  dueDate: Date;
  totalMinor: number;
  paidMinor: number;
  balanceMinor: number;
  status: InvoiceStatus;
}

export function summarizeInvoices(invoices: InvoiceInput[], now: Date) {
  const rows: InvoiceRow[] = invoices.map((inv) => {
    const totalMinor = invoiceTotal(inv.items);
    const paidMinor = sumAmounts(inv.payments.map((p) => p.amountMinor));
    return {
      id: inv.id,
      number: inv.number,
      customerName: inv.customerName,
      dueDate: inv.dueDate,
      totalMinor,
      paidMinor,
      balanceMinor: Math.max(totalMinor - paidMinor, 0),
      status: invoiceStatus(totalMinor, paidMinor, inv.dueDate, now),
    };
  });
  const outstandingMinor = sumAmounts(rows.map((r) => r.balanceMinor));
  const overdueCount = rows.filter((r) => r.status === "overdue").length;
  return { rows, outstandingMinor, overdueCount };
}
