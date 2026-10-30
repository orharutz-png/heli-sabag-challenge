import { notFound } from "next/navigation";
import { getConfig } from "@/server/config";
import { env } from "@/server/env";
import { isPreRegistration } from "@/config/resolve";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** DEVELOPMENT/TEST ONLY — stands in for the provider's hosted checkout page. */
export default async function MockCheckout({ searchParams }: { searchParams: Promise<{ rid?: string }> }) {
  const cfg = getConfig();
  if (env().APP_ENV === "production" || cfg.registration.paid?.provider !== "mock" || isPreRegistration(cfg)) notFound();
  const { rid = "" } = await searchParams;
  const paid = cfg.registration.paid;
  return (
    <section className="wrap narrow status-page">
      <div className="form-card">
        <span className="eyebrow">ספק תשלום מדומה · ללא חיוב אמיתי</span>
        <h1 style={{ fontSize: "1.8rem" }}>קופה לדוגמה</h1>
        <p>{paid.productName}: <strong>{paid.price} {paid.currency}</strong></p>
        <p className="form-note">הכפתורים שולחים webhook חתום לשרת, בדיוק כמו ספק אמיתי.</p>
        <div className="btn-row">
          <form action="/api/payments/mock/simulate" method="post">
            <input type="hidden" name="rid" value={rid} />
            <input type="hidden" name="outcome" value="success" />
            <button className="btn btn-primary">תשלום מוצלח</button>
          </form>
          <form action="/api/payments/mock/simulate" method="post">
            <input type="hidden" name="rid" value={rid} />
            <input type="hidden" name="outcome" value="fail" />
            <button className="btn btn-secondary">תשלום נכשל</button>
          </form>
          <a className="btn btn-secondary" href="/thank-you">נטישת קופה</a>
        </div>
      </div>
    </section>
  );
}
