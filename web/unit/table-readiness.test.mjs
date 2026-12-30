import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tableReadiness,tableReadinessTarget} from '../src/lib/table-readiness.mjs';
const minimal={id:1,name:'Original',encounters:[]};
const collection=c=>({characters:[{id:1,character:{name:'Twin'}},{id:2,character:{name:'Twin'}}],campaigns:{campaigns:[c]}});
const row=(view,step)=>view.rows.find(r=>r.step===step);
test('no campaign and intentional empty, noncombat and optional choices are not false blockers',()=>{
 for(const c of [null,{}, {campaigns:{}}, {campaigns:{campaigns:[]}},collection(minimal)])assert.equal(tableReadiness(c,99,null,null),null);
 const view=tableReadiness(collection(minimal),1,null,null);
 assert.equal(view.archived,false);
 assert.deepEqual(view.rows.map(r=>r.state),['optional','optional','optional','optional','optional']);
 assert.match(row(view,'encounter').detail,/noncombat/);
 assert.match(row(view,'party').detail,/0 missing/);
 assert.equal(row(tableReadiness(collection({id:1,name:'Legacy'}),1,null,null),'encounter').state,'optional');
});
test('readiness checks exact linked identity, selected session and encounter, open tasks and public handoff only',()=>{
 const c={...minimal,id:3,archived:true,party:[{id:1,name:'Twin',character_id:2},{id:2,name:'Twin',character_id:99},{id:3,name:'Guide',character_id:null}],
  prep:{brief:'Public',agenda:'private agenda',tasks:[{done:false},{done:true}]},
  sessions:[{id:1,title:'Same',handouts:[{shared:false}],recap:null},{id:2,title:'Same',handouts:[{shared:true},{shared:false}],recap:{text:'Public recap'}}],
  encounters:[{id:1,name:'Same',participants:[]},{id:2,name:'Same',participants:[{}],completion:null}]};
 const scope=collection(c),before=structuredClone(scope),view=tableReadiness(scope,3,2,2);
 assert.equal(view.archived,true);assert.equal(view.id,3);
 assert.deepEqual(view.rows.map(r=>r.state),['review','ready','review','ready','ready']);
 assert.equal(row(view,'party').detail,'1 linked sheets · 1 missing · 1 guests/NPCs');
 assert.equal(row(view,'session').detail,'Same (#2)');assert.equal(row(view,'encounter').detail,'Same (#2) · 1 participants');
 assert.equal(row(view,'prep').detail,'1 open / 2 prep tasks');assert.equal(row(view,'handoff').detail,'Public brief ready · Recap ready · 1 shared handouts');
 assert.deepEqual(scope,before);assert.ok(!JSON.stringify(view).includes('private agenda'));
 const stale=tableReadiness(scope,3,99,99);
 assert.equal(row(stale,'session').state,'review');assert.equal(row(stale,'encounter').state,'review');
 const empty=tableReadiness(scope,3,1,1);
 assert.equal(row(empty,'encounter').state,'review');assert.match(row(empty,'handoff').detail,/No public recap · 0 shared handouts/);
});
test('successful linked roster, completed prep, completed encounter and each optional sharing path',()=>{
 const c={...minimal,party:[{character_id:1},{character_id:null}],prep:{brief:' ',tasks:[{done:true}]},sessions:[{id:1,title:'Recap',recap:{text:'Public'},handouts:[]},{id:2,title:'Handout',recap:null,handouts:[{shared:true}]}],encounters:[{id:1,name:'Done',participants:[{}],completion:{notes:'Finished'}}]};
 const recap=tableReadiness(collection(c),1,1,1);
 assert.equal(row(recap,'party').state,'ready');assert.equal(row(recap,'prep').state,'ready');assert.match(row(recap,'encounter').detail,/Finished/);
 assert.equal(row(recap,'handoff').state,'ready');assert.match(row(recap,'handoff').detail,/No public brief · Recap ready · 0 shared/);
 const handout=tableReadiness(collection(c),1,2,1);assert.equal(row(handout,'handoff').state,'ready');assert.match(row(handout,'handoff').detail,/No public recap · 1 shared/);
 const brief=tableReadiness(collection({...c,prep:{brief:'Public',tasks:[]}}),1,null,null);assert.equal(row(brief,'handoff').state,'ready');
});
test('readiness navigation uses current exact IDs and never guesses from duplicate labels',()=>{
 const c={id:3,name:'Same',party:[{id:5,name:'Twin',character_id:99},{id:6,name:'Twin',character_id:1}],prep:{tasks:[{id:8,done:true},{id:9,done:false}]},sessions:[{id:10,title:'Same'},{id:11,title:'Same'}],encounters:[{id:12,name:'Same',participants:[]},{id:13,name:'Same',participants:[{}]}]};
 const scope=collection(c),live=tableReadiness(scope,3,11,13);
 assert.equal(live.missingPartyId,5);assert.equal(live.openTaskId,9);assert.equal(live.sessionId,11);assert.equal(live.encounterId,13);
 assert.deepEqual(tableReadinessTarget(live,live,'party'),{id:'party-list',memberId:5});
 assert.deepEqual(tableReadinessTarget(live,live,'prep'),{id:'prep-tasks',taskId:9});
 assert.deepEqual(tableReadinessTarget(live,live,'session'),{id:'planner-session'});
 assert.deepEqual(tableReadinessTarget(live,live,'encounter'),{id:'encounter-select'});
 assert.deepEqual(tableReadinessTarget(live,live,'handoff'),{id:'handout-session',sessionId:11});
 for(const other of [null,{...live,id:4},{...live,sessionId:10},{...live,encounterId:12},{...live,missingPartyId:6},{...live,openTaskId:8}])assert.equal(tableReadinessTarget(live,other,'party'),null);
 assert.equal(tableReadinessTarget(null,live,'party'),null);assert.equal(tableReadinessTarget(live,live,'unknown'),null);
 const empty=tableReadiness(collection(minimal),1,null,null);
 assert.deepEqual(tableReadinessTarget(empty,empty,'party'),{id:'party-character',fallback:'party-custom-name'});
 assert.deepEqual(tableReadinessTarget(empty,empty,'prep'),{id:'prep-task-title'});
 assert.deepEqual(tableReadinessTarget(empty,empty,'session'),{id:'session-title'});
 assert.deepEqual(tableReadinessTarget(empty,empty,'encounter'),{id:'encounter-name'});
 assert.deepEqual(tableReadinessTarget(empty,empty,'handoff'),{id:'prep-brief'});
});
