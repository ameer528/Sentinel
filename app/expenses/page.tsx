import Shell from "../components/Shell";
import { db } from "@/lib/db";
import { getCurrentOrg } from "@/lib/org";
import { formatAmount } from "@/lib/money";
import { EXPENSE_CATEGORIES, totalsByCategory } from "@/lib/expense-input";
import { recordExpense } from "./actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const sp = await searchParams;
  const org = await getCurrentOrg();
  if (!org) {
    return (
      <Shell active="Expenses">
        <p className="text-sm text-white/50">No workspace yet. Run the demo seed first.</p>
      </Shell>
    );
  }

  const expenses = await db.expense.findMany({
    where: { orgId: org.id },
    orderBy: { incurredAt: "desc" },
  });
  const totals = totalsByCategory(expenses);
  const today = new Date().toISOString().slice(0, 10);
  const date = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: org.timezone, dateStyle: "medium" });

  return (
    <Shell active="Expenses" orgName={org.name} isDemo={org.isDemo}>
      <h2 className="text-lg font-semibold">Expenses</h2>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}
      {sp.saved && (
        <div className="rounded-xl border border-up/40 bg-up/10 px-4 py-2 text-sm text-up">Expense saved.</div>
      )}

      <section className="rounded-2xl border border-white/5 bg-ink-900 p-4">
        <div className="mb-2 text-sm font-medium">By category</div>
        {totals.length === 0 && <p className="text-sm text-white/40">No expenses yet.</p>}
        {totals.map((t) => (
          <div key={t.category} className="flex justify-between border-b border-white/5 py-2 text-xs">
            <span>{t.category}</span>
            <span>{org.currency} {formatAmount(t.totalMinor)}</span>
          </div>
        ))}
      </section>

      <form action={recordExpense} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <div className="text-sm font-medium">Add an expense</div>
        <select name="category" required defaultValue="" className={input}>
          <option value="" disabled>Category</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <input name="description" required minLength={2} maxLength={200} placeholder="Description" className={input} />
        <input name="amount" required inputMode="decimal" maxLength={20} placeholder={`Amount (${org.currency})`} className={input} />
        <input name="incurredDate" type="date" required defaultValue={today} className={input} />
        <button
          type="submit"
          className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
        >
          Save expense
        </button>
      </form>

      <section className="overflow-hidden rounded-2xl border border-white/5 bg-ink-900">
        <div className="grid grid-cols-3 border-b border-white/5 px-4 py-2 text-[11px] text-white/40">
          <span>Description</span><span>Amount</span><span>Date</span>
        </div>
        {expenses.length === 0 && <p className="p-6 text-sm text-white/40">No expenses recorded yet.</p>}
        {expenses.map((e) => (
          <div key={e.id} className="grid grid-cols-3 items-center border-b border-white/5 px-4 py-3 text-xs">
            <span>
              {e.description}
              <span className="block text-[10px] text-white/40">
                {e.category}{e.isDemo ? " · demo" : ""}
              </span>
            </span>
            <span>{formatAmount(e.amountMinor)}</span>
            <span>{date(e.incurredAt)}</span>
          </div>
        ))}
      </section>
    </Shell>
  );
}
