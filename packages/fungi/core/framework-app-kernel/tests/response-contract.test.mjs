import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAppKernel } from "../host/index.mjs";
import { policy as wasmPolicy } from "../host/_k3.mjs";

function makeKernel(handler) {
  return createAppKernel({
    routes: [
      {
        method: "GET",
        path: "/test",
        handler: "h",
        auth: { mode: "public" },
      },
    ],
    dispatch: { h: handler },
  });
}

function makeReq() {
  return {
    method: "GET",
    path: "/test",
    headers: {},
    body: new Uint8Array(),
    query: {},
    requestId: "req-1",
    receivedAt: Date.now(),
  };
}

describe("framework-app-kernel WASM K3 typed response contract gates", () => {
  it("handlerResponseStatusVerdictK3 boundary & out-of-domain tokens", () => {
    assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(0, 0, 0), 1);
    assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(1, 1, 200), 1);
    assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(1, 1, 599), 1);
    assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(1, 1, 199), -1);
    assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(1, 1, 600), -1);
    assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(1, 0, 200), -1);
    for (const tok of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(tok, 1, 200), 0);
      assert.equal(wasmPolicy.handlerResponseStatusVerdictK3(1, tok, 200), 0);
    }
  });

  it("handlerResponseHeaderVerdictK3 cartesian grid", () => {
    for (let nameOk = 0; nameOk <= 1; nameOk++)
      for (let dup = 0; dup <= 1; dup++)
        for (let valOk = 0; valOk <= 1; valOk++)
          for (let owned = 0; owned <= 1; owned++)
            for (let isCt = 0; isCt <= 1; isCt++)
              for (let raw = 0; raw <= 1; raw++)
                for (let passive = 0; passive <= 1; passive++) {
                  const v = wasmPolicy.handlerResponseHeaderVerdictK3(nameOk, dup, valOk, owned, isCt, raw, passive);
                  const expected = (nameOk === 1 && dup === 0 && valOk === 1 && owned === 0 &&
                    !(isCt === 1 && raw === 0) && !(isCt === 1 && passive === 0)) ? 1 : -1;
                  assert.equal(v, expected);
                }
    for (const tok of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(wasmPolicy.handlerResponseHeaderVerdictK3(tok, 0, 1, 0, 0, 0, 0), 0);
      assert.equal(wasmPolicy.handlerResponseHeaderVerdictK3(1, 0, 1, tok, 0, 0, 0), 0);
    }
  });
});

describe("framework-app-kernel typed response contract (S6)", () => {
  it("adds nosniff + no-store defaults and freezes headers on ok and error responses", async () => {
    const k = makeKernel(async () => ({ body: { ok: true } }));
    const ok = await k.handle(makeReq());
    assert.equal(ok.status, 200);
    assert.equal(ok.headers["content-type"], "application/json");
    assert.equal(ok.headers["x-content-type-options"], "nosniff");
    assert.equal(ok.headers["cache-control"], "no-store");
    assert.ok(Object.isFrozen(ok.headers));

    const miss = await k.handle({ ...makeReq(), path: "/nope" });
    assert.equal(miss.status, 404);
    assert.equal(miss.headers["x-content-type-options"], "nosniff");
    assert.equal(miss.headers["cache-control"], "no-store");
  });

  it("allows overriding cache-control and lowercases custom headers", async () => {
    const k = makeKernel(async () => ({
      status: 201,
      headers: { "Cache-Control": "public, max-age=60", "X-Custom": "ok" },
      body: { created: true },
    }));
    const res = await k.handle(makeReq());
    assert.equal(res.status, 201);
    assert.equal(res.headers["cache-control"], "public, max-age=60");
    assert.equal(res.headers["x-custom"], "ok");
    assert.equal(res.headers["x-content-type-options"], "nosniff");
  });

  it("refuses invalid statuses with kernel 500 + nosniff/no-store", async () => {
    for (const status of [100, 199, 600, 200.5, Number.NaN, "200", null]) {
      const k = makeKernel(async () => ({ status, body: { ok: true } }));
      const res = await k.handle(makeReq());
      assert.equal(res.status, 500, String(status));
      assert.equal(res.headers["x-content-type-options"], "nosniff");
      assert.equal(res.headers["cache-control"], "no-store");
    }
  });

  it("refuses non-object result, non-object headers, bad names, duplicates, and CR/LF/NUL values", async () => {
    const badResults = [
      null,
      [],
      "ok",
      { headers: [] },
      { headers: "bad" },
      { headers: { "Bad Name": "v" } },
      { headers: { "X-Dup": "1", "x-dup": "2" } },
      { headers: { "x-inj": "a\r\nb: c" } },
      { headers: { "x-inj": "a\nb" } },
      { headers: { "x-inj": "a\u0000b" } },
      { headers: { "x-num": 123 } },
    ];
    for (const r of badResults) {
      const k = makeKernel(async () => r);
      const res = await k.handle(makeReq());
      assert.equal(res.status, 500, JSON.stringify(r));
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
  });

  it("refuses kernel-owned headers and content-type on JSON bodies", async () => {
    for (const h of [
      { "X-Content-Type-Options": "nosniff" },
      { "Content-Length": "5" },
      { "Transfer-Encoding": "chunked" },
      { Connection: "keep-alive" },
      { "Content-Type": "text/plain" },
    ]) {
      const k = makeKernel(async () => ({ headers: h, body: { ok: true } }));
      const res = await k.handle(makeReq());
      assert.equal(res.status, 500, JSON.stringify(h));
    }
  });

  it("admits passive media types on raw bytes and refuses active media types", async () => {
    for (const ct of ["text/plain; charset=utf-8", "application/json", "application/octet-stream"]) {
      const k = makeKernel(async () => ({
        headers: { "Content-Type": ct },
        body: new Uint8Array([104, 105]),
      }));
      const res = await k.handle(makeReq());
      assert.equal(res.status, 200, ct);
      assert.equal(res.headers["content-type"], ct);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
    for (const ct of ["text/html", "image/svg+xml", "application/javascript", "application/xml"]) {
      const k = makeKernel(async () => ({
        headers: { "Content-Type": ct },
        body: new Uint8Array([60, 120, 62]),
      }));
      const res = await k.handle(makeReq());
      assert.equal(res.status, 500, ct);
      assert.equal(res.headers["x-content-type-options"], "nosniff");
    }
  });
});
