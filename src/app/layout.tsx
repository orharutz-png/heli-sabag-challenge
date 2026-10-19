import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import "./globals.css";
import "../../client/theme.css";
import { getConfig } from "@/server/config";
import { env } from "@/server/env";
import { Analytics } from "@/components/Analytics";
import { EnvBanners, Footer, Header } from "@/components/Chrome";

export async function generateMetadata(): Promise<Metadata> {
  const cfg = getConfig();
  return {
    title: `${cfg.challenge.name} | ${cfg.business.name}`,
    description: cfg.landing.hero.subtitle ?? cfg.challenge.name,
    metadataBase: cfg.meta.siteUrl ? new URL(cfg.meta.siteUrl) : undefined,
    robots: env().APP_ENV === "production" ? undefined : { index: false, follow: false },
  };
}

export function generateViewport(): Viewport {
  return { themeColor: getConfig().branding.colors.primary, width: "device-width", initialScale: 1 };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const cfg = getConfig();
  const c = cfg.branding.colors;
  const style = {
    "--c-primary": c.primary,
    "--c-primary-text": c.primaryText,
    "--c-secondary": c.secondary,
    "--c-bg": c.background,
    "--c-surface": c.surface,
    "--c-text": c.text,
    "--c-muted": c.muted,
    "--font": `"${cfg.branding.fontFamily}"`,
  } as CSSProperties;

  return (
    <html lang="he" dir="rtl" style={style}>
      <head>
        {cfg.branding.googleFontsHref && (
          <>
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
            <link rel="stylesheet" href={cfg.branding.googleFontsHref} />
          </>
        )}
      </head>
      <body>
        <a href="#main" className="skip">דילוג לתוכן</a>
        <EnvBanners cfg={cfg} appEnv={env().APP_ENV} />
        <Header cfg={cfg} />
        <main id="main">{children}</main>
        <Footer cfg={cfg} />
        <Analytics
          ga4Id={cfg.analytics.ga4MeasurementId}
          pixelId={cfg.analytics.metaPixelId}
          consentRequired={cfg.analytics.consentRequired}
          consentText={cfg.analytics.consentText}
        />
      </body>
    </html>
  );
}
