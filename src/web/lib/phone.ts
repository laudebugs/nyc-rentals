/** The link that calls a number, such as `tel:+12122106666` for "(212) 210-6666". */
export function phoneHref(phone: string): string {
  const [number = phone, extension] = phone.split(/\s*(?:ext\.?|x)\s*/i);
  const digits = number.replace(/\D/g, "");
  const international = digits.length === 10 ? `+1${digits}` : `+${digits}`;
  return extension ? `tel:${international},${extension.replace(/\D/g, "")}` : `tel:${international}`;
}
