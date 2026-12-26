// Untrusted generator for WGSL lowering certificates.
// The host checks every proposal with the independent .fungi policy and pinned router.
import { createHash } from "node:crypto";

export function solveWgslBackend(problem, binding, tier) {
  const k = problem.kernel;
  const parallel = k.kind === "k3";
  const sizes = parallel
    ? [...Array(k.inputCount).fill(k.length), k.length]
    : [k.rows * k.inner, k.inner * k.cols, k.rows * k.cols];
  const count = sizes[sizes.length - 1];
  const bindings = sizes.map((elements, binding) => ({
    binding,
    access: binding === sizes.length - 1 ? "read_write" : "read",
    elements,
    bytes: elements * 4,
  }));
  const totalBytes = bindings.reduce((sum, b) => sum + b.bytes, 0);
  const workUnitsK = Math.max(1, Math.floor(parallel ? k.length / 1000 : (k.rows * k.inner * k.cols) / 500));
  const eligible = problem.purity === 1 && problem.effectCount === 0 && problem.uniform === 1 &&
    problem.bounded === 1 && totalBytes <= problem.byteBudget;
  const route = eligible ? tier : 0;
  const lines = [];
  if (route === 2) {
    for (const b of bindings) {
      const name = b.access === "read" ? "src" + b.binding : "dst";
      lines.push("@group(0) @binding(" + b.binding + ")", "var<storage, " + b.access + "> " + name + ": array<i32>;", "");
    }
    lines.push(
      "@compute @workgroup_size(64, 1, 1)",
      "fn main(@builtin(global_invocation_id) id: vec3<u32>) {",
      "  let index = id.x;",
      "  if (index >= " + count + "u) {",
      "    return;",
      "  }",
    );
    const checks = bindings.map(b => "arrayLength(&" + (b.access === "read" ? "src" + b.binding : "dst") + ") != " + b.elements + "u");
    lines.push("  if (" + checks.join(" || ") + ") {", "    return;", "  }");
    if (parallel) {
      for (let i = 0; i < k.inputCount; i++) {
        if (k.encoding === "wire") {
          lines.push(
            "  var v" + i + ": i32 = src" + i + "[index];",
            "  if (v" + i + " == -128) {",
            "    v" + i + " = 0;",
            "  }",
          );
        } else {
          lines.push("  let v" + i + ": i32 = src" + i + "[index];");
        }
        lines.push(
          "  if (v" + i + " < -1 || v" + i + " > 1) {",
          "    dst[index] = -128;",
          "    return;",
          "  }",
        );
      }
      k.nodes.forEach((n, j) => {
        const name = "v" + (k.inputCount + j);
        const expr = n.op === "negate" ? "-v" + n.value :
          (n.op === "meet" ? "min" : "max") + "(v" + n.left + ", v" + n.right + ")";
        lines.push("  let " + name + ": i32 = " + expr + ";");
      });
      lines.push("  dst[index] = v" + k.result + ";");
    } else {
      lines.push(
        "  let row = index / " + k.cols + "u;",
        "  let col = index % " + k.cols + "u;",
        "  var sum: i32 = 0;",
        "  for (var k: u32 = 0u; k < " + k.inner + "u; k = k + 1u) {",
        "    let left = src0[row * " + k.inner + "u + k];",
        "    let right = src1[k * " + k.cols + "u + col];",
        "    if (left < -255 || left > 255 || right < -255 || right > 255) {",
        "      dst[index] = 2147483647;",
        "      return;",
        "    }",
        "    sum = sum + left * right;",
        "  }",
        "  dst[index] = sum;",
      );
    }
    lines.push("}");
  }
  const wgsl = lines.length ? lines.join("\n") + "\n" : "";
  return {
    schema: "galerina.wgsl-backend.v1",
    binding,
    tier: route,
    tag: eligible ? "lockstep-pure" : "scalar",
    lowered: parallel ? k.nodes.map(n => ({ ...n })) : [],
    result: parallel ? k.result : 0,
    bindings,
    totalBytes,
    workgroupSize: [64, 1, 1],
    dispatch: [Math.ceil(count / 64), 1, 1],
    workUnitsK,
    wgsl,
    wgslSha256: wgsl ? createHash("sha256").update(wgsl, "utf8").digest("hex") : "",
    runtimeGuard: "retain",
  };
}
