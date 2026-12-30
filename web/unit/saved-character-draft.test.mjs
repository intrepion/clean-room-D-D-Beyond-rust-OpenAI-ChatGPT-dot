import test from 'node:test';import assert from 'node:assert/strict';
import {draftDocument,parseDraftDocument,resumeDraft,DRAFT_KEY} from '../src/lib/saved-character-draft.mjs';
const data={name:'Neri',class:'wizard',ancestry:'Human',background:'Sage',scores:[8,10,13,15,12,14]};
const origin={species:'elf',size:'medium',elf_lineage:'wood',background:'sage',languages:['dwarvish','elvish'],base_scores:[8,10,13,15,12,14],bonuses:[0,0,1,2,0,0],feature_notes:[]};
const gear={armor:'none',shield:false,items:[{name:'Rope',quantity:1,weight_hundredths:null}]};
const scope={version:1,next_id:2,characters:[{id:1}]};
const base=()=>draftDocument(data,'manual',null,null,null,null);
const complete=()=>draftDocument(data,'standard_array',origin,[6,8],gear,['Light']);
test('saved draft is bounded, strict, canonical and contains only explicit choices',()=>{
 assert.equal(DRAFT_KEY,'wayfarer:character-draft:v1');
 const doc=complete();assert.deepEqual(parseDraftDocument(JSON.stringify(doc)),doc);assert.deepEqual(parseDraftDocument(JSON.stringify(base())),base());
 assert.notEqual(doc.identity.scores,data.scores);assert.notEqual(doc.origin.base_scores,origin.base_scores);assert.notEqual(doc.gear.items[0],gear.items[0]);
 assert.deepEqual(Object.keys(doc),['format','version','identity','mode','origin','training','gear','spells']);
 assert.throws(()=>parseDraftDocument(null),/Invalid saved/);assert.throws(()=>parseDraftDocument({toString:()=>JSON.stringify(base())}),/Invalid saved/);assert.throws(()=>parseDraftDocument('x'.repeat(32769)),/Invalid saved/);assert.throws(()=>parseDraftDocument('{'),/Invalid saved/);
 for(const alter of [
  x=>x.extra=1,x=>x.version=2,x=>x.format='other',x=>x.mode='invalid',
  x=>x.identity=null,x=>x.identity.extra=1,x=>x.identity.name=2,x=>x.identity.scores=[1],x=>x.identity.scores[2]=1.2,
  x=>x.origin.extra=1,x=>x.origin.background=1,x=>x.origin.elf_lineage=3,x=>x.origin.languages=['a'],x=>x.origin.languages=[1,2],x=>x.origin.base_scores=[1],x=>x.origin.bonuses=[1],x=>x.origin.feature_notes=Array(31).fill('x'),
  x=>x.training=[0,'x'],x=>x.spells=[1],x=>x.gear.extra=1,x=>x.gear.armor=1,x=>x.gear.shield='false',x=>x.gear.items=[{name:'X',quantity:1,weight_hundredths:null,extra:1}],x=>x.gear.items[0].name=1,x=>x.gear.items[0].quantity=1.5,x=>x.gear.items[0].weight_hundredths='x',
 ]){const v=complete();alter(v);assert.throws(()=>parseDraftDocument(JSON.stringify(v)),/Invalid saved/)}
 const nullLineage=complete();nullLineage.origin.elf_lineage=null;nullLineage.gear.items[0].weight_hundredths=100;assert.deepEqual(parseDraftDocument(JSON.stringify(nullLineage)),nullLineage);
 assert.throws(()=>draftDocument(data,'manual',{...origin,feature_notes:Array(30).fill('x'.repeat(1200))},null,null,null),/Invalid saved/);
});
test('resume replays native requests against the current collection, never a saved computed sheet',()=>{
 const calls=[],sheet={character:{...data,progression:{level:1},hp:7,class_training:[],origin:null,inventory:[],spellbook:{entries:[],spent:[0,0],concentration:null}},derived:{max_hp:7,ac:10,initiative:0,proficiency:2,origin:null,class_skill_count:2,class_skill_options:[6,8],spellcasting:{prepared_limit:4,cantrip_limit:3}}};
 const request=cmd=>{
  calls.push(cmd);if(cmd.action==='ability_budget')return {kind:'budget'};
  if(cmd.action==='create')return {kind:'sheet',sheet};
  const current={...sheet,character:{...cmd.character},derived:{...sheet.derived}};
  if(cmd.action==='origin'){current.character.origin=cmd.origin;current.derived.origin={speed:35,feat:'Magic Initiate'};}
  if(cmd.action==='class_training')current.character.class_training=cmd.skills;
  if(cmd.action==='equipment'){current.character.armor=cmd.armor;current.character.shield=cmd.shield}
  if(cmd.action==='add_item')current.character.inventory=[...cmd.character.inventory,cmd.item];
  if(cmd.action==='spellbook')current.character.spellbook={...cmd.character.spellbook,entries:cmd.change.operation==='add'?[...cmd.character.spellbook.entries,{name:cmd.change.name,prepared:false}]:cmd.character.spellbook.entries.map(e=>({...e,prepared:cmd.change.names.includes(e.name)}))};
  return {kind:'sheet',sheet:current};
 };
 const empty=resumeDraft(base(),scope,request);assert.equal(empty.sheet,sheet);assert.deepEqual(calls.map(x=>x.action),['create']);calls.length=0;
 const doc=complete(),r=resumeDraft(doc,{...scope,next_id:3},request);
 assert.deepEqual(calls.map(x=>x.action),['ability_budget','create','origin','class_training','equipment','add_item','spellbook','spellbook']);assert.deepEqual(r.sheet.character.class_training,[6,8]);assert.deepEqual(r.sheet.character.inventory,gear.items);assert.deepEqual(r.sheet.character.spellbook.entries,[{name:'Light',prepared:true}]);assert.equal(r.document.version,1);
 for(let mask=0;mask<16;mask++){const v=complete();for(const [i,key] of ['origin','training','gear','spells'].entries())if(!(mask&(1<<i)))v[key]=null;assert.ok(resumeDraft(v,scope,request).sheet)}
 assert.throws(()=>resumeDraft(doc,scope,()=>{throw Error('Native rejected')}),/Native rejected/);
});
