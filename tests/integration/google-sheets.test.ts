import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { GoogleSheet } from "@/server/sheets/google";
import { SHEET_COLUMNS } from "@/server/sheets/types";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

type Call = { url: string; method: string; body?: string };

/** Fake Google API: records calls; never a real network request. */
function fakeGoogle(existingTabs: Record<string, string[][]>) {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : init?.body ? String(init.body) : undefined });
    const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
    if (url.startsWith("https://oauth2.googleapis.com/token")) return ok({ access_token: "tok", expires_in: 3600 });
    if (url.includes("?fields=sheets.properties.title")) return ok({ sheets: Object.keys(existingTabs).map((title) => ({ properties: { title } })) });
    if (url.includes(":batchUpdate") || url.includes(":append") || method === "PUT") return ok({});
    const tab = Object.keys(existingTabs).find((t) => decodeURIComponent(url).includes(`'${t}'!`));
    return ok({ values: tab ? existingTabs[tab] : [] });
  }) as typeof fetch;
  return { f, calls };
}

describe("GoogleSheet (REST, mocked network)", () => {
  it("creates a missing cohort tab with headers, using RAW input", async () => {
    const { f, calls } = fakeGoogle({ "מחזור 1": [[...SHEET_COLUMNS]] });
    const s = new GoogleSheet("sheet-id", "svc@example.iam.gserviceaccount.com", privateKey, f);
    await s.ensureTab("מחזור 2");
    expect(calls.some((c) => c.url.endsWith(":batchUpdate") && c.body!.includes('"addSheet"') && c.body!.includes("מחזור 2"))).toBe(true);
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.url).toContain("valueInputOption=RAW");
    expect(JSON.parse(put.body!).values[0]).toEqual([...SHEET_COLUMNS]);
  });

  it("never deletes or clears anything", async () => {
    const { f, calls } = fakeGoogle({ T: [[...SHEET_COLUMNS]] });
    const s = new GoogleSheet("id", "svc@x", privateKey, f);
    await s.ensureTab("T");
    await s.append("T", Object.fromEntries(SHEET_COLUMNS.map((c) => [c, "=HYPERLINK(\"x\")"])) as never);
    const all = calls.map((c) => `${c.url} ${c.body ?? ""}`).join("\n");
    expect(all).not.toMatch(/deleteSheet|:clear|deleteDimension|deleteRange/);
    expect(calls.find((c) => c.url.includes(":append"))!.url).toContain("valueInputOption=RAW");
  });

  it("tolerates another instance creating the same tab at the same moment", async () => {
    let metaCalls = 0;
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
      if (url.startsWith("https://oauth2")) return ok({ access_token: "t", expires_in: 3600 });
      if (url.includes("?fields=sheets.properties.title")) return ok({ sheets: metaCalls++ === 0 ? [] : [{ properties: { title: "T" } }] });
      if (url.endsWith(":batchUpdate")) return new Response('{"error":"already exists"}', { status: 400 });
      if (init?.method === "PUT") return ok({});
      return ok({ values: [[...SHEET_COLUMNS]] });
    }) as typeof fetch;
    await expect(new GoogleSheet("id", "svc@x", privateKey, f).ensureTab("T")).resolves.toBeUndefined();
  });

  it("still fails loudly when tab creation fails for a real reason", async () => {
    const f = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
      if (url.includes("?fields=sheets.properties.title")) return new Response(JSON.stringify({ sheets: [] }));
      return new Response("{}", { status: 403 });
    }) as typeof fetch;
    await expect(new GoogleSheet("id", "svc@x", privateKey, f).ensureTab("T")).rejects.toThrow(/403/);
  });

  it("refuses to write into a tab with unexpected headers", async () => {
    const { f } = fakeGoogle({ T: [["name", "phone"]] });
    await expect(new GoogleSheet("id", "svc@x", privateKey, f).ensureTab("T")).rejects.toThrow(/unexpected headers/);
  });

  it("updates only the payment columns of the matching row", async () => {
    const { f, calls } = fakeGoogle({ T: [["registration_id"], ["r-1"], ["r-2"]] });
    await new GoogleSheet("id", "svc@x", privateKey, f).updatePayment("T", "r-2", { payment_status: "paid", transaction_id: "tx", payment_verified_at: "now" });
    const body = JSON.parse(calls.find((c) => c.url.endsWith("/values:batchUpdate"))!.body!);
    expect(body.data.map((d: { range: string }) => d.range)).toEqual(["'T'!H3", "'T'!J3:K3"]);
  });

  it("v1.5 log tab: created with its own headers, RAW appends, refuses a tab with other headers", async () => {
    const { f, calls } = fakeGoogle({});
    const s = new GoogleSheet("id", "svc@x", privateKey, f);
    await s.ensureLogTab("מחזור 1 · Grow", ["a", "b", "c"]);
    const put = calls.find((c) => c.method === "PUT")!;
    expect(decodeURIComponent(put.url)).toContain("'מחזור 1 · Grow'!A1:C1");
    expect(JSON.parse(put.body!).values[0]).toEqual(["a", "b", "c"]);
    await s.appendLog("מחזור 1 · Grow", ["=1+1", "x", "y"]);
    expect(calls.find((c) => c.url.includes(":append"))!.url).toContain("valueInputOption=RAW");
    const other = fakeGoogle({ L: [["x", "y", "z"]] });
    await expect(new GoogleSheet("id", "svc@x", privateKey, other.f).ensureLogTab("L", ["a", "b", "c"])).rejects.toThrow(/unexpected headers/);
  });

  it("v1.5 linkTransaction: re-reads the row and writes column J only; refuses a paid or already-linked row", async () => {
    const row = (status: string, tx = "") => ["rid-1", "c", "t", "n", "p", "e", "paid", status, "manual", tx, "", ""];
    const run = async (r: string[]) => {
      const { f, calls } = fakeGoogle({ T: [[...SHEET_COLUMNS], r] });
      const ok = await new GoogleSheet("id", "svc@x", privateKey, f).linkTransaction("T", "rid-1", "grow:1");
      return { ok, writes: calls.filter((c) => c.method === "PUT" || c.url.includes("batchUpdate")) };
    };
    const good = await run(row("pending_manual_verification"));
    expect(good.ok).toBe(true);
    expect(good.writes).toHaveLength(1);
    expect(decodeURIComponent(good.writes[0]!.url)).toContain("'T'!J2");
    expect(JSON.parse(good.writes[0]!.body!).values).toEqual([["grow:1"]]);
    for (const r of [row("paid", "x"), row("pending_manual_verification", "grow:9"), row("pre_registered")]) {
      const res = await run(r);
      expect(res.ok).toBe(false);
      expect(res.writes).toHaveLength(0);
    }
  });

  it("v1.6 readTabs: one batchGet for everything once warm; creates missing log tabs with headers", async () => {
    const reg = [[...SHEET_COLUMNS], Array.from({ length: 12 }, (_, i) => (i === 0 ? "rid-1" : "x"))];
    const calls: { url: string; method: string; body?: string }[] = [];
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : undefined });
      const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
      if (url.startsWith("https://oauth2")) return ok({ access_token: "t", expires_in: 3600 });
      if (url.includes("?fields=sheets.properties.title")) return ok({ sheets: [{ properties: { title: "T" } }, { properties: { title: "T · Grow" } }] });
      if (url.includes("values:batchGet")) return ok({ valueRanges: [{ values: reg }, { values: [["a", "b"], ["1", "2"]] }, {}] });
      return ok({});
    }) as typeof fetch;
    const s = new GoogleSheet("id", "svc@x", privateKey, f);
    const r = await s.readTabs("T", [{ tab: "T · Grow", headers: ["a", "b"] }, { tab: "T · ניהול", headers: ["c"] }]);
    expect(r.rows[0]!.registration_id).toBe("rid-1");
    expect(r.logs).toEqual([[["1", "2"]], []]);
    expect(calls.some((c) => c.url.endsWith(":batchUpdate") && c.body!.includes("T · ניהול") && !c.body!.includes("T · Grow"))).toBe(true);
    expect(calls.some((c) => c.url.includes("values:batchUpdate") && c.body!.includes('"values":[["c"]]'))).toBe(true);
    calls.length = 0;
    await s.readTabs("T", [{ tab: "T · Grow", headers: ["a", "b"] }, { tab: "T · ניהול", headers: ["c"] }]);
    expect(calls.filter((c) => !c.url.startsWith("https://oauth2"))).toHaveLength(2); // batchGet + header write (mock tab still empty)
  });

  it("v1.6 retries a 429 (quota) before failing", async () => {
    let n = 0;
    const f = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
      n++;
      return n < 3 ? new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 }) : new Response(JSON.stringify({ values: [] }));
    }) as typeof fetch;
    const s = new GoogleSheet("id", "svc@x", privateKey, f);
    s.retryDelaysMs = [1, 1];
    await expect(s.listAll("T")).resolves.toEqual([]);
    expect(n).toBe(3);
  });
});
