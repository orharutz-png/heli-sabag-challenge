import { cookies } from "next/headers";
import { getConfig } from "@/server/config";
import { serverNow } from "@/server/clock";
import { portalAccess } from "@/server/portal";
import { PORTAL_COOKIE } from "@/server/session";
import { nextUnlockAt, portalDays, type PortalDay } from "@/lib/schedule";
import { formatHebrewDateTime } from "@/lib/time";
import { LoginForm, LogoutButton } from "@/components/LoginForm";
import { RefreshAt } from "@/components/Refreshers";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

function DayCard({ day }: { day: PortalDay }) {
  const open = day.status === "open";
  return (
    <article className={`day ${open ? "open" : "locked"}`} data-testid={`day-${day.id}`} data-status={day.status}>
      <div className="day-head">
        <div className="day-badge" aria-hidden="true">{open ? day.index + 1 : "🔒"}</div>
        <div>
          <h2>{day.title}</h2>
          <p>{day.shortDescription}</p>
          <span className={`pill ${day.status}`}>
            {open ? "פתוח" : `ייפתח ${formatHebrewDateTime(new Date(day.opensAt))}`}
          </span>
        </div>
      </div>
      {day.status === "open" && (
        <div className="day-body">
          {day.content.intro.map((p, i) => <p key={i} style={{ margin: 0 }}>{p}</p>)}
          {day.content.videos.map((v, i) => (
            <div key={i}>
              {v.title && <h3>{v.title}</h3>}
              <div className="video">
                <iframe
                  src={v.embedUrl}
                  title={v.title ?? `${day.title} – סרטון ${i + 1}`}
                  loading="lazy"
                  allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                />
              </div>
            </div>
          ))}
          {day.content.tasks.length > 0 && (
            <div>
              <h3>משימה</h3>
              <ol className="tasks">{day.content.tasks.map((t, i) => <li key={i}>{t}</li>)}</ol>
            </div>
          )}
          {day.content.files.length > 0 && (
            <div>
              <h3>קבצים</h3>
              <ul className="files">
                {day.content.files.map((f) => (
                  <li key={f.id}>
                    <a href={f.href} {...(f.external ? { target: "_blank", rel: "noopener noreferrer" } : { download: true })}>⬇ {f.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {day.content.buttons.length > 0 && (
            <div className="btn-row">
              {day.content.buttons.map((b, i) => (
                <a key={i} className="btn btn-secondary" href={b.href} {...(b.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{b.label}</a>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default async function PortalPage() {
  const cfg = getConfig();
  const now = await serverNow();
  const access = portalAccess(cfg, (await cookies()).get(PORTAL_COOKIE)?.value, now);

  if (access === "closed") {
    return (
      <section className="wrap narrow status-page" data-testid="portal-closed">
        <h1 style={{ fontSize: "clamp(1.8rem,5vw,2.6rem)" }}>{cfg.portal.closed.title}</h1>
        <p className="lead">{cfg.portal.closed.text}</p>
      </section>
    );
  }

  if (access === "login") {
    return (
      <section className="wrap narrow login">
        <div className="form-card" style={{ maxWidth: 440, marginInline: "auto" }}>
          <h1 style={{ fontSize: "1.8rem" }}>{cfg.portal.loginTitle}</h1>
          {cfg.portal.loginText && <p className="form-note">{cfg.portal.loginText}</p>}
          <LoginForm />
        </div>
      </section>
    );
  }

  const days = portalDays(cfg, now);
  const nextUnlock = nextUnlockAt(cfg, now);
  const closesAt = cfg.resolvedSchedule.portalClosesAt;
  const refreshAt = [nextUnlock, closesAt].filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

  return (
    <div className="wrap narrow">
      <div className="portal-head">
        <div>
          <h1 style={{ fontSize: "clamp(1.7rem,5vw,2.4rem)", marginBottom: 4 }}>{cfg.portal.title}</h1>
          {cfg.portal.intro && <p className="form-note" style={{ margin: 0 }}>{cfg.portal.intro}</p>}
        </div>
        <LogoutButton />
      </div>
      <div className="days">
        {days.map((d) => <DayCard key={d.id} day={d} />)}
      </div>
      {closesAt && <p className="form-note" style={{ textAlign: "center" }}>הגישה לפורטל פתוחה עד {formatHebrewDateTime(closesAt)}</p>}
      <RefreshAt at={refreshAt ? refreshAt.toISOString() : null} />
    </div>
  );
}
