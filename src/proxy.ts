import { NextResponse, type NextRequest } from "next/server";
import { getConfig } from "@/server/config";

/**
 * v1.3: when a client has no portal (`portalEnabled: false`), every portal URL answers 404 for every
 * HTTP method — including methods the routes don't define (which would otherwise answer 405 and reveal
 * that the endpoint exists). GET /portal is passed through so the page itself renders the branded 404.
 * With the portal enabled (default) this does nothing: requests continue unchanged.
 * The routes also check `portalEnabled` themselves (defence in depth).
 */
export function proxy(req: NextRequest) {
  if (getConfig().portalEnabled) return NextResponse.next();
  const { pathname } = req.nextUrl;
  const isPage = pathname === "/portal" || pathname.startsWith("/portal/");
  if (isPage && (req.method === "GET" || req.method === "HEAD")) return NextResponse.next();
  return NextResponse.json(
    { ok: false, error: "not_found", message: "לא נמצא" },
    { status: 404, headers: { "cache-control": "no-store" } },
  );
}

export const config = {
  matcher: ["/portal", "/portal/:path*", "/api/portal/:path*"],
};
