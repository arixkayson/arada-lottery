export function formatDrawDate(drawDate: string, drawTime?: string | null) {
  const source = combineDrawDateTime(drawDate, drawTime) ?? drawDate;
  const date = new Date(source);
  return Number.isNaN(date.getTime())
    ? drawDate
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

// Combines a draw date with an optional "HH:MM" time into an ISO-ish string.
// Date-only values are anchored to midnight so parsing is timezone-safe.
export function combineDrawDateTime(
  drawDate: string,
  drawTime?: string | null,
): string | null {
  const date = (drawDate ?? "").trim();
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;

  const time = (drawTime ?? "").trim();
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time);
  if (!match) return `${date}T00:00:00`;

  const hours = match[1].padStart(2, "0");
  const minutes = match[2];
  const seconds = match[3] ?? "00";
  return `${date}T${hours}:${minutes}:${seconds}`;
}

// Remaining-time badge for a lottery draw. Accepts an optional time and the
// lottery status so past-due draws never render a negative day count.
export function daysUntilDrawAmharic(
  drawDate: string,
  drawTime?: string | null,
  status?: string | null,
) {
  const source = combineDrawDateTime(drawDate, drawTime);
  if (!source) return "በቅርቡ";
  const time = new Date(source).getTime();
  if (Number.isNaN(time)) return "በቅርቡ";

  const diff = time - Date.now();
  if (diff <= 0) {
    return status?.toLowerCase() === "completed"
      ? "ተጠናቋል"
      : "ዕጣው በመጠባበቅ ላይ";
  }

  const HOUR = 3_600_000;
  if (diff >= 24 * HOUR) {
    const days = Math.ceil(diff / 86_400_000);
    return `${days} ቀን ቀረው`;
  }

  const hours = Math.floor(diff / HOUR);
  const minutes = Math.floor((diff % HOUR) / 60_000);
  return `${hours} ሰዓት ${minutes} ደቂቃ ቀረው`;
}

export function formatPrizeDisplay(prizeTitle: string | null) {
  const raw = (prizeTitle ?? "").trim();
  if (!raw) return "ዋናው ሽልማት";
  if (/^[\d,.\s]+$/.test(raw)) {
    const numeric = Number(raw.replace(/[,\s]/g, ""));
    if (Number.isFinite(numeric) && numeric > 0) {
      return `${numeric.toLocaleString()} ብር`;
    }
  }
  return raw;
}
