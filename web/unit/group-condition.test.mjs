import test from 'node:test';
import assert from 'node:assert/strict';
import {groupConditionPreview} from '../src/lib/group-condition.mjs';
const fixture=()=>({id:1,round:1,turn:3,participants:[{id:3,name:'Guard',conditions:[['prone',0],['poisoned',2]],hp:8},{id:4,name:'Guard',conditions:[['prone',0]],hp:7},{id:5,name:'Other',hp:5}]});
test('exact distinct target identities, indefinite, replacement and removal',()=>{
 const e=fixture(),before=structuredClone(e);
 const preview=groupConditionPreview(2,e,[3,4,5],'poisoned',false,'3');
 assert.deepEqual(preview.changes,[{id:3,name:'Guard',before:2,after:3},{id:4,name:'Guard',before:null,after:3},{id:5,name:'Other',before:null,after:3}]);assert.deepEqual(e,before);
 assert.deepEqual(groupConditionPreview(2,e,[3,4],'prone',true,'bad').changes,[{id:3,name:'Guard',before:0,after:null},{id:4,name:'Guard',before:0,after:null}]);
 assert.equal(groupConditionPreview(2,e,[5],'prone',false,'0').rounds,0);
 assert.equal(groupConditionPreview(2,e,[3],'prone',false,'99').rounds,99);
 assert.notEqual(groupConditionPreview(3,e,[3,4,5],'poisoned',false,'3').signature,preview.signature);
 e.participants[0].hp=6;assert.notEqual(groupConditionPreview(2,e,[3,4,5],'poisoned',false,'3').signature,preview.signature);
});
test('reject invalid selected IDs, duration, absent/finished encounter or missing condition',()=>{
 const e=fixture(),call=(ids,rounds='1',condition='poisoned',enc=e)=>groupConditionPreview(1,enc,ids,condition,false,rounds);
 for(const ids of [[],[3,3],[3,99],Array.from({length:31},(_,i)=>i)])assert.equal(call(ids),null);
 for(const rounds of ['', '1.5','-1','100','NaN'])assert.equal(call([3],rounds),null);
 assert.equal(call([3],'1',''),null);assert.equal(call([3],'1','prone',null),null);assert.equal(call([3],'1','prone',{...e,completion:{}}),null);
 const mob={id:1,participants:Array.from({length:30},(_,i)=>({id:i+1,name:'Mote'}))};const r=call(mob.participants.map(p=>p.id),'99','prone',mob);assert.ok(r);assert.equal(r.changes.length,30);
});
