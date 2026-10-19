import ClientLanding from "@client/landing";
import { DefaultLanding } from "@/platform/DefaultLanding";
import { getLandingProps } from "@/platform/data";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";

/**
 * The landing page is implemented in the client layer (client/landing) for CONFIG_PROFILE=client.
 * Demo profiles always use the platform's default landing, so platform tests never depend on a client's design.
 * The platform supplies public data only.
 */
export default async function LandingPage() {
  const props = await getLandingProps();
  return env().CONFIG_PROFILE === "client" ? <ClientLanding {...props} /> : <DefaultLanding {...props} />;
}
