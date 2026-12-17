import { describe, it } from "node:test";
import assert from "node:assert/strict";
// Only the two pure mapping helpers are tested here. The Express wiring (createExpressApp in
// expressAdapter.ts) has NOT been executed: Express could not be installed where this was written.
import { sendApiResponse, toApiRequest } from "../src/http/adapterUtils";

describe("express adapter helpers", () => {
  it("toApiRequest lower-cases headers, flattens query values and strips the query string", () => {
    const r = toApiRequest({
      method: "GET",
      originalUrl: "/api/collaborations?role=partner&role=requester",
      headers: { Cookie: "a=b", "X-Thing": ["1", "2"] },
      body: { x: 1 },
      ip: "1.2.3.4",
      query: { role: ["partner", "requester"] },
    } as never);
    assert.equal(r.path, "/api/collaborations");
    assert.equal(r.headers["cookie"], "a=b");
    assert.equal(r.headers["x-thing"], "1, 2");
    assert.deepEqual(r.query, { role: "partner" });
    assert.equal(r.ip, "1.2.3.4");
  });
  it("sendApiResponse writes headers, status and JSON (or ends for empty bodies)", () => {
    const calls: string[] = [];
    const res = {
      setHeader: (k: string, v: unknown) => calls.push(`h:${k}=${v}`),
      status: (n: number) => (calls.push(`s:${n}`), res),
      json: (b: unknown) => calls.push(`j:${JSON.stringify(b)}`),
      end: () => calls.push("end"),
    };
    sendApiResponse(res as never, { status: 201, body: { ok: true }, headers: { "X-A": "1" } });
    sendApiResponse(res as never, { status: 204, headers: {} });
    assert.deepEqual(calls, ["h:X-A=1", "s:201", 'j:{"ok":true}', "s:204", "end"]);
  });
});
