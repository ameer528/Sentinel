// Exact decimal maths with BigInt. No floating point for money values.

export function parseDec(s: string): { int: bigint; scale: number } | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) return null;
  const frac = m[2] ?? "";
  return { int: BigInt(m[1] + frac), scale: frac.length };
}

/** amount x price, returned as whole cents (rounded half up). Null if either input is not a plain decimal. */
export function valueInCents(amount: string, price: string): bigint | null {
  const a = parseDec(amount);
  const p = parseDec(price);
  if (!a || !p) return null;
  const product = a.int * p.int;
  const scale = a.scale + p.scale;
  if (scale <= 2) return product * 10n ** BigInt(2 - scale);
  const divisor = 10n ** BigInt(scale - 2);
  return (product + divisor / 2n) / divisor;
}

/** 1500000000 lamports -> "1.5" */
export function lamportsToSol(lamports: bigint): string {
  const s = lamports.toString().padStart(10, "0");
  const whole = s.slice(0, -9);
  const frac = s.slice(-9).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
    }
