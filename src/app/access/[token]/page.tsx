import Link from "next/link";
import { headers } from "next/headers";
import { getConfig } from "@/server/config";
import { getSheet } from "@/server/sheets";
import { rateLimit } from "@/server/rate-limit";
import { AccessDetails } from "@/components/AccessDetails";
import { buyerForAccessToken } from "@/server/purchases/access";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "same-origin" as const };

/**
 * v1.6 personal access page. Shows the WhatsApp group and portal details ONLY when the token is genuine
 * (HMAC) AND the ledger says this registration was approved by an admin and not refunded. Every other
 * case gets the same neutral message — the page never reveals whether a token or a person exists.
 */
export default async function AccessPage({ params }: { params: Promise<{ token: string }> }) {
  const cfg = getConfig();
  const { token } = await params;
  const h = await headers();
  const ip = h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for") ?? "unknown";
  const limited = !rateLimit(`access:${ip.split(",")[0]}`, 30, 10 * 60_000).ok;
  const buyer = limited ? null : await buyerForAccessToken(cfg, getSheet(), decodeURIComponent(token).slice(0, 120)).catch(() => null);
  const T = cfg.thankYou;

  if (!buyer) {
    return (
      <section className="wrap narrow status-page">
        <div className="status-icon" aria-hidden="true">⏳</div>
        <h1 style={{ fontSize: "clamp(1.6rem,5vw,2.3rem)" }}>הקישור עדיין לא פעיל</h1>
        <p className="lead">פרטי ההצטרפות נפתחים אחרי שהתשלום מאומת. אם כבר קיבלת הודעה שהתשלום אושר ועדיין רואים את ההודעה הזאת, אפשר לפנות אלינו{cfg.legal.contactEmail ? ` בכתובת ${cfg.legal.contactEmail}` : ""}.</p>
        <Link className="btn btn-secondary" href="/">לדף הבית</Link>
      </section>
    );
  }

  const first = buyer.row.full_name.trim().split(/\s+/)[0] ?? "";
  const portalEntry = cfg.portalEnabled ? (
    <form method="post" action="/api/access/portal">
      <input type="hidden" name="token" value={decodeURIComponent(token)} />
      <button className="btn btn-primary btn-block" type="submit">{T.portalLabel!}</button>
    </form>
  ) : null;
  return (
    <section className="wrap narrow status-page">
      <div className="status-icon" aria-hidden="true">✓</div>
      <h1 style={{ fontSize: "clamp(1.8rem,5vw,2.6rem)" }}>{first ? `${first}, ` : ""}{T.title}</h1>
      {T.text && <p className="lead">{T.text}</p>}
      <AccessDetails cfg={cfg} portalEntry={portalEntry} />
      <p className="form-note">הקישור הזה אישי. אנא לא להעביר אותו הלאה.</p>
    </section>
  );
}
