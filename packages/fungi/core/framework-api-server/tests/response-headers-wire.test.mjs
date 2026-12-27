import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createApiServer, listen } from "../host/index.mjs";
import { policy as wasmPolicy } from "../host/_k3.mjs";

describe("framework-api-server wire response contract (S6)", () => {
  it("wireResponseStatusVerdictK3 boundary & out-of-domain tokens", () => {
    assert.equal(wasmPolicy.wireResponseStatusVerdictK3(1, 100), 1);
    assert.equal(wasmPolicy.wireResponseStatusVerdictK3(1, 200), 1);
    assert.equal(wasmPolicy.wireResponseStatusVerdictK3(1, 599), 1);
    assert.equal(wasmPolicy.wireResponseStatusVerdictK3(1, 99), -1);
    assert.equal(wasmPolicy.wireResponseStatusVerdictK3(1, 600), -1);
    assert.equal(wasmPolicy.wireResponseStatusVerdictK3(0, 200), -1);
    for (const tok of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(wasmPolicy.wireResponseStatusVerdictK3(tok, 200), 0);
    }
  });

  it("forces nosniff on wire responses, rejects invalid kernel status, and puts nosniff+no-store on adapter refusals", async () => {
    const fakeKernel = {
      async handle(req) {
        if (req.path === "/bad-status") {
          return { status: 999, headers: { "content-type": "application/json" } };
        }
        return {
          status: 200,
          headers: { "content-type": "application/json", "cache-control": "no-store" },
          body: new TextEncoder().encode(JSON.stringify({ ok: true })),
        };
      },
    };
    const server = createApiServer({
      kernel: fakeKernel,
      maxBodyBytes: 16,
      allowInsecureLoopback: true,
    });
    const bound = await listen(server, 0, "127.0.0.1");
    const base = `http://127.0.0.1:${bound.port}`;
    try {
      const okRes = await fetch(`${base}/ok`, { headers: { connection: "close" } });
      assert.equal(okRes.status, 200);
      assert.equal(okRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(okRes.headers.get("cache-control"), "no-store");

      const badStatusRes = await fetch(`${base}/bad-status`, { headers: { connection: "close" } });
      assert.equal(badStatusRes.status, 500);
      assert.equal(badStatusRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(badStatusRes.headers.get("cache-control"), "no-store");

      const dupQueryRes = await fetch(`${base}/ok?a=1&a=2`, { headers: { connection: "close" } });
      assert.equal(dupQueryRes.status, 400);
      assert.equal(dupQueryRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(dupQueryRes.headers.get("cache-control"), "no-store");

      const bigRes = await fetch(`${base}/ok`, {
        method: "POST",
        headers: { "content-type": "application/json", connection: "close" },
        body: JSON.stringify({ data: "012345678901234567890123456789" }),
      });
      assert.equal(bigRes.status, 413);
      assert.equal(bigRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(bigRes.headers.get("cache-control"), "no-store");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
