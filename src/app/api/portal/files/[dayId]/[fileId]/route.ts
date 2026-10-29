import fs from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";
import { getConfig } from "@/server/config";
import { nowFromRequest } from "@/server/clock";
import { portalAccess, portalDisabledResponse } from "@/server/portal";
import { PORTAL_COOKIE } from "@/server/session";
import { isDayOpen } from "@/lib/schedule";
import { jsonError } from "@/server/http";

export const dynamic = "force-dynamic";

const PRIVATE_ROOT = path.join(process.cwd(), "private-files");
const TYPES: Record<string, string> = { ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".png": "image/png", ".jpg": "image/jpeg", ".zip": "application/zip" };

/** Protected files: served only to a valid session, only after the day opened, only before closure. */
export async function GET(req: Request, ctx: { params: Promise<{ dayId: string; fileId: string }> }) {
  const cfg = getConfig();
  if (!cfg.portalEnabled) return portalDisabledResponse();
  const { dayId, fileId } = await ctx.params;
  const now = nowFromRequest(req);
  const access = portalAccess(cfg, (await cookies()).get(PORTAL_COOKIE)?.value, now);
  if (access !== "granted") return jsonError(access === "closed" ? 403 : 401, access, "אין גישה");

  const day = cfg.days.find((d) => d.id === dayId);
  const file = day?.content.files.find((f) => f.id === fileId);
  if (!day || !file || !isDayOpen(day, now) || file.source.type !== "private") return jsonError(404, "not_found", "לא נמצא");

  const full = path.resolve(PRIVATE_ROOT, file.source.path);
  if (!full.startsWith(PRIVATE_ROOT + path.sep)) return jsonError(404, "not_found", "לא נמצא");
  try {
    const data = await fs.readFile(full);
    const ext = path.extname(full).toLowerCase();
    return new Response(new Uint8Array(data), {
      headers: {
        "content-type": TYPES[ext] ?? "application/octet-stream",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(full))}`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return jsonError(404, "not_found", "הקובץ לא נמצא בשרת");
  }
}
