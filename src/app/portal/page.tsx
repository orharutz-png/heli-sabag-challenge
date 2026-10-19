import { cookies } from "next/headers";
import { getConfig } from "@/server/config";
import { serverNow } from "@/server/clock";
import { portalAccess } from "@/server/portal";
import { PORTAL_COOKIE } from "@/server/session";
import { nextUnlockAt, portalDays, type DayBlock, type OpenDayContent, type PortalDay } from "@/lib/schedule";
import { Exercise } from "@/components/Exercise";
import { formatHebrewDateTime } from "@/lib/time";
import { LoginForm, LogoutButton } from "@/components/LoginForm";
import { RefreshAt, RefreshEvery } from "@/components/Refreshers";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

type DayCtx = { day: PortalDay; content: OpenDayContent; scope: string; notice: string };

function Videos({ day, content, placeholder }: DayCtx & { placeholder?: { title: string; text: string } }) {
  if (content.videos.length === 0) {
    return placeholder ? (
      <div className="video-placeholder" role="note" data-testid="video-placeholder">
        <span aria-hidden="true" className="video-placeholder-icon">▶</span>
        <strong>{placeholder.title}</strong>
        <span>{placeholder.text}</span>
      </div>
    ) : null;
  }
  return (
    <>
      {content.videos.map((v, i) => (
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
    </>
  );
}

function Tasks({ content, title = "משימה" }: { content: OpenDayContent; title?: string }) {
  if (content.tasks.length === 0) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ol className="tasks">{content.tasks.map((t, i) => <li key={i}>{t}</li>)}</ol>
    </div>
  );
}

function Files({ content, title = "קבצים" }: { content: OpenDayContent; title?: string }) {
  if (content.files.length === 0) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ul className="files">
        {content.files.map((f) => (
          <li key={f.id}>
            <a href={f.href} {...(f.external ? { target: "_blank", rel: "noopener noreferrer" } : { download: true })}>⬇ {f.label}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Buttons({ content }: { content: OpenDayContent }) {
  if (content.buttons.length === 0) return null;
  return (
    <div className="btn-row">
      {content.buttons.map((b, i) => (
        <a key={i} className="btn btn-secondary" href={b.href} {...(b.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{b.label}</a>
      ))}
    </div>
  );
}

function Block({ block, ctx }: { block: DayBlock; ctx: DayCtx }) {
  switch (block.kind) {
    case "text":
      return (
        <div className={`day-text tone-${block.tone}`}>
          {block.title && <h3>{block.title}</h3>}
          {block.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        </div>
      );
    case "videos":
      return <Videos {...ctx} placeholder={block.placeholder} />;
    case "exercise":
      return <Exercise exercise={block.exercise} dayId={ctx.day.id} scope={ctx.scope} notice={ctx.notice} />;
    case "tasks":
      return <Tasks content={ctx.content} title={block.title} />;
    case "files":
      return <Files content={ctx.content} title={block.title} />;
    case "buttons":
      return <Buttons content={ctx.content} />;
  }
}

function DayCard({ day, scope, notice, datesConfirmed }: { day: PortalDay; scope: string; notice: string; datesConfirmed: boolean }) {
  const open = day.status === "open";
  return (
    <article className={`day ${open ? "open" : "locked"}`} data-testid={`day-${day.id}`} data-status={day.status}>
      <div className="day-head">
        <div className="day-badge" aria-hidden="true">{open ? day.index + 1 : "🔒"}</div>
        <div>
          <h2>{day.title}</h2>
          <p>{day.shortDescription}</p>
          <span className={`pill ${day.status}`}>
            {open ? "פתוח" : datesConfirmed && day.opensAt ? `ייפתח ${formatHebrewDateTime(new Date(day.opensAt))}` : "נעול · מועד הפתיחה יעודכן"}
          </span>
        </div>
      </div>
      {day.status === "open" && (
        <div className="day-body">
          {day.content.blocks ? (
            day.content.blocks.map((b, i) => <Block key={i} block={b} ctx={{ day, content: day.content, scope, notice }} />)
          ) : (
            <>
              {day.content.intro.map((p, i) => <p key={i} style={{ margin: 0 }}>{p}</p>)}
              <Videos day={day} content={day.content} scope={scope} notice={notice} />
              <Tasks content={day.content} />
              <Files content={day.content} />
              <Buttons content={day.content} />
            </>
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
  // Unconfirmed (placeholder) dates never reach the browser — not even as a refresh timestamp.
  // Unlocks stay server-enforced; the page simply re-asks the server periodically instead.
  const datesConfirmed = cfg.schedule.datesConfirmed;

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
        {days.map((d) => (
          <DayCard key={d.id} day={d} scope={`${cfg.meta.clientId}:${cfg.challenge.cohortId}`} notice={cfg.portal.localSaveNotice} datesConfirmed={datesConfirmed} />
        ))}
      </div>
      {closesAt && datesConfirmed && <p className="form-note" style={{ textAlign: "center" }}>הגישה לפורטל פתוחה עד {formatHebrewDateTime(closesAt)}</p>}
      {datesConfirmed ? <RefreshAt at={refreshAt ? refreshAt.toISOString() : null} /> : <RefreshEvery ms={refreshAt ? 60_000 : null} />}
    </div>
  );
}
