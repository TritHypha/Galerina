import {loadModule} from "./artifacts.mjs";
import {planInput} from "./input.mjs";
import {runTensor} from "./gpu.mjs";
export {runTensor};

export function runExample(options) {
  return runTensor(planInput(loadModule("matmul")),options);
}

if (import.meta.main) {
  if (process.argv.length > 3) throw Error("usage: node index.mjs [cpu|gpu|auto]");
  const {output,receipt} = await runExample({backend:process.argv[2] ?? "cpu"});
  console.log(JSON.stringify({output:[...output],receipt},null,2));
}
