import {loadModule} from "./artifacts.mjs";
import {isProxy} from "node:util/types";
import {planInput} from "./input.mjs";
import {runTensor as scalar} from "./gpu.mjs";
import {createTensorSession} from "./matrix.mjs";
import {requireRecord} from "./input.mjs";
export {createTensorSession};

export async function runTensor(input,options={backend:"cpu"}){
  if (isProxy(options)) throw TypeError("proxy options");
  if (Object.getOwnPropertyDescriptor(options??{},"backend")?.value!=="cuda-ptx-tc")
    return scalar(input,options);
  requireRecord(options,Object.hasOwn(options,"verify")?["backend","verify"]:["backend"]);
  const session=createTensorSession();
  try {return await session.run(input,{verify:Object.hasOwn(options,"verify")?options.verify:"full"});}
  finally {await session.close();}
}

export function runExample(options) {
  return runTensor(planInput(loadModule("matmul")),options);
}

if (import.meta.main) {
  if (process.argv.length > 3) throw Error("usage: node index.mjs [cpu|gpu|auto]");
  const {output,receipt} = await runExample({backend:process.argv[2] ?? "cpu"});
  console.log(JSON.stringify({output:[...output],receipt},null,2));
}
