import Link from "next/link";

export default function NotFound() {
  return (
    <section className="wrap narrow status-page">
      <h1 style={{ fontSize: "2rem" }}>הדף לא נמצא</h1>
      <Link className="btn btn-primary" href="/">לדף הבית</Link>
    </section>
  );
}
