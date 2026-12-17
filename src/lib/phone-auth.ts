export function normalizeEthiopianPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");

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
