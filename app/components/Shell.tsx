import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { logout } from "../auth/actions";

// Each type of organisation only sees the modules that apply to it.
const BUSINESS_MODULES = [
  { name: "Dashboard", href: "/" },
  { name: "Assistant", href: "/assistant" },
  { name: "Approvals", href: "/approvals" },
  { name: "Customers", href: "/customers" },
  { name: "Invoices", href: "/invoices" },
  { name: "Payments", href: "/payments" },
  { name: "Expenses", href: "/expenses" },
];

const WEB3_MODULES = [
  { name: "Treasury", href: "/treasury" },
  { name: "Assistant", href: "/assistant" },
  { name: "Approvals", href: "/approvals" },
  { name: "Wallets", href: "/wallets" },
];

export default async function Shell({
  active,
  orgName,
  isDemo,
  children,
}: {
  active: string;
  orgName?: string;
  isDemo?: boolean;
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  let isWeb3 = false;
  if (user) {
    const membership = await db.membership.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      include: { org: { select: { type: true } } },
    });
    isWeb3 = membership?.org.type === "web3_startup" || membership?.org.type === "dao";
  }
  const modules = isWeb3 ? WEB3_MODULES : BUSINESS_MODULES;

  return (
    <div className="min-h-screen bg-ink-950 pb-20 md:pb-0 md:flex print:pb-0">
      <aside className="hidden md:flex md:w-56 flex-col gap-1 border-r border-white/5 bg-ink-900 p-4 print:hidden">
        <div className="mb-6 text-lg font-semibold tracking-wide">
          <span className="text-violet-soft">◆</span> SENTINEL
        </div>
        {modules.map((m) => (
          <Link
            key={m.name}
            href={m.href}
            className={`rounded-full px-4 py-2 text-sm ${
              m.name === active
                ? "bg-gradient-to-r from-violet-main to-violet-deep text-white"
                : "text-white/50"
            }`}
          >
            {m.name}
          </Link>
        ))}
      </aside>

      <main className="flex-1 p-4 md:p-8 space-y-4 print:p-0">
        <header className="flex items-center justify-between gap-2 print:hidden">
          <h1 className="text-xl font-semibold md:hidden">
            <span className="text-violet-soft">◆</span> SENTINEL
          </h1>
          <div className="ml-auto flex items-center gap-2">
            <span className="rounded-full border border-white/10 bg-ink-800 px-3 py-1 text-xs text-white/60">
              {orgName ?? user?.name ?? "No workspace yet"}
            </span>
            {user && (
              <form action={logout}>
                <button type="submit" className="rounded-full border border-white/10 px-3 py-1 text-xs text-white/60">
                  Sign out
                </button>
              </form>
            )}
          </div>
        </header>

        {isDemo && (
          <div className="rounded-xl border border-violet-main/40 bg-violet-main/10 px-4 py-2 text-xs text-violet-soft print:hidden">
            DEMO DATA: shared sample records, reset on every update. Never enter real information here.
          </div>
        )}

        {children}
      </main>

      <nav className="fixed bottom-0 inset-x-0 flex gap-5 overflow-x-auto whitespace-nowrap border-t border-white/5 bg-ink-900 px-4 py-3 text-xs md:hidden print:hidden">
        {modules.map((m) => (
          <Link key={m.name} href={m.href} className={m.name === active ? "text-violet-soft" : "text-white/40"}>
            {m.name}
          </Link>
        ))}
      </nav>
    </div>
  );
        }
