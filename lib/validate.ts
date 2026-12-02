// Server-side input checks. Every form goes through these before touching the database.

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, max);
}

export function validateCustomer(raw: Record<string, unknown>) {
  const name = clean(raw.name, 120);
  const email = clean(raw.email, 200);
  const phone = clean(raw.phone, 40);
  const notes = clean(raw.notes, 1000);

  const errors: string[] = [];
  if (name.length < 2) errors.push("Name must be at least 2 characters.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email looks invalid.");
  if (phone && !/^[0-9+()\-\s]{5,40}$/.test(phone)) errors.push("Phone looks invalid.");

  if (errors.length > 0) return { ok: false as const, errors };
  return {
    ok: true as const,
    value: { name, email: email || null, phone: phone || null, notes: notes || null },
  };
}
