// S2 X-DUP (closure path): duplicate flow names inside a real import closure.
// The suites only run flattened copies, which strip one `finish` and bind every caller to the other.
// Zero-trust choice: a clash inside one import closure is allowed only when it is registered here AND the
// competing definitions are the same code (signature + body, intent text and comments ignored); and any
// single program that carries two top-level flows of one name is refused by check AND build with the typed
// FUNGI-NAME-002, before the backend (it used to pass check and fall to a wabt "redefinition" error). Rejected: last-wins resolution
// (silent substitution), renaming now (flow renames wait on Phillip's naming decisions 2-4).
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { basename, dirname, join } from "node:path";
import { readFileSync, readdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { REGISTERED, DIVERGENT, sha, DECL, flowsOf, divergentStrips, assertFlatBinding } from "./clash-table.mjs";
import { parseProgram } from "../../../core/core-compiler/host/parser.mjs";
import { checkVerifiedImports } from "../../../core/verified-import-resolution/host/index.mjs";
import { girStructureDiagnostic } from "../../../core/direct-gir-provenance/host/index.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..", "..", "src");
const REPO = join(HERE, "..", "..", "..", "..", "..");
const GALERINA = join(REPO, "galerina.mjs");
// REGISTERED and DIVERGENT live in the shared, side-effect-free clash-table.mjs (S21 OPEN-S2-1), which the
// 47b flattener also reads, so which copy a composition binds has one source of truth.

export function clashProblems(name, defs, rootSrc, where, tables = { REGISTERED, DIVERGENT }) {
  if (tables.REGISTERED.has(name)) {
    return defs.filter((d) => d.body !== defs[0].body).map((d) => "clash '" + name + "' in " + where + ": " + d.file + " differs from " + defs[0].file);
  }
  const decl = tables.DIVERGENT.get(name);
  if (decl === undefined) {
    return ["unregistered clash '" + name + "' in " + where + ": " + defs.map((d) => d.file).join(", ")];
  }
  const out = [];
  const files = defs.map((d) => d.file).sort().join(",");
  if (files !== [...decl.units].sort().join(",")) {
    out.push("divergent clash '" + name + "' in " + where + " spans " + files + " but is declared for " + decl.units.join(","));
  }
  for (const d of defs) {
    if (decl.sha[d.file] !== sha(d.body)) {
      out.push("divergent clash '" + name + "' in " + where + ": " + d.file + " body is not the reviewed one (pinned sha256 mismatch)");
    }
  }
  if (decl.bound !== "none" && decl.units.includes(decl.bound) !== true) {
    out.push("divergent clash '" + name + "' binds " + decl.bound + ", which is not one of its units");
  }
  if (decl.bound === "none" && typeof rootSrc === "string") {
    const calls = rootSrc.split("\n").filter((l) => DECL.test(l) !== true && /^\s*\/\//.test(l) !== true);
    if (calls.some((l) => new RegExp("\\b" + name + "\\s*\\(").test(l))) {
      out.push("root " + where + " calls '" + name + "', a divergent clash bound to no unit");
    }
  }
  return out;
}

export { flowsOf };

function closure(file, seen) {
  if (seen.has(file)) {
    return seen;
  }
  seen.add(file);
  for (const m of readFileSync(file, "utf8").matchAll(/^import\s+"\.\/([^"]+\.fungi)"/gm)) {
    closure(join(dirname(file), m[1]), seen);
  }
  return seen;
}

function clashesOf(root) {
  return clashesOfSet(closure(root, new Set()));
}

function clashesOfSet(files) {
  const where = new Map();
  for (const f of files) {
    for (const [name, bodies] of flowsOf(readFileSync(f, "utf8"))) {
      for (const b of bodies) {
        const prior = where.get(name) ?? [];
        where.set(name, [...prior, { file: basename(f), body: b }]);
      }
    }
  }
  return [...where].filter(([, defs]) => defs.length > 1);
}

const UNITS = readdirSync(SRC).filter((n) => n.endsWith(".fungi")).map((n) => join(SRC, n));

test("S2-DUP-01 every flow-name clash inside an import closure is registered and the same code", () => {
  let seenClash = 0;
  for (const u of UNITS) {
    for (const [name, defs] of clashesOf(u)) {
      seenClash++;
      assert.deepEqual(clashProblems(name, defs, readFileSync(u, "utf8"), "closure of " + basename(u)), []);
    }
  }
  assert.notEqual(seenClash, 0, "probe found no clash at all; the closure walk is broken");
});

const FLAT_STRIP = /^(?:@version\b|import\s)/;

function flatten(root) {
  const parts = ["@version 1"];
  for (const f of closure(root, new Set())) {
    parts.push(readFileSync(f, "utf8").split("\n").filter((l) => FLAT_STRIP.test(l) !== true).join("\n"));
  }
  return parts.join("\n\n");
}

