import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { demoLogin, login } from "../auth/actions";
import { demoLoginWeb3 } from "../auth/demo-actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-3 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;

  const user = await getSessionUser();
  if (user) {
    const membership = await db.membership.findFirst({ where: { userId: user.id } });
    if (membership) redirect("/");
  }

  const secretOk = (process.env.SESSION_SECRET ?? "").length >= 32;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-5 p-6">
      <div>
        <div className="text-2xl font-semibold tracking-wide">
          <span className="text-violet-soft">◆</span> SENTINEL
        </div>
        <p className="mt-1 text-sm text-white/50">Your Business. Your Money. One Intelligent System.</p>
      </div>

      {!secretOk && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-xs text-down">
          Server setup incomplete: SESSION_SECRET is missing or shorter than 32 characters, so sign-in is disabled.
        </div>
      )}
      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}

      <form action={login} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <div className="text-sm font-medium">Sign in</div>
        <input name="email" type="email" required autoComplete="email" maxLength={200} placeholder="Email" className={input} />
        <input name="password" type="password" required autoComplete="current-password" maxLength={200} placeholder="Password" className={input} />
        <button
          type="submit"
          className="w-full rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-3 text-sm font-medium"
        >
          Sign in
        </button>
        <p className="text-center text-xs text-white/50">
          New here?{" "}
          <Link href="/signup" className="text-violet-soft underline">
            Create an account
          </Link>
        </p>
      </form>

      <div className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <div className="text-sm font-medium">Just looking?</div>
        <p className="text-xs text-white/50">
          Open a shared demo workspace with sample data. It is reset on every update, so never enter real information.
        </p>
        <form action={demoLogin}>
          <button type="submit" className="w-full rounded-full border border-white/20 px-5 py-3 text-sm text-white/80">
            Open business demo (retail store)
          </button>
        </form>
        <form action={demoLoginWeb3}>
          <button type="submit" className="w-full rounded-full border border-white/20 px-5 py-3 text-sm text-white/80">
            Open Web3 treasury demo (Solana startup)
          </button>
        </form>
      </div>
    </main>
  );
}
