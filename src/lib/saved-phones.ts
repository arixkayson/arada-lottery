import {
  isValidEthiopianPhone,
  normalizeEthiopianPhone,
} from "@/lib/phone-auth";

export const SAVED_PHONES_STORAGE_KEY = "pool_platform_saved_phones";
export const SAVED_PHONES_CHANGED_EVENT = "arada:saved-phones-changed";

function notifySavedPhonesChanged() {
  window.dispatchEvent(new Event(SAVED_PHONES_CHANGED_EVENT));
}

export function normalizeAndDedupePhones(phones: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const phone of phones) {
    const normalized = normalizeEthiopianPhone(phone);
    if (!isValidEthiopianPhone(normalized) || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }

  return result;
}

export function parseSavedPhonesSnapshot(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const stringItems = parsed.filter(
      (item): item is string => typeof item === "string",
    );
    return normalizeAndDedupePhones(stringItems);
  } catch {
    return [];
  }
}

export function readSavedPhones(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PHONES_STORAGE_KEY);
    return raw ? parseSavedPhonesSnapshot(raw) : [];
  } catch {
    return [];
  }
}

export function saveDevicePhone(phone: string): string[] {
  const normalized = normalizeEthiopianPhone(phone);
  if (!isValidEthiopianPhone(normalized)) {
    return readSavedPhones();
  }

  const existing = readSavedPhones().filter((saved) => saved !== normalized);
  const updated = [normalized, ...existing];
  window.localStorage.setItem(
    SAVED_PHONES_STORAGE_KEY,
    JSON.stringify(updated),
  );
  notifySavedPhonesChanged();
  return updated;
}
