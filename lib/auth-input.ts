import { clean } from "./text.ts";

export const ORG_TYPES = [
  { value: "small_business", label: "Small business" },
  { value: "agency", label: "Agency or freelancer" },
  { value: "retail", label: "Retail or commerce" },
  { value: "restaurant", label: "Restaurant or hospitality" },
  { value: "web3_startup", label: "Web3 startup" },
  { value: "dao", label: "DAO or protocol" },
  { value: "other", label: "Other" },
] as const;

export const CURRENCIES = ["USD", "EUR", "GBP", "NGN", "KES", "GHS", "ZAR", "INR"] as const;

const COMMON_PASSWORDS = ["password123", "1234567890", "qwertyuiop", "passwordpassword", "iloveyou123", "0123456789"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(v: unknown): string {
  return clean(v, 200).toLowerCase();
}

function password(v: unknown): string {
  return typeof v === "string" ? v.slice(0, 200) : "";
}

export function validateSignup(raw: Record<string, unknown>) {
  const errors: string[] = [];
  const name = clean(raw.name, 80);
  const orgName = clean(raw.orgName, 100);
  const email = normalizeEmail(raw.email);
  const pw = password(raw.password);
  const confirm = password(raw.confirm);
  const orgType = clean(raw.orgType, 30);
  const currency = clean(raw.currency, 3);

  if (name.length < 2) errors.push("Enter your name.");
  if (orgName.length < 2) errors.push("Enter your organisation name.");
  if (!ORG_TYPES.some((t) => t.value === orgType)) errors.push("Choose an organisation type.");
  if (!(CURRENCIES as readonly string[]).includes(currency)) errors.push("Choose a currency.");
  if (!EMAIL.test(email)) errors.push("Enter a valid email address.");
  if (pw.length < 10) errors.push("Password must be at least 10 characters.");
  else if (COMMON_PASSWORDS.includes(pw.toLowerCase()) || pw.toLowerCase() === email) errors.push("Choose a less guessable password.");
  if (pw !== confirm) errors.push("Passwords do not match.");

  if (errors.length > 0) return { ok: false as const, errors };
  return { ok: true as const, value: { name, orgName, orgType, currency, email, password: pw } };
}

export function validateLogin(raw: Record<string, unknown>) {
  const email = normalizeEmail(raw.email);
  const pw = password(raw.password);
  if (!EMAIL.test(email) || pw.length === 0) return { ok: false as const };
  return { ok: true as const, value: { email, password: pw } };
}
