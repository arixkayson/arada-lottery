export const RECENT_PHONES_STORAGE_KEY = "arada:recent-phones";
export const RECENT_PHONES_CHANGED_EVENT = "arada:recent-phones-changed";

function notifyRecentPhonesChanged() {
  window.dispatchEvent(new Event(RECENT_PHONES_CHANGED_EVENT));
}

function parseRecentPhones(value: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value) as unknown;
  } catch {
    throw new Error("Recent phone data is invalid in this browser.");
  }

  if (!Array.isArray(parsed) || !parsed.every((phone) => typeof phone === "string")) {
    throw new Error("Recent phone data is invalid in this browser.");
  }
  return parsed;
}

export function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("251") && digits.length === 12
    ? `0${digits.slice(3)}`
    : digits;
}

export function readRecentPhones(): string[] {
  const stored = window.localStorage.getItem(RECENT_PHONES_STORAGE_KEY);
  return stored === null ? [] : parseRecentPhones(stored);
}

export function saveRecentPhone(phone: string): string[] {
  const recent = readRecentPhones().filter(
    (savedPhone) => normalizePhone(savedPhone) !== normalizePhone(phone),
  );
  const updated = [phone, ...recent].slice(0, 5);
  window.localStorage.setItem(
    RECENT_PHONES_STORAGE_KEY,
    JSON.stringify(updated),
  );
  notifyRecentPhonesChanged();
  return updated;
}

export function clearRecentPhones() {
  window.localStorage.removeItem(RECENT_PHONES_STORAGE_KEY);
  notifyRecentPhonesChanged();
}

export function parseRecentPhonesSnapshot(snapshot: string): string[] {
  return parseRecentPhones(snapshot);
}
