import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR, analyzeGirLowering } from "../../core-compiler/host/gir.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { girStructureDiagnostic, recordParsedProgram, GIR_STRUCTURE_LIMITS } from "../host/index.mjs";

const self = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(self), "../../../../..");
const source = (body = "return left") => [
  "@version 1",
  "pure flow kernel(left: Int) -> Int",
  "contract {",
  '  intent { "Compute a value." }',
  "  effects {}",
  "}",
  "{",
  body,
  "}",
  "",
].join("\n");
const parse = (text = source()) => parseProgram(text, "kernel.fungi", { requireVersionHeader: true });

function chain(length) {
  const first = { kind: "block", children: [] };
  let last = first;
  for (let i = 1; i < length; i++) {
    const next = { kind: "block", children: [] };
    last.children.push(next);
    last = next;
  }
  return { first, last };
}

const cases = {
  "self-referencing AST": ["FUNGI-GIR-CYCLE", p => { p.ast.children.push(p.ast); }],
  "nested AST cycle": ["FUNGI-GIR-CYCLE", p => { const f = p.ast.children[0]; f.children.push(f); }],
  "cycle through the children array": ["FUNGI-GIR-CYCLE", p => { p.ast.children.push(p.ast.children); }],
  "cycle outside children": ["FUNGI-GIR-CYCLE", p => { p.ast.location.parent = p.ast; }],
  "cycle in flows": ["FUNGI-GIR-CYCLE", p => { p.flows[0].self = p.flows; }],
  "cycle after a shared node": ["FUNGI-GIR-CYCLE", p => {
    const shared = { kind: "block", children: [] };
    p.ast.children.push(shared, shared);
    shared.children.push(shared);
  }],
  "cyclic getter": ["FUNGI-GIR-STRUCTURE", p => {
    Object.defineProperty(p.ast, "children", { get() { return [p.ast]; }, enumerable: true, configurable: true });
  }],
  "inherited cycle": ["FUNGI-GIR-STRUCTURE", p => {
    const parent = { children: [] };
    const n = Object.create(parent);
    n.kind = "block";
    parent.children.push(n);
    p.ast.children.push(n);
  }],
  "revoked proxy": ["FUNGI-GIR-STRUCTURE", p => {
    const r = Proxy.revocable({}, {});
    r.revoke();
    p.ast.children.push(r.proxy);
  }],
  "excessively deep AST": ["FUNGI-GIR-DEPTH", p => { p.ast.children.push(chain(20000).first); }],
  "deep node inside a flow": ["FUNGI-GIR-DEPTH", p => { p.ast.children[0].children.push(chain(20000).first); }],
  "excessively deep flows": ["FUNGI-GIR-DEPTH", p => { p.flows[0].extra = chain(20000).first; }],
  "shared subtree reached through a deeper path": ["FUNGI-GIR-DEPTH", p => {
    const shared = chain(100).first;
    const outer = chain(GIR_STRUCTURE_LIMITS.depth - 50);
    outer.last.children.push(shared);
    p.ast.children.push(shared, outer.first);
  }],
  "exponentially shared DAG": ["FUNGI-GIR-SIZE", p => {
    let n = { kind: "block", children: [] };
    for (let i = 0; i < 30; i++) n = { kind: "block", children: [n, n] };
    p.ast.children.push(n);
  }],
};

function refused(fn, code, label) {
  let result;
  assert.throws(() => { result = fn(); }, error => {
    assert.equal(error.code, code, label + ": " + error.message);
    assert.equal(error.diagnosticGate, true, label);
    assert.equal(error.diagnostics.length, 1, label);
    assert.equal(error.diagnostics[0].code, code, label);
    assert.equal(error.diagnostics[0].severity, "error", label);
    return true;
  }, label);
  assert.equal(result, undefined, label);
}

if (process.argv[2] === "--structure-child") {
  for (const [label, [code, mutate]] of Object.entries(cases)) {
    const text = source();
    const p = parse(text);
    mutate(p);
    refused(() => emitGIR(p.ast, p.flows, []), code, label);
    refused(() => analyzeGirLowering(p.ast, p.flows), code, label);
    refused(() => emitGIR(p.ast, p.flows, [], { source: text, file: "kernel.fungi", requireVersionHeader: true }), code, label);
  }

  const deep = source("return " + Array(5000).fill("left").join(" + "));
  for (const compile of [compileSource, checkSource]) {
    const c = await compile(deep, { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" });
    assert.equal(c.ok, false);
    assert.equal(c.pipelineVerdict, -1);
    assert.equal(c.gir, null);
    assert.equal(c.girHash, null);
    assert.equal(c.wasm, null);
    assert.ok(c.diagnostics.some(d => d.code === "FUNGI-GIR-DEPTH" && d.severity === "error"),
      JSON.stringify(c.diagnostics.map(d => d.code)));
  }
  console.log("structure cases completed");
} else {
  test("cyclic, excessively deep and unreadable ASTs and flows are refused without hanging", { timeout: 30000 }, () => {
    const child = spawnSync(process.execPath, [self, "--structure-child"], {
      encoding: "utf8", timeout: 20000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
    });
    assert.equal(child.error, undefined, child.error ? child.error.message : "");
    assert.equal(child.status, 0, child.stdout + "\n" + child.stderr);
    assert.ok(child.stdout.includes("structure cases completed"));
  });

  test("acyclic shared nodes and locations still emit GIR", async () => {
    const file = "docs/examples/Level-3-Effects/104-multiple-effects/example.fungi";
    const natural = parseProgram(fs.readFileSync(path.join(root, file), "utf8"), file, { requireVersionHeader: false });
    assert.ok(emitVerifiedUnoptimizedGIR(natural.ast, natural.flows, []).gir);

    const text = source("return left + left");
    const p = parse(text);
    const expression = p.ast.children[0].children.at(-1).children[0].children[0];
    const shared = expression.children[0];
    expression.children[1] = shared;
    p.flows[0].location = p.ast.children[0].location;
    p.flows.push(p.flows[0]);
    assert.equal(girStructureDiagnostic(p.ast, p.flows), undefined);
    assert.deepEqual(analyzeGirLowering(p.ast, p.flows), { diagnostics: [], flowCount: 2 });

    p.flows.pop();
    recordParsedProgram(p.ast, p.flows, text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(emitVerifiedUnoptimizedGIR(p.ast, p.flows, []).gir);

    const valid = await compileSource(text, { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" });
    assert.equal(valid.ok, true);
    assert.ok(valid.gir);
  });

  test("depth limit accepts its boundary and refuses the next level", () => {
    const limit = GIR_STRUCTURE_LIMITS.depth;
    const within = { kind: "block" };
    let last = within;
    for (let i = 0; i < limit; i++) {
      last.next = { kind: "block" };
      last = last.next;
    }
    assert.equal(girStructureDiagnostic(within, []), undefined);
    last.next = { kind: "block" };
    assert.equal(girStructureDiagnostic(within, []).code, "FUNGI-GIR-DEPTH");
  });
}
