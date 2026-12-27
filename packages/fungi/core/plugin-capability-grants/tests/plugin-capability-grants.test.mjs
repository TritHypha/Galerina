import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  PLUGIN_CAPABILITY_GRANTS_WASM_PIN,
  loadPluginCapabilityGrantsPolicy,
  resolvePluginCapabilityGraph,
  checkPluginCapabilityGrants,
  verifyPluginCapabilityUseK3,
} from "../host/index.mjs";
import { buildPluginCapabilityGrants } from "../wasm/build-wasm.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { runCompilerPipeline } from "../../core-compiler/host/pipeline.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { girStructureDiagnostic } from "../../direct-gir-provenance/host/index.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";

function sha256(text) {
  return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

function makeTempProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-pcg-"));
  fs.mkdirSync(path.join(dir, ".git"));
  return dir;
}

function writeFiles(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
}

test("deterministic zero-import WASM build matches pinned artifacts", async () => {
  const manifest = await buildPluginCapabilityGrants({ write: false });
  assert.equal(manifest.imports, 0);
  assert.equal(manifest.artifacts["wasm/plugin_capability_grants.wasm"].sha256, PLUGIN_CAPABILITY_GRANTS_WASM_PIN.sha256);
  assert.equal(manifest.artifacts["wasm/plugin_capability_grants.wasm"].bytes, PLUGIN_CAPABILITY_GRANTS_WASM_PIN.bytes);
  const policy = loadPluginCapabilityGrantsPolicy();
  assert.equal(typeof policy.pcgChainGrantK3, "function");
});

test("adversarial K3 boundary grid: closed set {-1,0,+1} and exact allow cells only", () => {
  const p = loadPluginCapabilityGrantsPolicy();
  const probes = [-2147483648, -2, -1, 0, 1, 2, 7, 16, 17, 2147483647];
  const closed = new Set([-1, 0, 1]);

  // pcgExitK3
  for (const v of probes) {
    const out = p.pcgExitK3(v);
    assert.equal(closed.has(out), true);
    assert.equal(out, v === 1 ? 1 : -1);
  }

  // pcgDefaultDenyK3: only (1, 1, 0|1) => +1 (local packages never bypass default-deny)
  for (const g of [-1, 0, 1, 2]) {
    for (const r of [-1, 0, 1, 2]) {
      for (const l of [-1, 0, 1, 2]) {
        const out = p.pcgDefaultDenyK3(g, r, l);
        assert.equal(closed.has(out), true);
        const expected = (g === 1 && r === 1 && (l === 0 || l === 1)) ? 1 : -1;
        assert.equal(out, expected, "pcgDefaultDenyK3(" + [g, r, l].join(",") + ")");
      }
    }
  }

  // pcgChainGrantK3 cartesian grid
  for (const d of [-1, 0, 1, 2, 16, 17]) {
    for (const rg of [-2, -1, 0, 1, 2]) {
      for (const pe of [-2, -1, 0, 1, 2]) {
        for (const req of [-1, 0, 1, 2]) {
          for (const den of [-1, 0, 1, 2]) {
            const out = p.pcgChainGrantK3(d, rg, pe, req, den);
            assert.equal(closed.has(out), true);
            const shouldAllow = d >= 1 && d <= 16 && den === 0 && req === 1 && rg === 1 && (d === 1 || pe === 1);
            assert.equal(out === 1, shouldAllow, "pcgChainGrantK3(" + [d, rg, pe, req, den].join(",") + ")");
          }
        }
      }
    }
  }

  // pcgDigestPinK3
  for (const req of [-1, 0, 1, 2]) {
    for (const pres of [-1, 0, 1, 2]) {
      for (const mat of [-1, 0, 1, 2]) {
        for (const fresh of [-1, 0, 1, 2]) {
          const out = p.pcgDigestPinK3(req, pres, mat, fresh);
          assert.equal(closed.has(out), true);
          const shouldAllow = fresh === 1 && (req === 0 || req === 1) && ((pres === 1 && mat === 1) || (pres === 0 && req === 0));
          assert.equal(out === 1, shouldAllow, "pcgDigestPinK3(" + [req, pres, mat, fresh].join(",") + ")");
        }
      }
    }
  }

  // pcgCallbackAllowlistK3: wildcard is ALWAYS denied
  for (const dec of [-1, 0, 1, 2]) {
    for (const ex of [-1, 0, 1, 2]) {
      for (const wc of [-1, 0, 1, 2]) {
        for (const ra of [-1, 0, 1, 2]) {
          const out = p.pcgCallbackAllowlistK3(dec, ex, wc, ra);
          assert.equal(closed.has(out), true);
          const shouldAllow = wc === 0 && (dec === 0 || (dec === 1 && ra === 1 && ex === 1));
          assert.equal(out === 1, shouldAllow, "pcgCallbackAllowlistK3(" + [dec, ex, wc, ra].join(",") + ")");
        }
      }
    }
  }

  // pcgUseCheckK3
  for (const inSet of [-1, 0, 1, 2]) {
    for (const rev of [-1, 0, 1, 2]) {
      for (const fresh of [-1, 0, 1, 2]) {
        const out = p.pcgUseCheckK3(inSet, rev, fresh);
        assert.equal(closed.has(out), true);
        assert.equal(out === 1, rev === 0 && fresh === 1 && inSet === 1);
      }
    }
  }
});

