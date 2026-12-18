export function formatDrawDate(drawDate: string) {
  const date = new Date(drawDate);
  return Number.isNaN(date.getTime())
    ? drawDate
    : date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

export function daysUntilDrawAmharic(drawDate: string) {
  const time = new Date(drawDate).getTime();
  if (Number.isNaN(time)) return "በቅርቡ";
  const days = Math.ceil((time - Date.now()) / 86_400_000);
  if (days > 0) return `${days} ቀን ቀረው`;
  if (days === 0) return "ዛሬ ይወጣል";
  return "ዕጣው ተዘግቷል";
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
