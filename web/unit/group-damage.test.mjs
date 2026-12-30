import test from 'node:test';
import assert from 'node:assert/strict';
import {groupDamagePreview,damageTypes,groupDamageCommand,groupDamageUndo,matchesGroupDamageUndo} from '../src/lib/group-damage.mjs';
const encounter=()=>({id:9,round:1,turn:3,participants:[{id:3,name:'Guard',hp:10},{id:4,name:'Guard',hp:10},{id:5,name:'Other',hp:0,vitality:{dead:true}}]});
const choice=(id,outcome,defenses={})=>({id,outcome,resistant:false,vulnerable:false,immune:false,...defenses});
test('each explicit outcome is floored before a distinct native mitigation request',()=>{
 const e=encounter(),before=structuredClone(e),commands=[];
 const selected=[choice(3,'half',{resistant:true}),choice(4,'full',{vulnerable:true}),choice(5,'none',{immune:true})];
 const r=groupDamagePreview(1,e,selected,'fire','11',c=>{commands.push(c);return [2,22,0][commands.length-1]});
 assert.deepEqual(commands,[{action:'damage_preview',damage_type:'fire',amount:5,resistant:true,vulnerable:false,immune:false},{action:'damage_preview',damage_type:'fire',amount:11,resistant:false,vulnerable:true,immune:false},{action:'damage_preview',damage_type:'fire',amount:0,resistant:false,vulnerable:false,immune:true}]);
 assert.deepEqual(r.rows,[{id:3,name:'Guard',base:11,adjusted:5,amount:2,critical:false,manual:false},{id:4,name:'Guard',base:11,adjusted:11,amount:22,critical:false,manual:false},{id:5,name:'Other',base:11,adjusted:0,amount:0,critical:false,manual:true}]);assert.deepEqual(e,before);
 const large=groupDamagePreview(1,e,[choice(3,'full')],'fire','10000',()=>20000);assert.equal(large.rows[0].manual,true);
 assert.equal(groupDamagePreview(1,e,[choice(3,'full')],'fire','0',()=>0).rows[0].amount,0);
 e.participants[0].hp=8;assert.notEqual(groupDamagePreview(1,e,selected,'fire','11',()=>0).signature,r.signature);
 assert.equal(damageTypes.length,13);
});
test('invalid inputs and failed native previews are rejected without partial result',()=>{
 const e=encounter(),valid=[choice(3,'full')],mitigate=()=>0,check=(targets=valid,type='fire',base='1',enc=e,fn=mitigate)=>groupDamagePreview(1,enc,targets,type,base,fn);
 for(const targets of [[],Array.from({length:11},(_,i)=>choice(i,'full'))])assert.throws(()=>check(targets),/Choose/);
 const mob={id:1,participants:Array.from({length:11},(_,i)=>({id:i+1,name:'Mote'}))};assert.throws(()=>check(mob.participants.map(p=>choice(p.id,'full')),'fire','1',mob),/1–10 targets/);
 assert.throws(()=>check(valid,'unknown'),/Choose/);assert.throws(()=>check(valid,'fire',''),/Choose/);assert.throws(()=>check(valid,'fire','1',null),/Choose/);assert.throws(()=>check(valid,'fire','1',{...e,completion:{}}),/Choose/);
 for(const base of ['-1','10001','1.5','NaN'])assert.throws(()=>check(valid,'fire',base),/whole base/);
 assert.throws(()=>check([choice(3,'full'),choice(3,'half')]),/distinct/);
 assert.throws(()=>check([choice(99,'full')]),/existing target/);assert.throws(()=>check([choice(3,'maybe')]),/explicit outcome/);
 for(const amount of [-1,20001,0.5,undefined])assert.throws(()=>check(valid,'fire','1',e,()=>amount),/unavailable/);
 assert.throws(()=>check(valid,'fire','1',e,()=>{throw Error('Native error')}),/Native error/);
});

test('fresh reviewed damage creates exact native group command without editing health',()=>{
 const e=encounter();e.participants[0].initiative=20;e.participants[1].initiative=10;e.participants[0].vitality={temporary_hp:2};e.participants[0].death_saves=true;e.participants[0].economy={action:true};
 const selected=[choice(3,'half'),{...choice(4,'full'),critical:true}],review=groupDamagePreview(1,e,selected,'fire','5',c=>c.amount);
 const command=groupDamageCommand(review,1,e,selected,'fire','5');assert.ok(command);
 assert.deepEqual(command,{operation:'apply_group_damage',campaign:1,encounter:9,round:1,turn:3,targets:[{expected:{id:3,hp:10,initiative:20,vitality:{temporary_hp:2,successes:0,failures:0,stable:false,dead:false},death_saves:true,economy:{action:true}},amount:2,critical:false},{expected:{id:4,hp:10,initiative:10,vitality:{temporary_hp:0,successes:0,failures:0,stable:false,dead:false},death_saves:null,economy:null},amount:5,critical:true}]});
 const after=structuredClone(e);after.participants[0].vitality.temporary_hp=0;after.participants[1].hp=5;
 assert.equal(groupDamageCommand(null,1,e,selected,'fire','5'),null);assert.equal(groupDamageCommand(review,1,null,selected,'fire','5'),null);assert.equal(groupDamageCommand(review,1,{...e,completion:{}},selected,'fire','5'),null);
 assert.equal(groupDamageCommand(review,1,e,selected,'fire',''),null);assert.equal(groupDamageCommand(review,1,after,selected,'fire','5'),null);
 const tooBig=groupDamagePreview(1,e,[choice(3,'full')],'fire','10000',()=>20000);assert.equal(groupDamageCommand(tooBig,1,e,[choice(3,'full')],'fire','10000'),null);
 const bad=structuredClone(review);bad.rows[0].id=99;assert.equal(groupDamageCommand(bad,1,e,selected,'fire','5'),null);
});

