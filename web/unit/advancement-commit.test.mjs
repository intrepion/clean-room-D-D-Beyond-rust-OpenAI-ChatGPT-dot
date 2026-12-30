import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareAdvancementCommit,advancementCommitReceipt} from '../src/lib/advancement-commit.mjs';
const original={name:'Original',hp:10,progression:{level:1,experience:0},subclasses:[],feat_decisions:[],spellbook:{entries:[]}};
const updated={...original,hp:25,progression:{level:4,experience:2700},subclasses:['champion'],feat_decisions:[{level:4,choice:{kind:'alert'}}]};
const candidate={character:updated,derived:{ac:14}};
const scope={version:1,next_id:3,active:2,characters:[{id:1,character:{...original}},{id:2,character:original}],campaigns:{campaigns:[{id:1,notes:'private'}]},library:{bookmarks:[]}};
const valid=()=>({collection:{...structuredClone(scope),characters:[structuredClone(scope.characters[0]),{id:2,character:structuredClone(updated)}]},sheet:structuredClone(candidate)});
test('native reviewed advancement replaces only exact selected entry and gives truthful receipt',()=>{
 const before=structuredClone([candidate,scope]),plan=prepareAdvancementCommit(candidate,scope,cmd=>{assert.deepEqual(cmd,{operation:'replace',id:2,character:updated});return valid()});
 assert.deepEqual(plan.view,valid());assert.equal(plan.id,2);assert.match(plan.text,/Level 1 → 4/);assert.match(plan.text,/champion/);assert.match(plan.text,/snapshots remain unchanged/);
 assert.deepEqual([candidate,scope],before);
 assert.equal(advancementCommitReceipt(plan,true),'Updated Original (#2) · Saved on this device.');
 assert.match(advancementCommitReceipt(plan,false),/Not yet saved/);
 const prepared={...updated,spellbook:{entries:[{name:'Shield',prepared:true},{name:'Light',prepared:false}]}};
 const plan2=prepareAdvancementCommit({character:prepared,derived:candidate.derived},scope,()=>({collection:{...scope,characters:[scope.characters[0],{id:2,character:prepared}]},sheet:{character:prepared,derived:candidate.derived}}));
 assert.match(plan2.text,/Prepared spells: Shield/);assert.doesNotMatch(plan2.text,/Light/);
 for(const [subclasses,feat_decisions] of [[[],[]],[undefined,undefined]]){
  const boring={...updated,subclasses,feat_decisions},draft={character:boring,derived:candidate.derived};
  const simple=prepareAdvancementCommit(draft,scope,()=>({collection:{...scope,characters:[scope.characters[0],{id:2,character:boring}]},sheet:draft}));
  assert.match(simple.text,/Subclasses: None · Recorded feat decisions: 0/);
 }

});
test('no reviewed input or mismatched native view may be committed',()=>{
 const never=()=>assert.fail('must not request');
 for(const [c,s] of [[null,scope],[candidate,null],[candidate,{...scope,active:null}]])assert.throws(()=>prepareAdvancementCommit(c,s,never),/Review/);
 assert.throws(()=>prepareAdvancementCommit(candidate,{...scope,active:9},never),/saved character/);
 for(const breakView of [
  v=>null,v=>({...v,sheet:null}),v=>({...v,collection:{...v.collection,active:1}}),v=>({...v,collection:{...v.collection,version:9}}),
  v=>({...v,collection:{...v.collection,next_id:4}}),v=>({...v,collection:{...v.collection,characters:[v.collection.characters[1]]}}),
  v=>{v.collection.campaigns.campaigns[0].notes='changed';return v},v=>{v.collection.library.bookmarks.push({kind:'rule'});return v},
  v=>{v.collection.characters.reverse();return v},v=>{v.collection.characters[0].character.hp=5;return v},
  v=>{v.collection.characters[1].character.hp=8;return v},v=>{v.sheet.character.hp=9;return v},
 ])assert.throws(()=>prepareAdvancementCommit(candidate,scope,()=>breakView(valid())),/native advancement|Native replacement|Advancement would/);
});
test('replacement must retain a trailing unrelated character even when active entry is first',()=>{
 const first={...scope,active:1},view={collection:{...first,characters:[{id:1,character:updated}]},sheet:candidate};
 assert.throws(()=>prepareAdvancementCommit(candidate,first,()=>view),/Unexpected native advancement collection/);
});
test('a consistently altered native sheet is still not the reviewed candidate',()=>{
 const view=valid();view.collection.characters[1].character.hp=8;view.sheet.character.hp=8;
 assert.throws(()=>prepareAdvancementCommit(candidate,scope,()=>view),/Native replacement did not retain/);
});
