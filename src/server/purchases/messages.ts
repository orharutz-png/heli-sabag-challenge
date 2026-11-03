import type { ResolvedConfig } from "@/config/resolve";

export const DEFAULT_WELCOME =
  "היי {name}, התשלום שלך אושר וההרשמה לאתגר הושלמה 🎉\nבקישור האישי הזה נמצאים הקישור לקבוצת ה-WhatsApp ופרטי הכניסה לפורטל:\n{link}\nהקישור אישי, אנא לא להעביר אותו הלאה.";

export function welcomeMessage(cfg: ResolvedConfig, fullName: string, link: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  const tpl = cfg.registration.paid?.purchaseDesk?.welcomeMessage ?? DEFAULT_WELCOME;
  return tpl.replaceAll("{name}", first).replaceAll("{link}", link);
}

/** "050-111-2222" / "+972501112222" → "972501112222" for wa.me; null when it is not an Israeli number. */
export function waNumber(phone: string): string | null {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("972")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return /^[2-9]\d{7,8}$/.test(d) ? `972${d}` : null;
}

/** Opens WhatsApp with the message ready. Nothing is sent until the admin presses send in WhatsApp. */
export function waLink(phone: string, text: string): string | null {
  const n = waNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}
