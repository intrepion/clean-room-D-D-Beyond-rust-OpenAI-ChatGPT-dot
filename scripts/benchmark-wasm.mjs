// Deterministic release WASM comparison in Node; no browser/network/storage variance.
import {readFile} from 'node:fs/promises';
import {encodeCommand} from '../web/src/lib/command-transport.mjs';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
const enc=new TextEncoder(),dec=new TextDecoder();
const tagged=process.argv.includes('--tagged'),transient=process.argv.includes('--transient'),paths=process.argv.slice(2).filter(x=>x!=='--tagged'&&x!=='--transient');
if(!paths.length)throw Error('Usage: node scripts/benchmark-wasm.mjs [--tagged] [--transient] engine.wasm [other.wasm ...]');
async function load(path){
 const bytes=await readFile(path);const {instance:{exports:e}}=await WebAssembly.instantiate(bytes);
 function run(input){const p=e.wl_input(input.length);if(!p)throw Error('Oversized input');new Uint8Array(e.memory.buffer,p,input.length).set(input);const out=e.wl_execute();return new Uint8Array(e.memory.buffer,out,e.wl_output_len());}
 const wire=x=>enc.encode(JSON.stringify([2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18].includes(e.wl_transport_version?.())?encodeCommand(x,e.wl_transport_version()):x));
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
 if(tagged){
  let ch=command({action:'progression',character:c.characters[0].character,progression:{level:4,experience:0}}).sheet.character;
  ch=command({action:'advancement',character:ch,change:{operation:'select',level:4,choice:{kind:'alert'}}}).sheet.character;
  ch=command({action:'add_item',character:ch,item:{name:'Lantern',quantity:1,weight_hundredths:100,charges:{maximum:3,remaining:2}}}).sheet.character;
  ch=command({action:'combat',character:ch,change:{operation:'add_attack',attack:{weapon:0,dexterity:false,versatile:false,training_override:null,magic_bonus:0}}}).sheet.character;
  ch=command({action:'combat',character:ch,change:{operation:'add_feature',resource:{name:'Fixture charge',maximum:2,remaining:1,recharge:'short_rest'}}}).sheet.character;
  ch=command({action:'combat',character:ch,change:{operation:'add_modifier',modifier:{source:'Fixture ward',target:'armor_class',bonus:1}}}).sheet.character;
  ch.biography={personality:'Curious',ideals:'Fairness',bonds:'Crew',flaws:'Impulsive',backstory:'River traveler'};
  change({operation:'replace',id:c.characters[0].id,character:ch});
  campaign({operation:'set_dm_pins',campaign:1,pins:[{kind:'note',title:'Route',body:'Meet at dawn'},{kind:'rule',key:'ability-check'},{kind:'roll',title:'Watch',sides:20,count:1,bonus:0,mode:'normal'}]});
  for(let i=0;i<12;i++)change({operation:'library',change:{operation:'add',name:'Example '+i,description:'Original table notes',data:{kind:'creature',ac:12,hp:10,initiative:1}}});
  change({operation:'library',change:{operation:'bookmark',key:{kind:'spell',name:'Fire Bolt'},enabled:true}});
  const creatureDetails={size:'Medium',creature_type:'Construct',speed:30,abilities:[12,14,13,10,11,9],actions:[{name:'Pulse',effect:'Original fixture action.',attack_bonus:4,save:{ability:1,dc:12},damage:{sides:6,count:1,bonus:2},recharge_min:5}]};
  change({operation:'library',change:{operation:'add',name:'Original fixture guardian',description:'Original notes',data:{kind:'creature',ac:12,hp:10,initiative:0,details:creatureDetails}}});
  change({operation:'library',change:{operation:'add',name:'Original light',description:'Original notes',data:{kind:'spell',level:1,school:'Evocation',ritual:false,concentration:false,details:{casting_time:'Action',range:'Touch',duration:'One minute',components:'V'}}}});
  change({operation:'library',change:{operation:'add',name:'Original charm',description:'Original notes',data:{kind:'item',weight_quarters:1,cost_cp:2,details:{category:'Trinket',requires_attunement:false}}}});

  campaign({operation:'set_world_entry',campaign:1,id:null,profile:{kind:'location',name:'Old bridge',notes:'Foggy',related:null,relationship:''}});
  campaign({operation:'set_npc',campaign:1,id:null,profile:{name:'Keeper',role:'Guide',location:'Old bridge',attitude:'friendly',notes:'Private clue',party_member:null}});
  campaign({operation:'set_quest',campaign:1,id:null,profile:{name:'Reach the shore',notes:'Clue',reward:'Passage',status:'open'}});
  campaign({operation:'set_companion',campaign:1,id:null,profile:{name:'Mote',owner:null,summoned:false,ac:12,max_hp:9,initiative:1,creature:null,notes:''}});
  const session=c.campaigns.campaigns[0].sessions[0].id;
  campaign({operation:'set_handout',campaign:1,session,id:null,profile:{title:'Ticket',body:'Ferry passage',private_notes:'A clue'}});
  campaign({operation:'set_scene',campaign:1,session,id:null,profile:{title:'Ferry',minutes:20,notes:'Private beat',encounter:null}});
  campaign({operation:'set_event',campaign:1,session,id:null,profile:{title:'Board',world_time:'Dawn',notes:'Private event',quest:null,encounter:null}});
  const quest=c.campaigns.campaigns[0].quests[0].id;
  campaign({operation:'set_objective',campaign:1,quest,id:null,title:'Find the ferry',done:false});
  campaign({operation:'set_player_recap',campaign:1,session,text:'Public recap'});
  campaign({operation:'set_player_journal',campaign:1,session,character:1,notes:'Private journal'});
  campaign({operation:'acknowledge_player_recap',campaign:1,session,character:1,revision:1});
  campaign({operation:'add_encounter',campaign:1,name:'Completed encounter'});
  const encounter=c.campaigns.campaigns[0].encounters[0].id;
  campaign({operation:'finish_encounter',campaign:1,encounter,notes:'Safely crossed'});
  change({operation:'grant_reward',grant:{campaign:1,expected_id:c.campaigns.next_id,title:'Crossing reward',loot:'Original notes',recipients:[1],xp:15,coins:[0,0,0,2,0]}});
  campaign({operation:'add_encounter',campaign:1,name:'Active codec encounter'});
  const active=c.campaigns.campaigns[0].encounters.find(e=>e.name==='Active codec encounter').id;
  campaign({operation:'add_participant',campaign:1,encounter:active,name:'Fixture guard',ac:12,max_hp:10,hp:5,initiative:10,source:'Manual'});
  campaign({operation:'add_participant',campaign:1,encounter:active,name:'Typed fixture guardian',ac:12,max_hp:10,hp:10,initiative:0,source:'Homebrew snapshot',homebrew_snapshot:{name:'Original fixture guardian',description:'Original notes',details:creatureDetails}});

  const pid=c.campaigns.campaigns[0].encounters.find(e=>e.id===active).participants[0].id;
  change({operation:'campaign_timed',timestamp_ms:123456,change:{operation:'vitality',campaign:1,encounter:active,id:pid,change:{operation:'temporary_hp',amount:2}}});
  campaign({operation:'add_map',campaign:1,name:'Codec layers',width:6,height:6,feet:5,layout:''});
  const mid=c.campaigns.campaigns[0].maps[0].id;
  campaign({operation:'set_map_overlay',campaign:1,map:mid,x:2,y:2,obstacle:true,elevation:3});



 }
 const id=c.campaigns.campaigns[0].prep.tasks[0].id;
 const inputs=[
  ['roll',wire({action:'roll',sides:20,count:1,bonus:3,mode:'normal',entropy:[19]}),50000],
  ['campaign',wire({action:'collection',collection:c,change:{operation:'campaign',change:{operation:'toggle_prep_task',campaign:1,id,done:true}}}),1000],
 ];
 if(transient){
  campaign({operation:'add_encounter',campaign:1,name:'Transient HP fixture'});
  const enc=c.campaigns.campaigns[0].encounters.find(e=>e.name==='Transient HP fixture').id;
  const ch=c.characters[0],member=c.campaigns.campaigns[0].party.find(p=>p.character_id===ch.id);
  const max=command({action:'inspect',character:ch.character}).sheet.derived.max_hp;
  campaign({operation:'add_participant',campaign:1,encounter:enc,name:ch.character.name,ac:12,max_hp:max,hp:ch.character.hp-1,initiative:10,source:'Character snapshot'});
  const encounter=c.campaigns.campaigns[0].encounters.find(e=>e.id===enc),participant=encounter.participants[0];
  const fixtures=[
   ['journey',{action:'travel',journey:{pace:'normal',unit:'hour',amount:2,terrain:'forest',road:false,arctic_gear:false,slower_traveler:false,travelers:[0,0,3,0,0,0]}},10000],
   ['reward',{action:'collection',collection:c,change:{operation:'grant_reward',grant:{campaign:1,expected_id:c.campaigns.next_id,title:'Transient codec reward',loot:'Original fixture',recipients:[ch.id],xp:1,coins:[0,0,0,1,0]}}},500],
   ['snapshot_hp',{action:'collection',collection:c,change:{operation:'reconcile_snapshot_hp',review:{campaign:1,encounter:enc,participant:participant.id,member:member.id,character:ch.id,round:encounter.round,turn:encounter.turn,snapshot_hp:participant.hp,sheet_hp:ch.character.hp,maximum:max}}},500],
  ];
  for(const [name,request,count] of fixtures){command(request);inputs.push([name,wire(request),count]);}
 }
 const out={path,bytes:bytes.length,workloads:{}};
 if(tagged){
  const request={action:'collection',collection:c,change:{operation:'campaign',change:{operation:'toggle_prep_task',campaign:1,id,done:true}}};
  const ms=[];for(let trial=0;trial<3;trial++){const start=performance.now();let n=0;for(let i=0;i<1000;i++)n+=wire(request).length;ms.push(+(performance.now()-start).toFixed(2));if(!n)throw Error('Empty input');}
  out.encoding={count:1000,ms};
 }

 for(const [name,input,count] of inputs){
  const digest=createHash('sha256').update(run(input)).digest('hex');
  for(let i=0;i<100;i++)run(input);
  const times=[];for(let trial=0;trial<3;trial++){const t=performance.now();let n=0;for(let i=0;i<count;i++)n+=run(input).length;times.push(+(performance.now()-t).toFixed(2));if(n===0)throw Error('Empty output');}
  out.workloads[name]={count,input_bytes:input.length,digest,ms:times};
 }
 console.log(JSON.stringify(out));return out;
}
let prior;
for(const path of paths){const cur=await load(path);if(prior)for(const key of Object.keys(prior.workloads))if(cur.workloads[key].digest!==prior.workloads[key].digest)throw Error('Result mismatch: '+key);prior=cur;}
