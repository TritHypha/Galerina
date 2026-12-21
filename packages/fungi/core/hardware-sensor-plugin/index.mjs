import {spawn} from 'node:child_process';
import {worker,gates} from './artifacts.mjs';
// Exactly one pending sample. The age starts before IPC, including startup.
function openProbe(verify,decode) {
  let child,done,seq=0,pending,closed=false;
  function fail(){
    const p=pending;
    pending=null;
    if(p){ clearTimeout(p.timer);p.reject(Error("probe refused")); }
    if(child && !child.killed) child.kill();
  }
  function start(){
    const exe=verify();
    const {SystemRoot}=process.env;
    child=spawn(exe,[],{stdio:["pipe","pipe","pipe"],cwd:SystemRoot,env:{SystemRoot}});
    done=new Promise(resolve=>child.once("close",()=>{child=null;fail();resolve();}));
    for(const s of [child,child.stdin,child.stdout,child.stderr])s.on("error",fail);
    child.stderr.on("data",fail);
    child.stdout.on("data",buf=>{
      const p=pending;
      if(!p || p.data.length+buf.length>1024)return fail();
      p.data+=buf.toString("latin1");
      const lf=p.data.indexOf("\n");
      if(lf<0)return;
      if(lf!==p.data.length-1)return fail();
      try{
        const [id,sample,us,...extra]=JSON.parse(p.data);
        if(id!==seq || extra.length || !Number.isSafeInteger(us) || us<1 || us>1500000 ||
          performance.now()-p.at>1500)throw Error("invalid reply");
        const value=decode(sample,us,p.at);
        clearTimeout(p.timer);pending=null;p.resolve(value);
      }catch{fail();}
    });
  }
  return {
    async read(){
      if(closed || pending)throw Error("probe unavailable");
      const at=performance.now();
      if(!done)start();
      if(!child || child.killed || seq>=0xffffffff)throw Error("probe stopped");
      return new Promise((resolve,reject)=>{
        pending={resolve,reject,data:"",at,timer:setTimeout(fail,1500)};
        const word=Buffer.alloc(4);word.writeUInt32LE(++seq);
        child.stdin.write(word);
      });
    },
    async close(){
      closed=true;
      if(!child)return;
      if(pending)fail();else if(!child.killed)child.stdin.end(Buffer.alloc(4));
      const t=setTimeout(fail,1000);
      try{await done;}finally{clearTimeout(t);}
    }
  };
}
export function decodeGpu(g,sampleUs,at){
  if(!Array.isArray(g)||g.length!==12||!g.every(x=>Number.isSafeInteger(x)&&x>=0))throw Error("sample shape");
  const [tempC,slowdownTempC,mw,limit,enforced,clockMHz,utilPct,rawThrottleMask,free,used,board,total]=g;
  if(tempC>120 || slowdownTempC!==90 || mw<1 || mw>500000 || limit<105000 || limit>115000 ||
    enforced!==limit || board!==190000 || clockMHz<1 || clockMHz>4000 || utilPct>100 ||
    rawThrottleMask>0x1ff || !total || total>6144 || free+used>total)throw Error("sensor range");
  return {ok:true,tempC,powerW:mw/1000,powerLimitW:limit/1000,slowdownTempC,clockMHz,utilPct,
    throttleFlags:(rawThrottleMask & 0xe0)!==0?1:0, rawThrottleMask,sampleUs,source:"nvml",at};
}

const policy=gates(),gov=gates("gpu_governance"),pace=gates("thermal_taper_controller");
export function evaluate(data,us,at){
 const [g,c,load]=data;
 if(data.length!==3||!Number.isSafeInteger(load)||!(load===-128||load>=0&&load<=100)||
    !Array.isArray(c)||c.length!==5||c.some(x=>!Number.isInteger(x)||x< -128||x>2147483647))throw Error("CPU shape");
 const gpu=decodeGpu(g,us,at);
 const [tempC,powerW,clockMHz,throttle,cpuAge]=c;
 const age=Math.ceil(performance.now()-at);
 const cpuTempAvailable=Number(tempC>=0&&tempC<=120&&cpuAge>=0&&cpuAge<=3000);
 const cpu=policy.admitSensorSampleK3(cpuTempAvailable,tempC,powerW,
   cpuAge>=0 && cpuAge<=3000 ? cpuAge+age : -128,3000);
 const cpuHead=policy.admitThermalHeadroomK3(tempC,100,15,powerW,61,95,throttle);
 const watts=Math.ceil(gpu.powerW),limit=Math.floor(gpu.powerLimitW);
 const flags=Number((gpu.rawThrottleMask&~1)!==0);
 const gpuStatus=policy.admitSensorSampleK3(1,gpu.tempC,watts,age,1500);
 const gpuHead=policy.admitThermalHeadroomK3(gpu.tempC,gpu.slowdownTempC,15,watts,limit,190,flags);
 const device=gov.evaluateGpuTelemetryK3(gpu.tempC,60,70,gpu.slowdownTempC,15,watts,limit,190,gpu.utilPct,65,flags,age,1500);
 const taper=pace.evaluateThermalTaperVerdictK3(gpu.tempC,gpu.tempC,60,62,70,0,25,250);
 const complete=load>=0&&clockMHz>0&&clockMHz<=10000;
 const verdict=policy.admitPassiveOffloadSensorsK3(cpu,gpuStatus,cpuHead,gpuHead,device,taper);
 return { ...gpu,freeMiB:g[8],usedMiB:g[9],cpuTempAvailable,
   cpu:{tempC,powerW,clockMHz,throttle,utilPct:load,ageMs:cpuAge},cpuHead,gpuHead,device,taper,
   verdict:!complete&&verdict===1?0:verdict};
}
// The assessment is observational evidence. Recheck freshness before acting.
export function sensors(){
 const pipe=openProbe(worker,evaluate);
 return {async read(){try{return await pipe.read();}catch{return {ok:false,verdict:0,cpuTempAvailable:0};}},close:pipe.close};
}
