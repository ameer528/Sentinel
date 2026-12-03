import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { CURRENCIES, ORG_TYPES } from "@/lib/auth-input";
import { signup } from "../auth/actions";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-xl border border-white/10 bg-ink-800 px-3 py-3 text-sm text-white placeholder-white/30 outline-none focus:border-violet-main";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;

  const user = await getSessionUser();
  if (user) {
    const membership = await db.membership.findFirst({ where: { userId: user.id } });
    if (membership) redirect("/");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-5 p-6">
      <div>
        <div className="text-2xl font-semibold tracking-wide">
          <span className="text-violet-soft">◆</span> SENTINEL
        </div>
        <p className="mt-1 text-sm text-white/50">Create your account and your private workspace.</p>
      </div>

      {sp.error && (
        <div className="rounded-xl border border-down/40 bg-down/10 px-4 py-2 text-sm text-down">{sp.error}</div>
      )}

      <form action={signup} className="space-y-3 rounded-2xl border border-white/5 bg-ink-900 p-4">
        <input name="name" required minLength={2} maxLength={80} autoComplete="name" placeholder="Your name" className={input} />
        <input name="orgName" required minLength={2} maxLength={100} placeholder="Organisation name" className={input} />
        <select name="orgType" required defaultValue="" className={input}>
          <option value="" disabled>What kind of organisation?</option>
          {ORG_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select name="currency" required defaultValue="USD" className={input}>
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <input name="email" type="email" required autoComplete="email" maxLength={200} placeholder="Email" className={input} />
        <input name="password" type="password" required minLength={10} maxLength={200} autoComplete="new-password" placeholder="Password (10+ characters)" className={input} />
        <input name="confirm" type="password" required minLength={10} maxLength={200} autoComplete="new-password" placeholder="Repeat password" className={input} />
        <button
          type="submit"
          className="w-full rounded-full bg-gradient-to-r from-violet-main to-violet-deep px-5 py-3 text-sm font-medium"
        >
          Create account
        </button>
        <p className="text-center text-xs text-white/50">
          Already have an account?{" "}
          <Link href="/login" className="text-violet-soft underline">
            Sign in
          </Link>
        </p>
      </form>
    </main>
  );
    }
