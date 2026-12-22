// Test-only producer. It deliberately ignores cancellation to exercise
// the supervisor's result check. One bounded, public arithmetic example.
import {parentPort,workerData} from "node:worker_threads";

function start(){
  const {scenario,id,value}=workerData;
  const answer=value+value;
  const timer=setTimeout(()=>parentPort.close(),5000);
  parentPort.once("message",command=>{
    clearTimeout(timer);
    if(command!=="finish"||scenario==="missing")return parentPort.close();
    const reply=[scenario==="wrong-id"?id+1:id,scenario==="wrong-value"?answer+1:answer];
    parentPort.postMessage(reply);
    if(scenario==="duplicate"){
      parentPort.postMessage(reply);
      return parentPort.close();
    }
    if(scenario==="abnormal"){
      process.exitCode=7;
      return parentPort.close();
    }
    return parentPort.close();
  });
  return parentPort.postMessage("ready");
}
start();
