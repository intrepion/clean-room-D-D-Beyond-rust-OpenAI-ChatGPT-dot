import test from 'node:test';
import assert from 'node:assert/strict';
import {rollSelectedTargets,legendaryLairLimit} from '../src/lib/monster-tactics.mjs';
test('rolls once per distinct selected roster target; empty selection is one unassigned roll',()=>{
 let calls=0;
 const roll=()=>({total:++calls,dice:[calls]});
 const one={id:2,name:'First'},two={id:3,name:'Second'};
 assert.deepEqual(rollSelectedTargets(1,[one,two],roll),[
  {target:one,roll:{total:1,dice:[1]}},
  {target:two,roll:{total:2,dice:[2]}}
 ]);
 assert.deepEqual(rollSelectedTargets(1,[],roll),[{target:null,roll:{total:3,dice:[3]}}]);
 assert.equal(calls,3);
 assert.equal(rollSelectedTargets(1,Array.from({length:10},(_,i)=>({id:i+2,name:'Target '+i})),roll).length,10);
});
test('reject invalid selections before making any rolls',()=>{
 let calls=0;
 const roll=()=>{calls++;return {total:1,dice:[1]}};
 const target={id:2,name:'First'};
 for(const targets of [
  Array.from({length:11},(_,i)=>({id:i+2,name:'Target '+i})),
  [target,target],[target,{id:1,name:'Source'}],[target,{id:0,name:'Invalid'}],
  [target,{id:2.5,name:'Fraction'}],[target,{id:2**54,name:'Unsafe'}],
  [target,{id:3,name:''}]
 ])assert.throws(()=>rollSelectedTargets(1,targets,roll),/Invalid monster roll targets/);
 assert.equal(calls,0);
});
test('read only an exact documented legendary lair variant matching the existing base',()=>{
 for(const [stats,base,result] of [
  ['AC 17\nLegendary Action Uses: 3 (4 in Lair). Immediately after',3,4],
  ['Legendary Action Uses: 3. Immediately after',3,null],
  ['Legendary Action Uses: 3 (4 in Lair).',2,null],
  ['Legendary Action Uses: 3 (2 in Lair).',3,null],
  ['Legendary Action Uses: 3 (3 in Lair).',3,null],
  ['Legendary Action Uses: 3 (100 in Lair).',3,null],
  ['Other action: 3 (4 in Lair).',3,null]
 ])assert.equal(legendaryLairLimit(stats,base),result);
});
