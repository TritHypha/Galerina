export const sortScores=(a,b)=>b.score-a.score||a.id-b.id;
export function scalar({dim,count,topK,metric,rows,query}){
 const ranks=[];
 for(let id=0;id<count;id++){
  let xy=0,xx=0,yy=0;
  for(let j=0;j<dim;j++){
   const x=rows[id*dim+j],y=query[j];
   xy+=metric===3?-(x!==y):x*y;
   if(metric===2){xx+=x*x;yy+=y*y;}
  }
  if(metric===2&&!(xx*yy))throw Error("zero norm");
  ranks.push({id,score:metric===2?xy/Math.sqrt(xx*yy):xy});
 }
 return ranks.sort(sortScores).slice(0,topK);
}

export function* walkSteps({start,depth,offsets,edges},gate){
 const seen=new Set([start]),hits=[];
 let front=[start],steps=0;
 for(let hop=1;hop<=depth&&front.length;hop++){
  const next=[];
  for(const src of front){
   const a=offsets[src],b=offsets[src+1];
   if(b<a||b>edges.length/2||b-a>1024)throw Error("row");
   for(let i=a;i<b;i++){
    if(++steps%1024===0)yield;
    const id=edges[i*2],weight=edges[i*2+1];
    if(id>=offsets.length-1||weight>1000)throw Error("edge");
    if(seen.has(id))continue;
    if(gate(hop,next.length+1,seen.size+1,1)!==1)throw Error("frontier");
    next.push(id);seen.add(id);hits.push({id,hop,weight});
   }
  }
  front=next;
 }
 return hits;
}
export function walk(job,gate){
 const steps=walkSteps(job,gate);
 let step;
 do { step=steps.next(); } while(!step.done);
 return step.value;
}