test('paired group reversal contains exact post-state and prior health only, never reapplies damage',()=>{
 const e=encounter();e.participants[0].initiative=20;e.participants[1].initiative=10;e.participants[0].vitality={temporary_hp:2};e.participants[0].death_saves=true;e.participants[0].economy={action:true};
 const selected=[choice(3,'half'),{...choice(4,'full'),critical:true}],review=groupDamagePreview(1,e,selected,'fire','5',c=>c.amount),command=groupDamageCommand(review,1,e,selected,'fire','5');
 assert.ok(command);assert.equal(groupDamageUndo(command,e),null);
 const after=structuredClone(e);after.participants[0].vitality.temporary_hp=0;after.participants[1].hp=5;
 const undo=groupDamageUndo(command,after);assert.ok(undo);assert.equal(undo.operation,'apply_group_damage');assert.equal(undo.targets[0].restore.vitality.temporary_hp,2);assert.equal(undo.targets[1].restore.hp,10);assert.equal(undo.targets[1].expected.hp,5);assert.ok(undo.targets.every(t=>t.amount===0&&!t.critical));assert.equal(matchesGroupDamageUndo(undo,1,after),true);
 for(const modify of [x=>x.id=99,x=>x.round=2,x=>x.turn=4,x=>x.completion={},x=>x.participants.shift(),x=>x.participants[0].economy.action=false,x=>x.participants[1].hp=4]){
  const g=structuredClone(after);modify(g);assert.equal(matchesGroupDamageUndo(undo,1,g),false);
 }
 assert.equal(matchesGroupDamageUndo(undo,2,after),false);assert.equal(matchesGroupDamageUndo(null,1,after),false);assert.equal(matchesGroupDamageUndo(undo,1,null),false);
 for(const modify of [x=>x.id=99,x=>x.round=2,x=>x.turn=4,x=>x.participants.shift()]){const g=structuredClone(after);modify(g);assert.equal(groupDamageUndo(command,g),null)}
 assert.equal(groupDamageUndo(command,null),null);
});

test('optional distinct rolled amounts preserve shared default, explicit zero, mitigation order and stale review rejection',()=>{
 const e=encounter(),before=structuredClone(e),calls=[];
 const selected=[choice(3,'half',{rolled:'11',resistant:true}),choice(4,'full',{rolled:'0'}),choice(5,'none',{rolled:''})];
 const review=groupDamagePreview(1,e,selected,'fire','8',c=>{calls.push(c);return c.resistant?Math.floor(c.amount/2):c.amount});
 assert.deepEqual(review.rows.map(r=>[r.id,r.base,r.adjusted,r.amount]),[[3,11,5,2],[4,0,0,0],[5,8,0,0]]);
 assert.deepEqual(calls.map(c=>c.amount),[5,0,0]);assert.deepEqual(e,before);
 const live=selected.slice(0,2),draft=groupDamagePreview(1,e,live,'fire','8',c=>c.amount),command=groupDamageCommand(draft,1,e,live,'fire','8');
 assert.ok(command);assert.deepEqual(command.targets.map(t=>t.amount),[5,0]);assert.equal(groupDamageCommand(draft,1,e,[{...live[0],rolled:'12'},live[1]],'fire','8'),null);
 let invalidCalls=0;for(const rolled of [null,0,' ','-1','10001','1.5','NaN'])assert.throws(()=>groupDamagePreview(1,e,[choice(3,'full'),choice(4,'full',{rolled})],'fire','8',()=>{invalidCalls++;return 1}),/whole per-target/);
 assert.equal(invalidCalls,0);
});

test('when every selected target has its own roll, shared amount may be blank but is not the same draft as zero',()=>{
 const e=encounter(),targets=[choice(3,'full',{rolled:'7'}),choice(4,'half',{rolled:'0'})];
 const review=groupDamagePreview(1,e,targets,'fire','',c=>c.amount);
 assert.deepEqual(review.rows.map(r=>r.amount),[7,0]);assert.ok(groupDamageCommand(review,1,e,targets,'fire',''));assert.equal(groupDamageCommand(review,1,e,targets,'fire','0'),null);
 const absent=[targets[0],choice(4,'full',{rolled:''})];assert.throws(()=>groupDamagePreview(1,e,absent,'fire','',()=>0),/Choose/);assert.equal(groupDamageCommand(review,1,e,absent,'fire',''),null);
});
