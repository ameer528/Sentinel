import Shell from "../../components/Shell";
import { getContext } from "@/lib/context";
import { canCreate } from "@/lib/approvals";
import { createPaymentRequest, createTransferRequest } from "../actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function NewApprovalPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { org, role } = await getContext();

  return (
    <Shell active="Approvals" orgName={org.name} isDemo={org.isDemo}>
      <h2 className="text-lg font-semibold">New request</h2>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}

      {!canCreate(role) ? (
        <p className="text-sm text-white/50">Your role can view requests but cannot create them.</p>
      ) : (
        <>
          <form action={createPaymentRequest} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
            <div className="text-sm font-medium">Payment request</div>
            <p className="text-[11px] text-white/40">A payment someone should approve before it is made.</p>
            <input name="payee" required minLength={2} maxLength={120} placeholder="Who is being paid?" className={input} />
            <input name="amount" required inputMode="decimal" maxLength={20} placeholder={`Amount (${org.currency})`} className={input} />
            <input name="purpose" maxLength={300} placeholder="What is it for? (optional)" className={input} />
            <input name="reference" maxLength={100} placeholder="Invoice or reference (optional)" className={input} />
            <div className="flex gap-2">
              <button
                type="submit"
                name="intent"
                value="submit"
                className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
              >
                Submit for approval
              </button>
              <button
                type="submit"
                name="intent"
                value="draft"
                className="rounded-full border border-white/20 px-5 py-2 text-sm text-white/70"
              >
                Save draft
              </button>
            </div>
          </form>

          <form action={createTransferRequest} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
            <div className="text-sm font-medium">Solana transfer proposal</div>
            <p className="text-[11px] text-white/40">
              A preview of a SOL transfer. SENTINEL never holds keys or signs anything: a real transfer would need a person
              to sign in their own wallet.
            </p>
            <input name="to" required maxLength={60} placeholder="Recipient Solana address" className={input} />
            <input name="amountSol" required inputMode="decimal" maxLength={30} placeholder="Amount in SOL" className={input} />
            <select name="network" defaultValue="devnet" className={input}>
              <option value="devnet">Devnet (test network)</option>
              <option value="mainnet-beta">Mainnet</option>
            </select>
            <input name="memo" maxLength={100} placeholder="Memo (optional)" className={input} />
            <div className="flex gap-2">
              <button
                type="submit"
                name="intent"
                value="submit"
                className="rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-2 text-sm font-medium"
              >
                Submit for approval
              </button>
              <button
                type="submit"
                name="intent"
                value="draft"
                className="rounded-full border border-white/20 px-5 py-2 text-sm text-white/70"
              >
                Save draft
              </button>
            </div>
          </form>
        </>
      )}
    </Shell>
  );
            }
