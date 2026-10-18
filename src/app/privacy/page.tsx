import { getConfig } from "@/server/config";
import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return <LegalPage title="מדיניות פרטיות" doc={getConfig().legal.privacy} />;
}
