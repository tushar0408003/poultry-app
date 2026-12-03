/**
 * wa.me link that opens a chat with the message typed in.
 * shortcut: a 10-digit number (or 0 + 10 digits) is taken as Indian (+91); add a country picker if customers abroad appear.
 */
export function whatsappUrl(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '').replace(/^0(?=\d{10}$)/, '');
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
