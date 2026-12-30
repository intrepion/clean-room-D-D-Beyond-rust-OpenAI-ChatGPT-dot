// Deterministic release WASM comparison in Node; no browser/network/storage variance.
import {readFile} from 'node:fs/promises';
import {encodeCommand} from '../web/src/lib/command-transport.mjs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
const enc=new TextEncoder(),dec=new TextDecoder();
if(process.argv.length<3)throw Error('Usage: node scripts/benchmark-wasm.mjs engine.wasm [other.wasm ...]');
async function load(path){
 const bytes=await readFile(path);const {instance:{exports:e}}=await WebAssembly.instantiate(bytes);
 function run(input){const p=e.wl_input(input.length);if(!p)throw Error('Oversized input');new Uint8Array(e.memory.buffer,p,input.length).set(input);const out=e.wl_execute();return new Uint8Array(e.memory.buffer,out,e.wl_output_len());}
 const wire=x=>enc.encode(JSON.stringify([2,3].includes(e.wl_transport_version?.())?encodeCommand(x):x));
 function command(x){const result=JSON.parse(dec.decode(run(wire(x))));if(result.kind==='error')throw Error(result.error);return result;}
 const hero=command({action:'create',name:'Mira Thorn',class:'fighter',ancestry:'Human',background:'Sage',scores:[15,14,13,10,12,8]}).sheet.character;
 let c=command({action:'collection',collection:{version:1,active:null,next_id:1,characters:[]},change:{operation:'inspect'}}).view.collection;
 const change=x=>{c=command({action:'collection',collection:c,change:x}).view.collection};
 const campaign=x=>change({operation:'campaign',change:x});
 for(let i=0;i<5;i++)change({operation:'add',character:{...hero,name:'Adventurer '+i}});
 campaign({operation:'add_campaign',name:'Lantern Road'});
 for(let i=1;i<=5;i++)campaign({operation:'add_party_member',campaign:1,name:'Adventurer '+(i-1),character_id:i});
 for(let i=0;i<16;i++)campaign({operation:'add_session',campaign:1,date:'2026-12-'+String(i+1).padStart(2,'0'),title:'Session '+i,notes:'The party explored a forest. '.repeat(30)});
 campaign({operation:'set_prep',campaign:1,agenda:'Secret door',brief:'Meet at the inn'});
 campaign({operation:'add_prep_task',campaign:1,title:'Draw map'});
 const id=c.campaigns.campaigns[0].prep.tasks[0].id;
 const inputs=[
  ['roll',wire({action:'roll',sides:20,count:1,bonus:3,mode:'normal',entropy:[19]}),50000],
  ['campaign',wire({action:'collection',collection:c,change:{operation:'campaign',change:{operation:'toggle_prep_task',campaign:1,id,done:true}}}),1000],
 ];
 const out={path,bytes:bytes.length,workloads:{}};
 for(const [name,input,count] of inputs){
  const digest=createHash('sha256').update(run(input)).digest('hex');
  for(let i=0;i<100;i++)run(input);
  const times=[];for(let trial=0;trial<3;trial++){const t=performance.now();let n=0;for(let i=0;i<count;i++)n+=run(input).length;times.push(+(performance.now()-t).toFixed(2));if(n===0)throw Error('Empty output');}
  out.workloads[name]={count,input_bytes:input.length,digest,ms:times};
 }
 console.log(JSON.stringify(out));return out;
}
let prior;
for(const path of process.argv.slice(2)){const cur=await load(path);if(prior)for(const key of Object.keys(prior.workloads))if(cur.workloads[key].digest!==prior.workloads[key].digest)throw Error('Result mismatch: '+key);prior=cur;}
