import test from 'node:test';
import assert from 'node:assert/strict';
import {turnReview,matchesTurnReview} from '../src/lib/turn-review.mjs';
const effect=(name,source,targets,rounds,active=true,concentration=false)=>({profile:{name,source,targets,rounds,active,concentration}});
const encounter=()=>({id:8,round:2,turn:3,participants:[{id:3,name:'Mira',hp:8,max_hp:10,vitality:{temporary_hp:2},economy:{action:true,bonus:false,reaction:true,movement_limit:30,movement_used:10},conditions:[['poisoned',2]],resources:[['Ward',1]],concentration:'Ward'},{id:4,name:'Mira',hp:9,max_hp:9}],spell_effects:[effect('Ward',3,[4],2,true,true),effect('Slow',4,[3],0),effect('Both',3,[3],1),effect('Expired',3,[4],0,false),effect('Other',4,[4],3)]});
test('current and following identity, tracked flags, and relevant live reminders, no effects applied',()=>{
 const e=encounter(),before=structuredClone(e),review=turnReview(1,e);
 assert.deepEqual(review.current,{id:3,name:'Mira',hp:8,maxHp:10,tempHp:2});assert.deepEqual(review.next,{id:4,name:'Mira'});assert.equal(review.nextRound,2);
 assert.deepEqual(review.economy,{action:true,bonus:false,reaction:true,remaining:20});assert.deepEqual(review.conditions,[['poisoned',2]]);assert.deepEqual(review.resources,[['Ward',1]]);assert.equal(review.concentration,'Ward');
 assert.deepEqual(review.effects,[{name:'Ward',source:true,target:false,rounds:2,concentration:true},{name:'Slow',source:false,target:true,rounds:0,concentration:false},{name:'Both',source:true,target:true,rounds:1,concentration:false}]);assert.deepEqual(e,before);
 assert.equal(matchesTurnReview(review,1,e),true);assert.equal(matchesTurnReview(review,2,e),false);
 for(const mutate of [x=>x.turn=4,x=>x.round=3,x=>x.participants[0].economy.movement_used=11,x=>x.participants[1].hp=8,x=>x.spell_effects[0].profile.rounds=1]){const g=structuredClone(e);mutate(g);assert.equal(matchesTurnReview(review,1,g),false)}
});
test('wraps exact native round including a single participant and saturation; missing optional bookkeeping stays absent',()=>{
 const e=encounter();e.turn=4;delete e.spell_effects;
 const r=turnReview(1,e);assert.deepEqual(r.next,{id:3,name:'Mira'});assert.equal(r.nextRound,3);assert.equal(r.current.tempHp,0);assert.equal(r.economy,null);assert.deepEqual(r.conditions,[]);assert.deepEqual(r.resources,[]);assert.equal(r.concentration,null);assert.deepEqual(r.effects,[]);
 e.participants.shift();e.round=4294967295;const solo=turnReview(1,e);assert.equal(solo.next.id,4);assert.equal(solo.nextRound,4294967295);
});
test('unstarted, invalid or finished encounters never yield a valid review',()=>{
 const e=encounter(),review=turnReview(1,e);
 assert.equal(turnReview(1,null),null);assert.equal(matchesTurnReview(null,1,e),false);
 for(const patch of [{completion:{}},{turn:null},{turn:99},{participants:[]}]){const x={...e,...patch};assert.equal(turnReview(1,x),null);assert.equal(matchesTurnReview(review,1,x),false)}
});
