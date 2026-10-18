import Link from "next/link";
import type { ResolvedConfig } from "@/config/resolve";

export function Header({ cfg }: { cfg: ResolvedConfig }) {
  const logo = cfg.branding.logo;
  return (
    <header className="wrap topbar">
      <Link href="/" className="brand-name" aria-label={cfg.business.name}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo.src} alt={logo.alt} />
        ) : (
          cfg.business.name
        )}
      </Link>
    </header>
  );
}

export function Footer({ cfg }: { cfg: ResolvedConfig }) {
  return (
    <footer className="footer">
      <div className="wrap">
        <nav aria-label="קישורים משפטיים">
          <Link href="/privacy">מדיניות פרטיות</Link>
          <Link href="/terms">תנאי שימוש</Link>
          {cfg.legal.contactEmail && <a href={`mailto:${cfg.legal.contactEmail}`}>יצירת קשר</a>}
        </nav>
        <div>© {cfg.business.name}</div>
      </div>
    </footer>
  );
}

/** Environment banners: never let a test/demo site look like a live production site. */
export function EnvBanners({ cfg, appEnv }: { cfg: ResolvedConfig; appEnv: string }) {
  return (
    <>
      {appEnv !== "production" && (
        <div className="notice dev" role="note">
          סביבת {appEnv === "preview" ? "Preview" : "בדיקה"} · לא אתר חי{cfg.meta.isDemo ? " · נתוני דמו" : ""}
        </div>
      )}
      {cfg.copyStatus === "draft_pending_approval" && (
        <div className="notice" role="note">
          טיוטת קופי — ממתינה לאישור בעל העסק
        </div>
      )}
    </>
  );
}
