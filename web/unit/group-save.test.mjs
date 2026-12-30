import test from 'node:test';
import assert from 'node:assert/strict';
import {groupSaveReview,saveAbilities,groupSaveDamagePlan,groupSaveConditionPlan,groupSaveJournalPlan} from '../src/lib/group-save.mjs';
const enc=()=>({id:8,turn:3,participants:[{id:3,name:'Guard',hp:8},{id:4,name:'Guard',hp:10},{id:5,name:'Other',hp:0}]});
const target=(id,bonus='0',mode='normal')=>({id,bonus,mode});
test('independent ordinary saves use exact native totals, including natural 1 or 20 without special outcome',()=>{
 const e=enc(),before=structuredClone(e),selected=[target(3,'15'),target(4,'-11'),target(5,'-2','advantage')],calls=[];
 const values=[{dice:[1],total:16},{dice:[20],total:9},{dice:[8,17],total:15}];
 const review=groupSaveReview(1,e,selected,'dexterity','15',(command,count)=>{calls.push({command,count});return values[calls.length-1]});
 assert.deepEqual(calls,[{command:{action:'roll',sides:20,count:1,bonus:15,mode:'normal'},count:1},{command:{action:'roll',sides:20,count:1,bonus:-11,mode:'normal'},count:1},{command:{action:'roll',sides:20,count:1,bonus:-2,mode:'advantage'},count:2}]);
 assert.deepEqual(review.rows.map(r=>[r.id,r.name,r.total,r.succeeded]),[[3,'Guard',16,true],[4,'Guard',9,false],[5,'Other',15,true]]);
 assert.deepEqual(e,before);assert.equal(saveAbilities.length,6);
 const d=groupSaveReview(1,e,[target(3,'0','disadvantage')],'wisdom','1',(_,count)=>{assert.equal(count,2);return {dice:[19,2],total:2}});assert.equal(d.rows[0].succeeded,true);
 e.participants[0].hp=7;assert.notEqual(groupSaveReview(1,e,selected,'dexterity','15',(_,n)=>({dice:Array(n).fill(1),total:1})).signature,review.signature);
});
test('fully validate every selection before any roll; invalid native dice or totals reject the review',()=>{
 const e=enc(),valid=[target(3)],r=()=>({dice:[1],total:1});let calls=0;
 const trial=(targets=valid,ability='strength',dc='15',encounter=e,roll=()=>{calls++;return r()})=>groupSaveReview(1,encounter,targets,ability,dc,roll);
 for(const args of [[[]],[valid,'unknown'],[valid,'strength',''],[valid,'strength','15',null],[valid,'strength','15',{...e,completion:{}}]])assert.throws(()=>trial(...args),/Choose/);
 const mob={id:1,participants:Array.from({length:11},(_,i)=>({id:i+1,name:'Mote'}))};assert.throws(()=>trial(mob.participants.map(p=>target(p.id)),'strength','15',mob),/1–10/);
 for(const dc of ['0','41','1.2','NaN'])assert.throws(()=>trial(valid,'strength',dc),/whole DC/);
 assert.throws(()=>trial([target(3),target(3)]),/distinct/);
 for(const t of [target(99),target(4,''),target(4,'1.5'),target(4,'-101'),target(4,'101'),target(4,'0','maybe')])assert.throws(()=>trial([target(3),t]),/existing target/);
 assert.equal(calls,0);
 for(const value of [null,{dice:[1],total:1.5},{dice:null,total:1},{dice:[],total:1},{dice:[0],total:1},{dice:[21],total:1},{dice:[1.5],total:1}])assert.throws(()=>trial(valid,'strength','15',e,()=>value),/roll unavailable/);
 assert.throws(()=>trial(valid,'strength','15',e,()=>{throw Error('native failure')}),/native failure/);
});
test('save outcome handoff is explicit, exact and does not alter reviewed results',()=>{
 const e=enc(),selected=[target(3),target(4)],values=[{dice:[15],total:15},{dice:[14],total:14}];let calls=0;
 const review=groupSaveReview(1,e,selected,'dexterity','15',()=>values[calls++]),before=structuredClone(review);
 const plan=(a=review,b=1,c=e,d=selected,f='dexterity',g='15',h='half')=>groupSaveDamagePlan(a,b,c,d,f,g,h);
 assert.deepEqual(plan(),[{id:3,outcome:'half'},{id:4,outcome:'full'}]);assert.deepEqual(plan(review,1,e,selected,'dexterity','15','none'),[{id:3,outcome:'none'},{id:4,outcome:'full'}]);
 for(const args of [[null],[review,2],[review,1,null],[review,1,{...e,completion:{}}],[review,1,{...e,turn:4}],[review,1,e,[target(4),target(3)]],[review,1,e,selected,'wisdom'],[review,1,e,selected,'dexterity','16'],[review,1,e,selected,'dexterity','15','full']])assert.equal(plan(...args),null);
 assert.deepEqual(review,before);assert.equal(calls,2);
});

