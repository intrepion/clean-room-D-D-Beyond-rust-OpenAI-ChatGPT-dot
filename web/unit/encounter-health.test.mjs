import test from 'node:test';
import assert from 'node:assert/strict';
import {encounterHealthReview,snapshotHpPlan,snapshotHpReceipt,snapshotHpUndoPlan} from '../src/lib/encounter-health.mjs';
const ledger=()=>({campaigns:{campaigns:[{id:1,party:[{id:10,name:'Twin',character_id:1},{id:11,name:'Twin',character_id:2},{id:12,name:'Guest',character_id:null},{id:13,name:'Missing',character_id:9}],encounters:[{id:3,participants:[{id:4,name:'Twin',source:'Character snapshot',hp:5,max_hp:10,vitality:{temporary_hp:2},death_saves:true},{id:5,name:'Twin',source:'Character snapshot',hp:10,max_hp:10,death_saves:true},{id:6,name:'Twin',source:'Manual',hp:10,max_hp:10}]}]}]},characters:[{id:1,character:{name:'Twin',hp:10,combat:{}}},{id:2,character:{name:'Twin',hp:5,combat:{temporary_hp:4,successes:1,failures:1,stable:true,dead:false}}}]});
test('explicit same-name IDs compare encounter and live character health without mutating either',()=>{
 const c=ledger(),before=structuredClone(c),calls=[];
 const r=encounterHealthReview(c,1,3,4,11,ch=>{calls.push(ch);return 12});
 assert.equal(r.participant.id,4);assert.equal(r.character.member,11);assert.equal(r.character.id,2);assert.equal(r.different,true);
 assert.deepEqual(r.participant.health,{hp:5,max:10,temporary:2,successes:0,failures:0,stable:false,dead:false,tracking:true});
 assert.deepEqual(r.character.health,{hp:5,max:12,temporary:4,successes:1,failures:1,stable:true,dead:false,tracking:true});
 assert.deepEqual(c,before);assert.deepEqual(calls,[c.characters[1].character]);
 const equal=encounterHealthReview(c,1,3,5,10,()=>10);assert.equal(equal.different,false);
 c.characters[1].character.hp=4;assert.notEqual(encounterHealthReview(c,1,3,4,11,()=>12).signature,r.signature);
 c.campaigns.campaigns[0].encounters[0].participants[1].death_saves=false;
 assert.equal(encounterHealthReview(c,1,3,5,10,()=>10).different,true);
});
test('missing campaign, encounter, snapshot, roster link or character reject before native derive',()=>{
 const c=ledger();let calls=0;const derive=()=>{calls++;return 10};
 for(const [campaign,enc,participant,member] of [[2,3,4,10],[1,99,4,10],[1,3,99,10],[1,3,6,10],[1,3,4,99],[1,3,4,12],[1,3,4,13]])assert.equal(encounterHealthReview(c,campaign,enc,participant,member,derive),null);
 assert.equal(calls,0);
 for(const max of [null,0,2,10.5])assert.throws(()=>encounterHealthReview(c,1,3,4,10,()=>max),/maximum HP unavailable/);
 const empty=structuredClone(c);delete empty.campaigns.campaigns[0].party;assert.equal(encounterHealthReview(empty,1,3,4,10,derive),null);
 const fallen=structuredClone(c);fallen.characters[0].character.hp=0;fallen.characters[0].character.combat={dead:true};assert.equal(encounterHealthReview(fallen,1,3,5,10,()=>10).character.health.dead,true);
});

test('HP-only correction requires equal maximum, exact fresh review, conscious ordinary health and distinct values',()=>{
 const c=ledger(),e={...c.campaigns.campaigns[0].encounters[0],round:2,turn:4};
 c.campaigns.campaigns[0].encounters[0]=e;c.characters[1].character.hp=8;c.characters[1].character.combat={};e.participants[0].vitality={};
 const r=encounterHealthReview(c,1,3,4,11,()=>10),before=structuredClone(r),plan=(a=r,b=r,enc=e)=>snapshotHpPlan(a,b,1,enc);
 assert.deepEqual(plan(),{campaign:1,encounter:3,participant:4,member:11,character:2,round:2,turn:4,snapshot_hp:5,sheet_hp:8,maximum:10});
 for(const args of [[null],[r,null],[r,r,null],[r,{...r,signature:'stale'}]])assert.equal(plan(...args),null);
 for(const [key,value] of [['hp',0],['max',11],['temporary',1],['successes',1],['failures',1],['stable',true],['dead',true]])for(const side of ['participant','character']){
  const bad=structuredClone(r);bad[side].health[key]=value;assert.equal(plan(bad,bad),null);
 }
 const same=structuredClone(r);same.character.health.hp=same.participant.health.hp;assert.equal(plan(same,same),null);assert.deepEqual(r,before);
});

test('HP-only correction receipt and undo require exact actual current state and positive prior HP',()=>{
 const c=ledger(),e={...c.campaigns.campaigns[0].encounters[0],round:2,turn:4};
 c.campaigns.campaigns[0].encounters[0]=e;c.characters[1].character.hp=8;c.characters[1].character.combat={};e.participants[0].vitality={};
 const before=encounterHealthReview(c,1,3,4,11,()=>10);c.characters[1].character.hp=5;const after=encounterHealthReview(c,1,3,4,11,()=>10);
 const receipt=snapshotHpReceipt(before,after);assert.ok(receipt);assert.equal(receipt.prior,8);
 const plan=(r=receipt,current=after,enc=e)=>snapshotHpUndoPlan(r,current,1,enc);
 assert.deepEqual(plan(),{campaign:1,encounter:3,participant:4,member:11,character:2,round:2,turn:4,snapshot_hp:5,sheet_hp:5,maximum:10,restore_hp:8});
 for(const [a,b] of [[null,after],[before,null],[before,before]])assert.equal(snapshotHpReceipt(a,b),null);
 for(const mutate of [x=>x.participant.id=99,x=>x.character.member=99,x=>x.character.id=99,x=>x.character.health.hp=7,x=>{x.participant.health.hp=4;x.character.health.hp=4},x=>x.character.health.max=11]){
  const modified=structuredClone(after);mutate(modified);assert.equal(snapshotHpReceipt(before,modified),null);
 }
 for(const args of [[null],[receipt,null],[receipt,after,null],[{...receipt,signature:'stale'}],[{...receipt,prior:0}],[{...receipt,prior:11}],[{...receipt,prior:5}],[{...receipt,prior:1.5}]])assert.equal(plan(...args),null);
 const invalid=(side,key,value)=>{const x=structuredClone(after);x[side].health[key]=value;assert.equal(plan(receipt,x),null)};
 invalid('participant','hp',0);invalid('participant','hp',4);invalid('participant','max',11);
 for(const [key,value] of [['temporary',1],['successes',1],['failures',1],['stable',true],['dead',true]])for(const side of ['participant','character'])invalid(side,key,value);
});
