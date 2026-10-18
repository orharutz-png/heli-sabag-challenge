import { getConfig } from "@/server/config";
import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-dynamic";

export default function TermsPage() {
  return <LegalPage title="תנאי שימוש" doc={getConfig().legal.terms} />;
}