test('condition handoff only copies failed exact IDs, never outcomes or state',()=>{
 const e=enc(),selected=[target(3),target(4),target(5)],values=[{dice:[15],total:15},{dice:[14],total:14},{dice:[1],total:1}];let calls=0;
 const review=groupSaveReview(1,e,selected,'wisdom','15',()=>values[calls++]),before=structuredClone(review);
 const plan=(a=review,b=1,c=e,d=selected,f='wisdom',g='15')=>groupSaveConditionPlan(a,b,c,d,f,g);
 assert.deepEqual(plan(),[4,5]);assert.equal(plan(null),null);assert.equal(plan(review,2),null);assert.equal(plan(review,1,{...e,completion:{}}),null);assert.equal(plan(review,1,{...e,turn:4}),null);assert.equal(plan(review,1,e,[target(3)]),null);assert.equal(plan(review,1,e,selected,'strength'),null);assert.equal(plan(review,1,e,selected,'wisdom','16'),null);
 const all=groupSaveReview(1,e,selected,'wisdom','15',()=>({dice:[20],total:20}));assert.equal(plan(all),null);
 assert.deepEqual(review,before);assert.equal(calls,3);
});

test('private group save timeline record keeps explicit session identity, exact outcomes and bounded notes',()=>{
 const e={...enc(),round:4},selected=[target(3,'0'),target(4,'-2','advantage')],values=[{dice:[15],total:15},{dice:[8,16],total:14}];let calls=0;
 const review=groupSaveReview(1,e,selected,'wisdom','15',()=>values[calls++]),session={id:19,events:[]},before=structuredClone(review);
 const plan=(a=review,b=1,c=e,d=selected,f='wisdom',g='15',h=session)=>groupSaveJournalPlan(a,b,c,d,f,g,h);
 assert.deepEqual(plan(),{operation:'set_event',campaign:1,session:19,id:null,profile:{title:'Group wisdom saves (DC 15)',world_time:'Round 4',notes:'Guard (#3) · normal [15] +0 = 15 · success\nGuard (#4) · advantage [8, 16] -2 = 14 · failure',quest:null,encounter:8}});
 assert.equal(plan(null),null);assert.equal(plan(review,2),null);assert.equal(plan(review,1,{...e,round:5}),null);assert.equal(plan(review,1,e,selected,'wisdom','15',null),null);assert.equal(plan(review,1,e,selected,'wisdom','15',{id:19,events:Array(20).fill({})}),null);
 assert.equal(plan({...review,rows:[{...review.rows[0],name:'🐚'.repeat(512)}]}),null);assert.equal(plan(review,1,e,selected,'wisdom','15',{id:20}).session,20);
 assert.deepEqual(review,before);assert.equal(calls,2);assert.deepEqual(session,{id:19,events:[]});
});
