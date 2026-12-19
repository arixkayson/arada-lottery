export function normalizeEthiopianPhone(phone: string) {
  let digits = phone.replace(/\D/g, "");

  if (digits.startsWith("00251")) {
    digits = digits.slice(2);
  }
  if (digits.startsWith("2510") && digits.length === 13) {
    return digits.slice(3);
  }
  if (digits.startsWith("251") && digits.length === 12) {
    return `0${digits.slice(3)}`;
  }
  if (digits.length === 9 && /^[79]/.test(digits)) {
    return `0${digits}`;
  }
  return digits;
}

export function isValidEthiopianPhone(phone: string) {
  return /^0[79]\d{8}$/.test(phone);
}

// Masks a phone number for public display, e.g. 0911****44. The full number is
// never returned from this helper.
export function maskEthiopianPhone(phone: string) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 6) return "****";
  return `${digits.slice(0, 4)}****${digits.slice(-2)}`;
}

export function getEthiopianPhoneSearchValues(phone: string): string[] | null {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  const normalized = normalizeEthiopianPhone(trimmed);

  if (!isValidEthiopianPhone(normalized)) return null;

  const localWithoutLeadingZero = normalized.slice(1);
  const values = [
    normalized,
    trimmed,
    digits,
    localWithoutLeadingZero,
    `+251${localWithoutLeadingZero}`,
    `251${localWithoutLeadingZero}`,
  ];
  return Array.from(new Set(values.filter(Boolean)));
}
