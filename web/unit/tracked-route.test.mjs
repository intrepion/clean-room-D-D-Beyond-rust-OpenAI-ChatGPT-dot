import test from 'node:test';
import assert from 'node:assert/strict';
import {trackedMove,reverseMove,matchesTrackedMove} from '../src/lib/tracked-route.mjs';
const fixture=()=>({
 map:{id:5,encounter:2},token:{id:6,x:0,y:0,participant:3},
 encounter:{id:2,round:1,turn:3,participants:[{id:3,economy:{action:true,bonus:false,reaction:true,movement_limit:30,movement_used:5}}]},waypoints:[{x:1,y:1},{x:2,y:2}]
});
const make=(f,cost='15')=>trackedMove(1,f.map,f.token,f.encounter,f.waypoints,cost);
test('explicit cost constructs exact atomic command and paired reverse without mutation',()=>{
 const f=fixture(),before=structuredClone(f),m=make(f);
 assert.deepEqual(m,{operation:'set_tracked_map_position',campaign:1,map:5,id:6,encounter:2,participant:3,from:[0,0],to:[2,2],expected:f.encounter.participants[0].economy,movement_used:20,round:1,turn:3});
 assert.deepEqual(reverseMove(m),{...m,from:[2,2],to:[0,0],expected:{...m.expected,movement_used:20},movement_used:5});
 assert.deepEqual(f,before);assert.equal(make(f,'0').movement_used,5);const full=make(f,'25');assert.ok(full);assert.equal(full.movement_used,30);
 f.waypoints=[{x:0,y:0}];assert.equal(make(f,'0'),null);assert.equal(make(f,'5').movement_used,10);
});
test('invalid or absent tracker, route and manual costs are not a command',()=>{
 const f=fixture();
 for(const cost of ['', '-1','26','0.5','NaN','Infinity'])assert.equal(make(f,cost),null);
 f.waypoints=[];assert.equal(make(f),null);
 for(const mutate of [x=>x.token=null,x=>x.encounter=null,x=>x.encounter.completion={},x=>x.map.encounter=99,x=>x.token.participant=99,x=>delete x.encounter.participants[0].economy]){
  const g=fixture();mutate(g);assert.equal(make(g),null);
 }
});
test('exact identity, origin and entire action economy must match for a paired reversal',()=>{
 const f=fixture(),m=make(f),reverse=reverseMove(m);
 const match=(g,x=reverse,campaign=1)=>matchesTrackedMove(x,campaign,g.map,g.token,g.encounter);
 assert.equal(match(f,m),true);assert.equal(match(f),false);assert.equal(match(f,null),false);
 f.token.x=2;f.token.y=2;f.encounter.participants[0].economy.movement_used=20;
 assert.equal(match(f),true);assert.equal(match(f,reverse,9),false);
 for(const mutate of [x=>x.map.id=99,x=>x.token.id=99,x=>{x.map.encounter=9;x.encounter.id=9},x=>{x.token.participant=9;x.encounter.participants[0].id=9},x=>x.encounter.round=2,x=>x.encounter.turn=4,x=>x.token.x=1,x=>x.token.y=1,x=>x.encounter.participants[0].economy.reaction=false,x=>x.encounter.completion={}]) {
  const g=structuredClone(f);mutate(g);assert.equal(match(g),false);
 }
});
