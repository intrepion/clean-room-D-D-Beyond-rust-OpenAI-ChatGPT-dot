import test from 'node:test';
import assert from 'node:assert/strict';
import {encounterStatusReview,encounterStatusExport} from '../src/lib/encounter-summary.mjs';
const sample=()=>({id:2,name:'Bridge',round:3,turn:4,participants:[
 {id:4,name:'Guard',initiative:20,ac:14,hp:5,max_hp:10,vitality:{temporary_hp:2},death_saves:true,conditions:[['poisoned',2],['prone',0]],concentration:'Ward',resources:[['Bite',2]],economy:{action:true,bonus:false,reaction:true,movement_used:10,movement_limit:30}},
 {id:5,name:'Guard',initiative:10,ac:12,hp:0,max_hp:7,vitality:{dead:true,failures:3},death_saves:true,economy:{action:false,bonus:true,reaction:false,movement_used:0,movement_limit:30}},
 {id:6,name:'Mote',initiative:5,ac:10,hp:0,max_hp:5,vitality:{stable:true}},
 {id:7,name:'Other',initiative:1,ac:10,hp:5,max_hp:5}
],spell_effects:[{profile:{name:'Ward',rounds:0,source:4,targets:[4,5],active:true,concentration:true}},{profile:{name:'Light',rounds:2,source:null,targets:[7],active:true}},{profile:{name:'Expired',rounds:0,source:null,targets:[6],active:false}}]});
test('private current report includes exact identities, turn and bounded current reminders, not historical or unrelated records',()=>{
 const e=sample(),before=structuredClone(e),review=encounterStatusReview(1,e);
 assert.match(review.text,/PRIVATE GM/);assert.match(review.text,/Round 3 · Turn: Guard \(#4\)/);assert.match(review.text,/▶ Guard \(#4\) · Initiative 20 · AC 14 · 5\/10 HP · 2 temporary/);
 assert.match(review.text,/• Guard \(#5\).*dead.*3 failure/);assert.match(review.text,/Mote \(#6\).*stable.*not tracked/);assert.match(review.text,/Other \(#7\).*0 temporary/);
 assert.match(review.text,/poisoned \(2 rounds\), prone \(until removed\)/);assert.match(review.text,/Concentration: Ward/);assert.match(review.text,/Resources: Bite 2/);assert.match(review.text,/Action available · Bonus spent · Reaction available · Movement 10\/30 ft/);assert.match(review.text,/Action spent · Bonus available · Reaction spent · Movement 0\/30 ft/);
 assert.match(review.text,/Ward · until removed · source #4 · targets #4, #5 · concentration/);assert.match(review.text,/Light · 2 rounds · targets #7/);assert.doesNotMatch(review.text,/Expired/);
 assert.equal(encounterStatusExport(review,1,e),review.text);assert.deepEqual(e,before);
 const pending={...e,turn:null,completion:{notes:'Private outcome'},spell_effects:[]};const done=encounterStatusReview(1,pending);assert.match(done.text,/Completed: Private outcome/);assert.match(done.text,/No turn recorded/);assert.doesNotMatch(done.text,/Active effect reminders/);const finished=encounterStatusReview(1,{...pending,turn:4});assert.match(finished.text,/Last turn: Guard/);assert.doesNotMatch(finished.text,/▶/);
 assert.equal(encounterStatusExport(review,1,pending),null);assert.equal(encounterStatusExport(review,2,e),null);assert.equal(encounterStatusExport(null,1,e),null);assert.equal(encounterStatusExport(review,1,null),null);assert.equal(encounterStatusReview(1,null),null);
 const empty=encounterStatusReview(1,{...e,participants:[],spell_effects:undefined});assert.match(empty.text,/Not started/);
});
