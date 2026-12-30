import test from 'node:test';
import assert from 'node:assert/strict';
import {encounterHealthReview} from '../src/lib/encounter-health.mjs';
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
