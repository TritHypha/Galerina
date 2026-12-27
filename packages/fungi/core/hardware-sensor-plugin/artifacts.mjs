import {readFileSync,lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
function checked(file,hash){
 const path=new URL(file,import.meta.url);
 const s=lstatSync(path);
 if(!s.isFile()||s.size>8388608)throw Error("artifact type or size");
 const data=readFileSync(path);
 if(createHash("sha256").update(data).digest("hex")!==hash)throw Error("pin failure "+file);
 return data;
}
const ids=Object.freeze(JSON.parse(checked("native/manifest.json","7eaed0408f1104b560a0f8a9e71f942546f612933cad871a245afba622727374")).artifacts);
export function worker(){
 const file="native/sensor_worker.exe";checked(file,ids[file]);
 return fileURLToPath(new URL(file,import.meta.url));
}
export function gates(name="hardware_sensor"){
 const file="wasm/"+name+".wasm";
 if(!Object.hasOwn(ids,file))throw Error("unknown module");
 const m=new WebAssembly.Module(checked(file,ids[file]));
 if(WebAssembly.Module.imports(m).length)throw Error("ambient import");
 return new WebAssembly.Instance(m).exports;
}
