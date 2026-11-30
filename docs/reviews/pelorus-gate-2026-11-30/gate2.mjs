import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
const req=createRequire(resolve(process.argv[2]??'.','package.json'));
const engine=req('triviumdb/package.json').version;assert.equal(engine,'0.9.4');
const {TriviumDB}=req('triviumdb');
const load=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const ds=load('gate2-fixture.json'),vec=load('gate2-vectors.json');
const out={engine,node:process.version,method:'Frozen independent synthetic docs; fixed Top5 and 300 estimated tokens; not final answer generation.'};
const options={dim:384,dtype:'f32',autoBuildQuiver:false,syncMode:'off'};
const norm=x=>Math.hypot(...x);
const cos=(x,y)=>x.reduce((s,e,i)=>s+e*y[i],0)/(norm(x)*norm(y));
const d2=(x,y)=>x.reduce((s,e,i)=>s+(e-y[i])**2,0);
const c=1/384;
const geo=(x,y)=>Math.acosh(1+2*c*d2(x,y)/(1-c*norm(x)**2)/(1-c*norm(y)**2))/Math.sqrt(c);
const native=(db,v)=>JSON.parse(db.pelorusRequest(JSON.stringify(v)));
for (const [lang,{rows,q}] of Object.entries(ds)){
 const f=join(mkdtempSync(join(tmpdir(),'dsh-gate2-')),'fixture.tdb');
 let db=new TriviumDB(f,options);
 const {hit,base,unknownQueryTokens,totalQueryTokens}=vec[lang];
 assert.ok(hit.every(x=>x.length===384&&x.every(Number.isFinite)&&c*norm(x.map(Math.fround))**2<1));
 const filter={scope:'test',active:true};
 function scan(v,exact){return native(db,{operation:'search',vector:v,options:{exact,top_k:5,payload_filter:filter}}).hits;}
 try{
  rows.forEach(([id],i)=>db.insertWithId(i+1,hit[i],{scope:id==='foreign'?'foreign':'test',active:id!=='archive'}));
  native(db,{operation:'build',config:{curvature:c,navigation:'exact'}});
  function flat(v,x,score){return rows.slice(0,-2).map((r,i)=>[i+1,score(v[i],x)]).sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,5).map(a=>a[0]);}
  const data=q.map(([query,gold],i)=>{
   const j=rows.length+i,ex=scan(hit[j],true),ann=scan(hit[j],false);
   for(const z of [...ex,...ann]){const id=Number(z.id);assert.ok(id>0&&id<=rows.length-2);assert.ok(Math.abs(geo(hit[j],hit[id-1])-z.distance)<3e-4);}
   const ordered={baseCosine:flat(base,base[j],cos),hitCosine:flat(hit,hit[j],cos),hitEuclidean:flat(hit,hit[j],(a,b)=>-d2(a,b)),pelorusExact:ex.map(z=>Number(z.id)),pelorusAnn:ann.map(z=>Number(z.id))};
   const results=Object.fromEntries(Object.entries(ordered).map(([m,index])=>{
    let budget=300; const ids=index.map(i=>rows[i-1][0]); const pack=[];
    for(const i of index){const [,h,t]=rows[i-1];const cost=30+Math.ceil([...h,...t].length/2);if(cost<=budget){budget-=cost;pack.push(rows[i-1][0]);}}
    const pos=ids.findIndex(x=>gold.includes(x));
    return [m,{ids,pack,full:gold.length>0&&gold.every(x=>pack.includes(x)),rr:pos<0?0:1/(pos+1)}];
   }));
   return {query,gold,results};
  });
  const pos=data.filter(x=>x.gold.length),neg=data.filter(x=>!x.gold.length);
  const scores=Object.fromEntries(Object.keys(data[0].results).map(m=>[m,{mrr:pos.reduce((s,x)=>s+x.results[m].rr,0)/pos.length,full:pos.filter(x=>x.results[m].full).length,nonemptyNoAnswer:neg.filter(x=>x.results[m].pack.length).length}]));
  const orderedSame=data.filter(x=>x.results.pelorusExact.ids.join()===x.results.pelorusAnn.ids.join()).length;
  const n=rows.length+1;
  assert.throws(()=>db.insertWithId(n,Array(384).fill(2),filter));
  db.insertWithId(n,hit[rows.length],filter);
  assert.equal(Number(scan(hit[rows.length],false)[0].id),n);
  db.delete(n);
  assert.ok(scan(hit[rows.length],false).every(z=>Number(z.id)!==n));
  const before=scan(hit[rows.length],true).map(z=>Number(z.id));
  db.flush();db.close();db=null;
  db=new TriviumDB(f,{...options,accessMode:"readOnly"});
  assert.deepEqual(scan(hit[rows.length],true).map(z=>Number(z.id)),before);
  assert.deepEqual(scan(hit[rows.length],false).map(z=>Number(z.id)),before);
  out[lang]={answers:pos.length,noAnswer:neg.length,unknownQueryTokens,totalQueryTokens,orderedSame,rows:rows.length,scores,lifecycle:'invalid reject, insert, delete, filtered read-only reopen asserted',data};
 }finally{db?.close();}
}
writeFileSync(new URL('gate2-report.json',import.meta.url),JSON.stringify(out,null,2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k,v])=>typeof v==='object'?[k,(({data,...s})=>s)(v)]:[k,v])),null,2));
