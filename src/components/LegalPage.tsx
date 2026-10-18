import type { ResolvedConfig } from "@/config/resolve";

export function LegalPage({ title, doc }: { title: string; doc: ResolvedConfig["legal"]["privacy"] }) {
  const draft = doc.status === "draft_pending_approval";
  return (
    <section className="wrap narrow legal-body">
      <h1 style={{ fontSize: "clamp(1.8rem,5vw,2.4rem)" }}>{title}</h1>
      {draft && <div className="alert alert-error">טיוטה — טרם אושרה על ידי בעל העסק</div>}
      {doc.status === "missing" && <p>המסמך ממתין להגדרה.</p>}
      {doc.url && (
        <p>
          <a href={doc.url} target="_blank" rel="noopener noreferrer">לצפייה במסמך המלא</a>
        </p>
      )}
      {doc.body.map((p, i) => <p key={i}>{p}</p>)}
      {doc.lastUpdated && <p className="form-note">עודכן לאחרונה: {doc.lastUpdated}</p>}
    </section>
  );
}
