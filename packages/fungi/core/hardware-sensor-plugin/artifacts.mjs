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
const ids=Object.freeze(JSON.parse(checked("native/manifest.json","ef639ea62109221836b97aed81e9ef3ce98f4e00783bc6eba90391db56029c9d")).artifacts);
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
