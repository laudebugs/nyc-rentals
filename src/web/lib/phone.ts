/** The link that calls a number, such as `tel:+12122106666` for "(212) 210-6666". */
export function phoneHref(phone: string): string {
  const [number = phone, extension] = phone.split(/\s*(?:ext\.?|x)\s*/i);
  const digits = number.replace(/\D/g, "");
  const international = digits.length === 10 ? `+1${digits}` : `+${digits}`;
  return extension ? `tel:${international},${extension.replace(/\D/g, "")}` : `tel:${international}`;
}

/** One way of writing American numbers, which companies write in many. A number with letters stays as it is. */
export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (digits.length !== 10 || /[a-z]/i.test(phone)) return phone;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}
