import Landing from "@client/landing";
import { getLandingProps } from "@/platform/data";

export const dynamic = "force-dynamic";

/** The landing page is implemented in the client layer (client/landing). The platform supplies public data only. */
export default async function LandingPage() {
  return <Landing {...await getLandingProps()} />;
}