function inTmp(name, text, fn) {
  const dir = mkdtempSync(join(tmpdir(), "s2-dup-"));
  const tag = name + basename(dir).replace(/[^A-Za-z0-9]/g, "x");
  const file = join(dir, tag + ".fungi");
  writeFileSync(file, text);
  try {
    return fn(file, tag);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    for (const ext of [".wasm", ".wat", ".lmanifest", ".lmanifest.json"]) {
      rmSync(join(REPO, "build", tag + ext), { force: true });
    }
  }
}

function galerina(args) {
  const r = spawnSync(process.execPath, [GALERINA, ...args], { encoding: "utf8", cwd: REPO });
  return { status: r.status, text: (r.stdout || "") + (r.stderr || "") };
}

const CLASH_ROOTS = UNITS.filter((u) => clashesOf(u).length > 0);

// Import-composed build does not resolve imports at all (it refuses on FUNGI-NAME-001 before any clash can
// matter), so the real composition surface is the flattened copy the suites build. That copy, with EVERY
// clashing definition kept, must refuse with the typed duplicate code naming the clash, before the backend.
test("S2-DUP-02 flattened closure that keeps every clashing flow refuses build with FUNGI-NAME-002 (no artifact)", () => {
  assert.notEqual(CLASH_ROOTS.length, 0);
  for (const u of CLASH_ROOTS) {
    const names = clashesOf(u).map(([n]) => n);
    inTmp("s2dupb", flatten(u), (file, tag) => {
      const r = galerina(["build", file]);
      assert.notEqual(r.status, 0, basename(u) + " flattened build must not succeed: " + r.text.slice(-400));
      for (const n of names) {
        assert.match(r.text, new RegExp("FUNGI-NAME-002[^\\n]*'" + n + "'"), basename(u) + " must refuse clash '" + n + "' with FUNGI-NAME-002 before the backend: " + r.text.slice(-400));
      }
      assert.doesNotMatch(r.text, /wabt rejected/, basename(u) + " reached the backend; the clash was not refused by the front end");
      assert.equal(existsSync(join(REPO, "build", tag + ".wasm")), false, basename(u) + " left a WebAssembly artifact");
    });
  }
});

test("S2-DUP-03 check refuses a duplicate top-level flow with FUNGI-NAME-002 (it used to print 0 errors)", () => {
  assert.notEqual(CLASH_ROOTS.length, 0);
  for (const u of CLASH_ROOTS) {
    inTmp("s2dupc", flatten(u), (file) => {
      const r = galerina(["check", file]);
      assert.notEqual(r.status, 0, basename(u) + " flattened check must not pass: " + r.text.slice(-300));
      assert.match(r.text, /FUNGI-NAME-002/, basename(u) + " check must name FUNGI-NAME-002");
    });
  }
});

const FLOW = (n) => "pure flow " + n + "(a: Int) -> Int\ncontract {\n  intent { \"s2 dup control\" }\n}\n{\n  return a\n}\n";

test("S2-DUP-04 control: distinct names check clean; one renamed into a collision refuses", () => {
  inTmp("s2dupk", "@version 1\n\n" + FLOW("alpha") + "\n" + FLOW("beta"), (file) => {
    const r = galerina(["check", file]);
    assert.equal(r.status, 0, "distinct flows must check clean: " + r.text.slice(-300));
    assert.doesNotMatch(r.text, /FUNGI-NAME-002/);
  });
  inTmp("s2dupk", "@version 1\n\n" + FLOW("alpha") + "\n" + FLOW("alpha"), (file) => {
    const r = galerina(["check", file]);
    assert.notEqual(r.status, 0);
    assert.match(r.text, /FUNGI-NAME-002[^\n]*'alpha'/);
  });
});
// Any two memory units may be composed later (47b composes kernel + auth-verify-route). Every clash such a
// composition would carry must already be registered same-code or declared divergent, so the second of two
// branches to merge cannot turn main red on an undeclared clash.
test("S2-DUP-05 any two memory units composed together carry only registered same-code or declared divergent clashes", () => {
  let pairs = 0;
  const problems = new Set();
  for (let i = 0; i < UNITS.length; i++) {
    for (let j = i + 1; j < UNITS.length; j++) {
      const seen = closure(UNITS[i], new Set());
      closure(UNITS[j], seen);
      for (const [name, defs] of clashesOfSet(seen)) {
        for (const p of clashProblems(name, defs, null, basename(UNITS[i]) + " + " + basename(UNITS[j]))) {
          problems.add(p.replace(/ in [^:]*:/, ":"));
        }
      }
      pairs++;
    }
  }
  assert.notEqual(pairs, 0);
  assert.deepEqual([...problems], []);
});

