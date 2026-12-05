// Plain-language age of an event, for labels like "about 4 months ago". Pure function.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ageLabel(unixSeconds: number | null, now: Date): string | null {
  if (unixSeconds === null || !Number.isFinite(unixSeconds)) return null;
  const diffMs = now.getTime() - unixSeconds * 1000;
  if (diffMs < 60_000) return "just now";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${plural(days, "day")} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `about ${plural(months, "month")} ago`;
  return `about ${plural(Math.floor(days / 365) || 1, "year")} ago`;
}

/** True when the event is more than the given number of days old. */
export function isOlderThanDays(unixSeconds: number | null, days: number, now: Date): boolean {
  if (unixSeconds === null || !Number.isFinite(unixSeconds)) return false;
  return now.getTime() - unixSeconds * 1000 > days * 86_400_000;
}
