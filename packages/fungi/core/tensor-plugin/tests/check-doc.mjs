// Read-only check using the shared scanner. Its standalone self-tests create
// and remove temporary trees, which are outside this package's review scope.
import {readdirSync,readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../../../../../",import.meta.url));
const scanner = process.argv[2] ?? resolve(root,"../AGENTS/skills/anti-drift/scripts/drift-check.mjs");
const {checkDoc,blocks,blockKey,resolveClaimFile,claimOwnerRoot} =
  await import(pathToFileURL(resolve(scanner)).href);
const folder = join(root,"docs","architecture");
const target = "tensor-plugin-2026-12-21.md";
const doc = join(folder,target);
const source = readFileSync(doc,"utf8");
const owner = claimOwnerRoot(root,doc);
const roots = new Set(readdirSync(owner,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name));
const locator = (dir,p)=>resolveClaimFile(owner,dir,p);
// A live negative control ensures that a missing file in this tree actually fails.
assert.ok(checkDoc(doc,"\u0060packages/fungi/core/tensor-plugin/nonexistent-control.mjs\u0060",locator,roots)
  .some(f=>f.kind==="MISSING_FILE"));
const findings = checkDoc(doc,source,locator,roots);
const keys = new Set(blocks(source).map(blockKey).filter(Boolean));
let peers = 0;
for (const file of readdirSync(folder,{withFileTypes:true})) {
  if (!file.isFile() || !file.name.endsWith(".md") || file.name===target) continue;
  ++peers;
  const text = readFileSync(join(folder,file.name),"utf8");
  if (blocks(text).some(b=>keys.has(blockKey(b)))) findings.push({kind:"DUPLICATE_BLOCK",peer:file.name});
}
console.log("drift-check.mjs", {target,peers,findings});
assert.deepEqual(findings,[]);
