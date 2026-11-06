import { getConfig } from "@/server/config";
import { LegalPage } from "@/components/LegalPage";
import { ConsentSettings } from "@/components/Analytics";

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const cfg = getConfig();
  const tags = Boolean(cfg.analytics.ga4MeasurementId || cfg.analytics.metaPixelId);
  // Sites without a measurement tag render exactly as in v1.5.0.
  if (!tags || !cfg.analytics.consentRequired) return <LegalPage title="מדיניות פרטיות" doc={cfg.legal.privacy} />;
  return (
    <>
      <LegalPage title="מדיניות פרטיות" doc={cfg.legal.privacy} />
      {/* v1.5.1: consent can be withdrawn here at any time (only on sites with a measurement tag). */}
      <section className="wrap narrow legal-consent" aria-label="הגדרות כלי מדידה">
        <ConsentSettings />
      </section>
    </>
  );
}
