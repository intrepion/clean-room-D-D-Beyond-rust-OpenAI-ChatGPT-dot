import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionHandoff} from '../src/lib/session-handoff.mjs';
const a={id:9,name:'Twin',participants:[{conditions:[['poisoned',1]],concentration:'Light'},{conditions:[]}],spell_effects:[{profile:{active:true}},{profile:{active:false}}]};
const c={id:1,name:'Campaign',archived:true,sessions:[{id:2,date:'2027-01-01',title:'Twin',scenes:[{done:false,profile:{encounter:9}},{done:true,profile:{encounter:9}},{done:false,profile:{encounter:99}},{done:true,profile:{encounter:null}}],recap:{text:'Public'},handouts:[{shared:true},{shared:false}]},{id:3,date:'2027-01-02',title:'Twin'}],encounters:[a,{id:10,name:'Twin',completion:{},participants:[{}]},{id:11,name:'UNRELATED',participants:[]}],prep:{tasks:[{done:true},{done:false}]},rewards:[{reversed:false},{reversed:true}]};
const ledger={campaigns:{campaigns:[c,{...c,id:5,name:'OTHER'}]}};
test('exact read-only private session handoff identifies linked and selected encounters, not unrelated ones',()=>{
 const before=structuredClone(ledger),r=sessionHandoff(ledger,1,2,10);
 assert.deepEqual(r.session,{id:2,date:'2027-01-01',title:'Twin'});assert.equal(r.archived,true);
 assert.deepEqual(r.encounters,[
  {id:9,name:'Twin',scope:'Session scene link',detail:'Not marked finished · 2 participants · 1 conditions · 1 concentration · 1 active spell effects'},
  {id:99,name:'Missing encounter',scope:'Unavailable',detail:'Review the stale link or selection.'},
  {id:10,name:'Twin',scope:'Current selected encounter (not session-linked)',detail:'Finished · 1 participants · 0 conditions · 0 concentration · 0 active spell effects'}
 ]);
 assert.match(r.rows[0].detail,/2 unfinished \/ 4 planned/);assert.match(r.rows[1].detail,/Recap published · 1 shared/);assert.match(r.rows[2].detail,/1 open \/ 2 tasks; campaign-wide/);assert.match(r.rows[3].detail,/1 recorded · 1 reversed; campaign-wide/);assert.match(r.rows[4].detail,/Nothing is automatically/);assert.ok(!JSON.stringify(r).includes('OTHER'));assert.ok(!JSON.stringify(r).includes('UNRELATED'));assert.deepEqual(ledger,before);
 assert.equal(sessionHandoff(ledger,1,2,9).encounters.length,2);
});
test('missing and optional records never cause an automatic completion or a false session claim',()=>{
 assert.equal(sessionHandoff(null,1,2,null),null);assert.equal(sessionHandoff({},1,2,null),null);assert.equal(sessionHandoff({campaigns:{}},1,2,null),null);assert.equal(sessionHandoff(ledger,99,2,null),null);
 const empty={campaigns:{campaigns:[{id:7,name:'Empty',sessions:[{id:8,date:'2027-01-01',title:'First'}],encounters:[{id:4,name:'Empty encounter'}]}]}};
 assert.deepEqual(sessionHandoff(empty,7,99,null),{campaign:'Empty',id:7,archived:false,session:null,rows:[],encounters:[]});
 assert.equal(sessionHandoff({campaigns:{campaigns:[{id:7,name:'Empty'}]}},7,8,null).session,null);
 const r=sessionHandoff(empty,7,8,4);assert.match(r.rows[0].detail,/0 unfinished \/ 0 planned/);assert.match(r.rows[1].detail,/No recap published · 0 shared/);assert.match(r.rows[2].detail,/0 open \/ 0/);assert.match(r.rows[3].detail,/0 recorded · 0 reversed/);assert.match(r.encounters[0].detail,/0 participants · 0 conditions/);
 assert.deepEqual(sessionHandoff(empty,7,8,null).encounters,[]);
 const missing={campaigns:{campaigns:[{id:7,name:'Empty',sessions:[{id:8,title:'No encounters',recap:{text:''}}]}]}};
 assert.equal(sessionHandoff(missing,7,8,99).encounters[0].scope,'Unavailable');
});
