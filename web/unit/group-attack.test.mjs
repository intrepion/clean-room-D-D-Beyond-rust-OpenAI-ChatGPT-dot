import test from 'node:test';
import assert from 'node:assert/strict';
import {groupAttackReview,groupAttackDamagePlan,groupAttackJournalPlan} from '../src/lib/group-attack.mjs';
const enc=()=>({id:1,turn:2,participants:[{id:1,name:'Guard',ac:15,hp:10},{id:2,name:'Guard',ac:15,hp:9},{id:3,name:'Other',ac:10,hp:8},{id:4,name:'Mote',ac:12,hp:7}]});
const t=(id,bonus='0',ac='15',mode='normal')=>({id,bonus,ac,mode});
test('ordinary attacks keep exact natural dice and classify boundary, advantage, disadvantage and critical',()=>{
 const e=enc(),before=structuredClone(e),targets=[t(1,'100'),t(2,'-100'),t(3,'2','15','advantage'),t(4,'1','15','disadvantage')],values=[{dice:[1],total:101},{dice:[20],total:-80},{dice:[7,13],total:15},{dice:[13,20],total:14}],calls=[];
 let r;assert.doesNotThrow(()=>{r=groupAttackReview(1,e,targets,(cmd,n)=>{calls.push([cmd,n]);return values[calls.length-1]})});
 assert.deepEqual(r.rows.map(p=>[p.id,p.name,p.natural,p.total,p.outcome]),[[1,'Guard',1,101,'miss'],[2,'Guard',20,-80,'critical'],[3,'Other',13,15,'hit'],[4,'Mote',13,14,'miss']]);
 assert.deepEqual(calls.map(([cmd,n])=>[cmd.action,cmd.sides,cmd.count,cmd.bonus,cmd.mode,n]),[['roll',20,1,100,'normal',1],['roll',20,1,-100,'normal',1],['roll',20,1,2,'advantage',2],['roll',20,1,1,'disadvantage',2]]);
 assert.deepEqual(e,before);e.participants[0].hp=9;assert.notEqual(groupAttackReview(1,e,targets,(cmd,n)=>({dice:Array(n).fill(10),total:10+cmd.bonus})).signature,r.signature);
});
test('invalid targets, AC, modifier, mode or native output cannot create a review',()=>{
 const e=enc(),valid=[t(1)],r=()=>({dice:[15],total:15});let calls=0;
 const trial=(targets=valid,encounter=e,roll=()=>{calls++;return r()})=>groupAttackReview(1,encounter,targets,roll);
 for(const args of [[[]],[valid,null],[valid,{...e,completion:{}}]])assert.throws(()=>trial(...args),/Choose/);
 const mob={id:1,participants:Array.from({length:11},(_,i)=>({id:i+1,name:'Mote'}))};assert.throws(()=>trial(mob.participants.map(p=>t(p.id)),mob),/1–10/);
 assert.throws(()=>trial([t(1),t(1)]),/distinct/);
 for(const target of [t(99),t(2,''),t(2,'0',''),t(2,'1.5'),t(2,'-101'),t(2,'101'),t(2,'0','1.5'),t(2,'0','0'),t(2,'0','41'),t(2,'0','15','maybe')])assert.throws(()=>trial([t(1),target]),/existing target/);
 assert.equal(calls,0);
 for(const v of [null,{dice:null,total:1},{dice:[],total:1},{dice:[0],total:0},{dice:[21],total:21},{dice:[1.5],total:1.5},{dice:[15],total:14}])assert.throws(()=>trial(valid,e,()=>v),/roll unavailable/);
});

test('attack handoff copies exact reviewed hits and critical flags, excludes misses and rejects stale reviews',()=>{
 const e=enc(),selected=[t(1,'100'),t(2,'-100'),t(3,'2','15','advantage'),t(4,'1','15','disadvantage')],values=[{dice:[1],total:101},{dice:[20],total:-80},{dice:[7,13],total:15},{dice:[13,20],total:14}];let calls=0;
 const review=groupAttackReview(1,e,selected,()=>values[calls++]),before=structuredClone(review);
 const plan=(r=review,c=1,encounter=e,targets=selected)=>groupAttackDamagePlan(r,c,encounter,targets);
 assert.deepEqual(plan(),[{id:2,outcome:'full',critical:true},{id:3,outcome:'full',critical:false}]);
 for(const args of [[null],[review,2],[review,1,null],[review,1,{...e,completion:{}}],[review,1,{...e,turn:4}],[review,1,e,[selected[1]]]])assert.equal(plan(...args),null);
 const misses=groupAttackReview(1,e,[t(1,'0','15')],()=>({dice:[1],total:1}));assert.equal(plan(misses,1,e,[t(1,'0','15')]),null);
 assert.deepEqual(review,before);assert.equal(calls,4);
});

test('private attack timeline entry includes misses, kept dice, AC and exact IDs, no damage',()=>{
 const e={...enc(),round:3},selected=[t(1,'100'),t(2,'-100'),t(3,'2','15','advantage')],values=[{dice:[1],total:101},{dice:[20],total:-80},{dice:[7,13],total:15}];let calls=0;
 const review=groupAttackReview(1,e,selected,()=>values[calls++]),session={id:12,events:[]},before=structuredClone(review);
 const plan=(r=review,c=1,encounter=e,targets=selected,s=session)=>groupAttackJournalPlan(r,c,encounter,targets,s);
 assert.deepEqual(plan(),{operation:'set_event',campaign:1,session:12,id:null,profile:{title:'Group attack review',world_time:'Round 3',notes:'Guard (#1) · normal [1] kept 1 +100 = 101 · miss vs AC 15\nGuard (#2) · normal [20] kept 20 -100 = -80 · critical vs AC 15\nOther (#3) · advantage [7, 13] kept 13 +2 = 15 · hit vs AC 15',quest:null,encounter:1}});
 assert.equal(plan(null),null);assert.equal(plan(review,2),null);assert.equal(plan(review,1,{...e,round:4}),null);assert.equal(plan(review,1,e,selected,null),null);assert.equal(plan(review,1,e,selected,{id:12,events:Array(20).fill({})}),null);assert.equal(plan({...review,rows:[{...review.rows[0],name:'🐚'.repeat(512)}]}),null);
 assert.equal(plan(review,1,e,selected,{id:13}).session,13);assert.deepEqual(review,before);assert.equal(calls,3);assert.deepEqual(session,{id:12,events:[]});
});