test("default-deny refuses ungranted capability even for local plugin in pipeline and direct emitGIR", async () => {
  const dir = makeTempProject();
  try {
    const httpSrc = [
      "@version 1",
      "flow fetch(x: Int) -> Int",
      "contract {",
      '  intent { "Perform an HTTP request." }',
      "  effects { net.http }",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const rootSrc = [
      "@version 1",
      'import plugin safe "./plugins/http.fungi" as Http',
      "pure flow main(x: Int) -> Int",
      "contract {",
      '  intent { "Entry flow." }',
      "  effects {}",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    writeFiles(dir, { "plugins/http.fungi": httpSrc, "app.fungi": rootSrc });
    const entryFile = path.join(dir, "app.fungi");

    // 1. Compiler pipeline refuses and withholds GIR
    const piped = await runCompilerPipeline(rootSrc, { file: entryFile, requireVersionHeader: true });
    assert.equal(piped.ok, false);
    assert.equal(piped.gir, null);
    assert.equal(piped.diagnostics.some(d => d.code === "FUNGI-PLUGIN-005"), true);

    // 2. Direct emitGIR also refuses
    const parsed = parseProgram(rootSrc, entryFile, { requireVersionHeader: true });
    assert.throws(() => emitGIR(parsed.ast, parsed.flows, [], { file: entryFile }), /GIR withheld/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("direct root grant succeeds and per-use K3 check enforces least privilege & revocation", async () => {
  const dir = makeTempProject();
  try {
    const httpSrc = [
      "@version 1",
      "flow fetch(x: Int) -> Int",
      "contract {",
      '  intent { "Perform an HTTP request." }',
      "  effects { net.http }",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const rootSrc = [
      "@version 1",
      'import plugin safe "./plugins/http.fungi" as Http { contract { access { grant net.http } } }',
      "pure flow main(x: Int) -> Int",
      "contract {",
      '  intent { "Entry flow." }',
      "  effects {}",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    writeFiles(dir, { "plugins/http.fungi": httpSrc, "app.fungi": rootSrc });
    const entryFile = path.join(dir, "app.fungi");

    const parsed = parseProgram(rootSrc, entryFile, { requireVersionHeader: true });
    const graph = resolvePluginCapabilityGraph(parsed.ast, entryFile, {
      parse: parseProgram,
      structure: girStructureDiagnostic,
      requirePins: true,
      lockPins: { "plugins/http.fungi": sha256(httpSrc) },
    });
    assert.equal(graph.verdict, 1);
    assert.deepEqual(graph.diagnostics, []);
    assert.deepEqual(graph.chains["Http"].effective, ["net.http"]);

    // Per-use K3 checks
    assert.equal(verifyPluginCapabilityUseK3(graph, "Http", "net.http"), 1);
    assert.equal(verifyPluginCapabilityUseK3(graph, "Http", "fs.read"), -1);
    assert.equal(verifyPluginCapabilityUseK3(graph, "Http", "net.http", { revoked: true }), -1);
    assert.equal(verifyPluginCapabilityUseK3(graph, "Http", "net.http", { freshCheck: false }), 0);

    // Full compiler pipeline succeeds and emits GIR
    const piped = await runCompilerPipeline(rootSrc, {
      file: entryFile,
      requireVersionHeader: true,
      pluginPolicy: { requirePins: true, lockPins: { "plugins/http.fungi": sha256(httpSrc) } },
    });
    assert.equal(piped.ok, true, JSON.stringify(piped.diagnostics));
    assert.notEqual(piped.gir, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("exact dependency-chain transitive grants (Http->Tls) enforce root control and monotonic attenuation", async () => {
  const dir = makeTempProject();
  try {
    const tlsSrc = [
      "@version 1",
      "flow handshake(x: Int) -> Int",
      "contract {",
      '  intent { "TLS handshake." }',
      "  effects { net.tls }",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const httpSrc = [
      "@version 1",
      'import plugin safe "./tls.fungi" as Tls { contract { access { grant net.tls } } }',
      "flow fetch(x: Int) -> Int",
      "contract {",
      '  intent { "HTTP client." }',
      "  effects { net.http }",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const rootWithoutChainGrant = [
      "@version 1",
      'import plugin safe "./plugins/http.fungi" as Http { contract { access { grant net.http; grant net.tls } } }',
      "pure flow main(x: Int) -> Int",
      "contract {",
      '  intent { "Entry." }',
      "  effects {}",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const rootWithChainGrant = [
      "@version 1",
      'import plugin safe "./plugins/http.fungi" as Http { contract { access { grant net.http; grant net.tls; purpose "chain:Http->Tls:grant:net.tls" } } }',
      "pure flow main(x: Int) -> Int",
      "contract {",
      '  intent { "Entry." }',
      "  effects {}",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const rootWithoutParentCap = [
      "@version 1",
      'import plugin safe "./plugins/http.fungi" as Http { contract { access { grant net.http; purpose "chain:Http->Tls:grant:net.tls" } } }',
      "pure flow main(x: Int) -> Int",
      "contract {",
      '  intent { "Entry." }',
      "  effects {}",
      "}",
      "{ return x }",
      "",
    ].join("\n");

    writeFiles(dir, {
      "plugins/tls.fungi": tlsSrc,
      "plugins/http.fungi": httpSrc,
      "app.fungi": rootWithoutChainGrant,
    });
    const entryFile = path.join(dir, "app.fungi");

    // Case A: Http tries to delegate net.tls to Tls without root granting exact chain Http->Tls => REFUSED
    const resA = await runCompilerPipeline(rootWithoutChainGrant, { file: entryFile, requireVersionHeader: true });
    assert.equal(resA.ok, false);
    assert.equal(resA.diagnostics.some(d => d.code === "FUNGI-PLUGIN-005"), true);

    // Case B: Root grants Http->Tls net.tls, but parent Http does NOT hold net.tls => REFUSED (monotonic attenuation)
    const resB = await runCompilerPipeline(rootWithoutParentCap, { file: entryFile, requireVersionHeader: true });
    assert.equal(resB.ok, false);
    assert.equal(resB.diagnostics.some(d => d.code === "FUNGI-PLUGIN-005"), true);

    // Case C: Root grants Http (net.http, net.tls) AND exact chain Http->Tls (net.tls) => ALLOW
    const resC = await runCompilerPipeline(rootWithChainGrant, { file: entryFile, requireVersionHeader: true });
    assert.equal(resC.ok, true, JSON.stringify(resC.diagnostics));
    assert.notEqual(resC.gir, null);

    // Verify exact effective sets via resolvePluginCapabilityGraph
    const parsedC = parseProgram(rootWithChainGrant, entryFile, { requireVersionHeader: true });
    const graphC = resolvePluginCapabilityGraph(parsedC.ast, entryFile, { parse: parseProgram, structure: girStructureDiagnostic });
    assert.equal(graphC.verdict, 1);
    assert.deepEqual(graphC.chains["Http"].effective, ["net.http"]);
    assert.deepEqual(graphC.chains["Http->Tls"].effective, ["net.tls"]);
    assert.equal(verifyPluginCapabilityUseK3(graphC, "Http->Tls", "net.tls"), 1);
    assert.equal(verifyPluginCapabilityUseK3(graphC, "Http->Tls", "net.http"), -1);

    // Case D: Explicit deny on Http->Tls overrides grant => REFUSED
    const resD = await runCompilerPipeline(rootWithChainGrant, {
      file: entryFile,
      requireVersionHeader: true,
      pluginPolicy: { rootChainGrants: { "Http->Tls": { denies: ["net.tls"] } } },
    });
    assert.equal(resD.ok, false);
    assert.equal(resD.diagnostics.some(d => d.code === "FUNGI-PLUGIN-005"), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("content-digest pinning rejects altered plugin files and missing required pins", async () => {
  const dir = makeTempProject();
  try {
    const pluginSrc = [
      "@version 1",
      "pure flow helper(x: Int) -> Int",
      "contract {",
      '  intent { "Pure helper." }',
      "  effects {}",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const rootSrc = [
      "@version 1",
      'import plugin assimilate "./plugins/helper.fungi" as Helper',
      "pure flow main(x: Int) -> Int",
      "contract {",
      '  intent { "Entry." }',
      "  effects {}",
      "}",
      "{ return x }",
      "",
    ].join("\n");
    writeFiles(dir, { "plugins/helper.fungi": pluginSrc, "app.fungi": rootSrc });
    const entryFile = path.join(dir, "app.fungi");
    const goodPin = sha256(pluginSrc);

    // Missing required pin => FUNGI-PLUGIN-006
    const missingPin = await runCompilerPipeline(rootSrc, {
      file: entryFile,
      requireVersionHeader: true,
      pluginPolicy: { requirePins: true, lockPins: {} },
    });
    assert.equal(missingPin.ok, false);
    assert.equal(missingPin.diagnostics.some(d => d.code === "FUNGI-PLUGIN-006"), true);

    // Matching pin => PASS
    const matched = await runCompilerPipeline(rootSrc, {
      file: entryFile,
      requireVersionHeader: true,
      pluginPolicy: { requirePins: true, lockPins: { "plugins/helper.fungi": goodPin } },
    });
    assert.equal(matched.ok, true);

    // Alter 1 byte on disk and re-compile => fresh read detects mismatch => FUNGI-PLUGIN-006
    fs.writeFileSync(path.join(dir, "plugins/helper.fungi"), pluginSrc + " ", "utf8");
    const altered = await runCompilerPipeline(rootSrc, {
      file: entryFile,
      requireVersionHeader: true,
      pluginPolicy: { requirePins: true, lockPins: { "plugins/helper.fungi": goodPin } },
    });
    assert.equal(altered.ok, false);
    assert.equal(altered.diagnostics.some(d => d.code === "FUNGI-PLUGIN-006"), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("exact-name callback allowlist refuses unlisted callbacks and wildcards", async () => {
  const dir = makeTempProject();
  try {
    const pluginSrc = [
      "@version 1",
      "pure flow hook(x: Int) -> Int",
      "contract {",
      '  intent { "Callback hook." }',
      "  effects {}",
      '  access { allow OnEvent to "callback" }',
      "}",
      "{ return x }",
      "",
    ].join("\n");
    const rootNoAllow = [
      "@version 1",
      'import plugin safe "./plugins/hook.fungi" as Hook',
      "pure flow main(x: Int) -> Int",
      "contract { intent { \"Entry.\" } effects {} }",
      "{ return x }",
      "",
    ].join("\n");
    const rootExactAllow = [
      "@version 1",
      'import plugin safe "./plugins/hook.fungi" as Hook { contract { access { allow OnEvent to "callback" } } }',
      "pure flow main(x: Int) -> Int",
      "contract { intent { \"Entry.\" } effects {} }",
      "{ return x }",
      "",
    ].join("\n");
    writeFiles(dir, { "plugins/hook.fungi": pluginSrc, "app.fungi": rootNoAllow });
    const entryFile = path.join(dir, "app.fungi");

    // Unlisted callback => FUNGI-PLUGIN-007
    const r1 = await runCompilerPipeline(rootNoAllow, { file: entryFile, requireVersionHeader: true });
    assert.equal(r1.ok, false);
    assert.equal(r1.diagnostics.some(d => d.code === "FUNGI-PLUGIN-007"), true);

    // Exact-name allowlist => PASS
    const r2 = await runCompilerPipeline(rootExactAllow, { file: entryFile, requireVersionHeader: true });
    assert.equal(r2.ok, true, JSON.stringify(r2.diagnostics));

    // Wildcard in root allowlist => FUNGI-PLUGIN-007
    const r3 = await runCompilerPipeline(rootNoAllow, {
      file: entryFile,
      requireVersionHeader: true,
      pluginPolicy: { rootChainGrants: { Hook: { callbacks: ["On*"] } } },
    });
    assert.equal(r3.ok, false);
    assert.equal(r3.diagnostics.some(d => d.code === "FUNGI-PLUGIN-007"), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("refuses plugin import cycles, duplicate aliases, and unsafe paths", async () => {
  const dir = makeTempProject();
  try {
    const aSrc = '@version 1\nimport plugin safe "./b.fungi" as B\npure flow a(x: Int) -> Int contract { intent { "a" } effects {} } { return x }\n';
    const bSrc = '@version 1\nimport plugin safe "./a.fungi" as A\npure flow b(x: Int) -> Int contract { intent { "b" } effects {} } { return x }\n';
    const rootCycle = '@version 1\nimport plugin safe "./a.fungi" as A\npure flow main(x: Int) -> Int contract { intent { "m" } effects {} } { return x }\n';
    const rootDup = '@version 1\nimport plugin safe "./a.fungi" as Dup\nimport plugin safe "./b.fungi" as Dup\npure flow main(x: Int) -> Int contract { intent { "m" } effects {} } { return x }\n';
    const rootEscape = '@version 1\nimport plugin safe "../../outside.fungi" as Out\npure flow main(x: Int) -> Int contract { intent { "m" } effects {} } { return x }\n';
    writeFiles(dir, { "a.fungi": aSrc, "b.fungi": bSrc, "app.fungi": rootCycle });
    const entryFile = path.join(dir, "app.fungi");

    const cyc = await runCompilerPipeline(rootCycle, { file: entryFile, requireVersionHeader: true });
    assert.equal(cyc.ok, false);
    assert.equal(cyc.diagnostics.some(d => d.code === "FUNGI-PLUGIN-003"), true);

    const dup = await runCompilerPipeline(rootDup, { file: entryFile, requireVersionHeader: true });
    assert.equal(dup.ok, false);
    assert.equal(dup.diagnostics.some(d => d.code === "FUNGI-PLUGIN-001"), true);

    const esc = await runCompilerPipeline(rootEscape, { file: entryFile, requireVersionHeader: true });
    assert.equal(esc.ok, false);
    assert.equal(esc.diagnostics.some(d => d.code === "FUNGI-PLUGIN-002"), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("in-memory security mutants are all killed (0 survivors)", async () => {
  const baseSrc = fs.readFileSync(new URL("../src/plugin_capability_grants.fungi", import.meta.url), "utf8");
  const mutants = [
    {
      name: "M1: bypass default-deny for localPkg == 1",
      needle: "if explicitGrant == 1 { return 1 }",
      replace: "if localPkg == 1 { return 1 }",
      check: (e) => e.pcgDefaultDenyK3(0, 1, 1) === -1,
    },
    {
      name: "M2: allow non-root authority to mint grants",
      needle: "if rootAuthority != 1 { return -1 }",
      replace: "if rootAuthority == -99 { return -1 }",
      check: (e) => e.pcgDefaultDenyK3(1, 0, 1) === -1,
    },
    {
      name: "M3: drop explicit deny precedence in pcgChainGrantK3",
      needle: "if explicitlyDenied == 1 { return -1 }\n  if explicitlyDenied != 0 { return -1 }",
      replace: "if explicitlyDenied == 99 { return -1 }",
      check: (e) => e.pcgChainGrantK3(1, 1, 1, 1, 1) === -1,
    },
    {
      name: "M4: drop monotonic attenuation (parentEffectiveGrant) on depth >= 2",
      needle: "if parentEffectiveGrant == 1 { return 1 }",
      replace: "if parentEffectiveGrant >= -1 { return 1 }",
      check: (e) => e.pcgChainGrantK3(2, 1, -1, 1, 0) === -1,
    },
    {
      name: "M5: allow unrequested capability in pcgChainGrantK3",
      needle: "if pluginRequested != 1 { return -1 }",
      replace: "if pluginRequested == -99 { return -1 }",
      check: (e) => e.pcgChainGrantK3(1, 1, 1, 0, 0) === -1,
    },
    {
      name: "M6: allow stale/cached read in pcgDigestPinK3",
      needle: "if freshRead != 1 { return -1 }",
      replace: "if freshRead == -99 { return -1 }",
      check: (e) => e.pcgDigestPinK3(1, 1, 1, 0) === -1,
    },
    {
      name: "M7: allow missing required pin in pcgDigestPinK3",
      needle: "if pinRequired == 1 { return -1 }",
      replace: "if pinRequired == 1 { return 1 }",
      check: (e) => e.pcgDigestPinK3(1, 0, 0, 1) === -1,
    },
    {
      name: "M8: allow wildcard callbacks in pcgCallbackAllowlistK3",
      needle: "if wildcardUsed != 0 { return -1 }",
      replace: "if wildcardUsed == 99 { return -1 }",
      check: (e) => e.pcgCallbackAllowlistK3(1, 1, 1, 1) === -1,
    },
    {
      name: "M9: admit cycle state 3 in pcgGraphBoundsK3",
      needle: "      2 => return 1\n      _ => return -1",
      replace: "      2 => return 1\n      _ => return 1",
      check: (e) => e.pcgGraphBoundsK3(3, 2, 2, 100) === -1,
    },
    {
      name: "M10: allow revoked capability in pcgUseCheckK3",
      needle: "if revoked != 0 { return -1 }",
      replace: "if revoked == 99 { return -1 }",
      check: (e) => e.pcgUseCheckK3(1, 1, 1) === -1,
    },
  ];

  for (const m of mutants) {
    assert.equal(baseSrc.includes(m.needle), true, "needle missing for " + m.name);
    const mutated = baseSrc.replace(m.needle, m.replace);
    const built = await compilePure(mutated, "mutant.fungi");
    const exports = new WebAssembly.Instance(built.module, {}).exports;
    assert.equal(m.check(exports), false, "MUTANT SURVIVED: " + m.name);
  }
});