test("S2-DUP-06 clash rule refuses: unregistered, tampered body, extra unit, foreign binding, unbound call", () => {
  const D = (file, body) => ({ file, body });
  const decl = { units: ["a.fungi", "b.fungi"], sha: { "a.fungi": sha("x"), "b.fungi": sha("y") }, bound: "none" };
  const T = (d) => ({ REGISTERED: new Map(), DIVERGENT: new Map([["zeta", d]]) });
  const ok = [D("a.fungi", "x"), D("b.fungi", "y")];
  assert.deepEqual(clashProblems("zeta", ok, "flow r() -> Int\n{\n  return 1\n}", "r", T(decl)), []);
  assert.equal(clashProblems("zeta", ok, null, "r", { REGISTERED: new Map(), DIVERGENT: new Map() }).length, 1);
  assert.match(clashProblems("zeta", [D("a.fungi", "x"), D("b.fungi", "y2")], null, "r", T(decl)).join(), /pinned sha256 mismatch/);
  assert.match(clashProblems("zeta", [...ok, D("c.fungi", "x")], null, "r", T(decl)).join(), /spans/);
  assert.match(clashProblems("zeta", ok, null, "r", T({ ...decl, bound: "c.fungi" })).join(), /not one of its units/);
  assert.match(clashProblems("zeta", ok, "flow r() -> Int\n{\n  return zeta(1)\n}", "r", T(decl)).join(), /bound to no unit/);
  assert.deepEqual(clashProblems("zeta", ok, "flow r() -> Int\n{\n  return zeta(1)\n}", "r", T({ ...decl, bound: "a.fungi" })), []);
  assert.match(clashProblems("finish", [D("a.fungi", "x"), D("b.fungi", "y")], null, "r", { REGISTERED: new Map([["finish", "t"]]), DIVERGENT: new Map() }).join(), /differs/);
});

// S21 OPEN-S2-1: this suite must read the one shared table (no local shadow copy), and that table is frozen.
test("S2-DUP-07 s2-dup reads the shared frozen clash table, with no local REGISTERED/DIVERGENT copy", () => {
  const self = readFileSync(fileURLToPath(import.meta.url), "utf8");
  assert.match(self, /^import \{[^}]*\bREGISTERED\b[^}]*\bDIVERGENT\b[^}]*\} from "\.\/clash-table\.mjs";$/m);
  assert.doesNotMatch(self, /^\s*(?:const|let|var)\s+(?:REGISTERED|DIVERGENT)\b/m);
  assert.throws(() => DIVERGENT.set("applyClock", {}), TypeError);
  assert.throws(() => REGISTERED.delete("finish"), TypeError);
  assert.equal(Object.isFrozen(DIVERGENT.get("applyClock").sha), true);
});

test("S2-DUP-08 k3And keeps two pinned divergent definitions and no default binding", () => {
  const units = ["fuse-signature-gate.fungi", "phase3-custody-gates.fungi"];
  const defs = units.map((file) => {
    const bodies = flowsOf(readFileSync(join(SRC, file), "utf8")).get("k3And") ?? [];
    assert.equal(bodies.length, 1, file);
    return { file, body: bodies[0] };
  });
  const decl = DIVERGENT.get("k3And");
  assert.ok(decl);
  assert.equal(REGISTERED.has("k3And"), false);
  assert.deepEqual([...decl.units], units);
  assert.equal(decl.bound, "none");
  assert.notEqual(defs[0].body, defs[1].body);
  assert.deepEqual(clashProblems("k3And", defs, "return 0", "k3 probe"), []);
  for (let i = 0; i < defs.length; i++) {
    const changed = defs.map((d, j) => j === i ? { ...d, body: d.body + "\nreturn 1" } : d);
    assert.match(clashProblems("k3And", changed, null, "k3 probe").join("\n"), /pinned sha256 mismatch/);
  }
  assert.match(clashProblems("k3And", [...defs, { file: "other.fungi", body: defs[0].body }], null, "k3 probe").join("\n"), /spans/);
  assert.match(clashProblems("k3And", defs, "return k3And(1, 0)", "k3 probe").join("\n"), /bound to no unit/);
  assert.deepEqual(divergentStrips(units), units.map((unit) => ({ unit, name: "k3And" })));
  assert.equal(assertFlatBinding("@version 1\n", "return 0", units), true);
  assert.throws(() => assertFlatBinding(defs[0].body, "return 0", units), /SURVIVOR_COUNT/);
  assert.throws(() => assertFlatBinding("@version 1\n", "return k3And(1, 0)", units), /UNBOUND_CALL/);

  const file = join(SRC, "s2-dup-k3-probe.fungi");
  const check = (selection) => {
    const lines = ["@version 1", ...units.map((u) => 'import "./' + u + '"'), ...selection,
      "pure flow probe() -> Int", "contract {", '  intent { "Probe k3And resolution." }', "}", "{",
      "  return k3And(1, 0)", "}", ""];
    const parsed = parseProgram(lines.join("\n"), file, { requireVersionHeader: true });
    assert.deepEqual((parsed.diagnostics ?? []).filter((d) => d.severity === "error"), []);
    return checkVerifiedImports(parsed.ast, file, { parse: parseProgram, structure: girStructureDiagnostic }).map((d) => d.code);
  };
  assert.deepEqual(check([]), ["FUNGI-MODULE-011"]);
  for (const u of units) assert.deepEqual(check(['import { k3And } from "./' + u + '"']), []);
});
