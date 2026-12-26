// Isolated compilation and behavioural execution worker. No user JavaScript is loaded.
import { readFileSync } from "node:fs";
import { compilePure } from "../wasm/build-passive-mutation.mjs";

const i32 = n => Number.isInteger(n) && !Object.is(n, -0) && n >= -2147483648 && n <= 2147483647;

function scalar(value) {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (i32(value)) return value;
  throw new Error("unsupported result");
}

async function execute(job) {
  let built;
  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(job.file));
    built = await compilePure(source, "case.fungi");
  } catch {
    return { status: "compile-error" };
  }
  try {
    const instance = new WebAssembly.Instance(built.module, {});
    const exports = instance.exports;
    const values = [];
    const signatures = [];
    for (const test of job.tests) {
      const matches = built.flows.filter(f => f.name === test.flow);
      if (matches.length !== 1) return { status: "signature-error" };
      const flow = matches[0];
      if (flow.qualifier !== "pure" || !["Int", "Bool"].includes(flow.returnType)) return { status: "signature-error" };
      const params = flow.params.map(p => String(p).split(":").at(-1).trim());
      if (params.length !== test.args.length) return { status: "signature-error" };
      for (let i = 0; i < params.length; i++) {
        if (params[i] === "Int") continue;
        if (params[i] === "Bool" && (test.args[i] === 0 || test.args[i] === 1)) continue;
        return { status: "signature-error" };
      }
      const fn = Object.hasOwn(exports, test.flow) ? exports[test.flow] : undefined;
      if (typeof fn !== "function" || fn.length !== test.args.length) return { status: "signature-error" };
      if (typeof exports.__fungi_trap_reason_clear === "function") exports.__fungi_trap_reason_clear();
      const value = fn(...test.args);
      if (typeof exports.__fungi_trap_reason_get === "function" && exports.__fungi_trap_reason_get() !== 0) {
        return { status: "runtime-error" };
      }
      values.push(scalar(value));
      signatures.push(params.join(",") + "->" + flow.returnType);
    }
    return { status: "ok", values, signatures };
  } catch {
    return { status: "runtime-error" };
  }
}

process.on("message", async message => {
  let result;
  try {
    result = await execute(message.job);
  } catch {
    result = { status: "runtime-error" };
  }
  if (process.connected) process.send({ id: message.id, result });
});
process.on("disconnect", () => process.exit(0));
