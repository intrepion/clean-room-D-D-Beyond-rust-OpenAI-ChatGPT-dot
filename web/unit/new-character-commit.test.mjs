import test from 'node:test';import assert from 'node:assert/strict';
import {prepareDraftCommit,draftCommitReceipt} from '../src/lib/new-character-commit.mjs';
const base=()=>({version:1,next_id:2,active:1,characters:[{id:1,character:{name:'Existing'}}],campaigns:{campaigns:[]},library:{homebrew:[]}});
const candidate=()=>({character:{name:'Neri',class:'wizard',progression:{level:1},scores:[8,10,13,15,12,14],hp:7,origin:null,class_training:[],inventory:[],spellbook:{entries:[]}},derived:{max_hp:7,ac:10}});
const native=(old,sheet)=>({collection:{...structuredClone(old),next_id:old.next_id+1,active:old.next_id,characters:[...structuredClone(old.characters),{id:old.next_id,character:structuredClone(sheet.character)}]},sheet:structuredClone(sheet)});
test('complete draft add preview verifies exact identity and unrelated saved scope before any store',()=>{
 const old=base(),c=candidate(),before=structuredClone(old),calls=[],view=native(old,c),plan=prepareDraftCommit(c,old,change=>{calls.push(change);return view});
 assert.deepEqual(calls,[{operation:'add',character:c.character}]);assert.equal(plan.view,view);assert.equal(plan.id,2);assert.equal(plan.name,'Neri');assert.match(plan.text,/Final scores: 8 \/ 10/);assert.match(plan.text,/HP 7\/7 · AC 10/);assert.match(plan.text,/Origin: Manual · 0 guided/);assert.match(plan.text,/Prepared spells: None/);assert.deepEqual(old,before);
 const legacy=candidate();delete legacy.character.class_training;assert.match(prepareDraftCommit(legacy,old,()=>native(old,legacy)).text,/0 guided/);assert.match(draftCommitReceipt(plan,true),/Saved on this device/);assert.match(draftCommitReceipt(plan,false),/Not yet saved/);
 const guided=candidate();guided.character.origin={species:'elf'};guided.character.class_training=[6,8];guided.character.spellbook.entries=[{name:'Light',prepared:true},{name:'Magic Missile',prepared:false}];const second=prepareDraftCommit(guided,old,()=>native(old,guided));assert.match(second.text,/Origin: Guided · 2 guided/);assert.match(second.text,/Prepared spells: Light/);assert.doesNotMatch(second.text,/Magic Missile/);
});
test('draft add rejects every unexpected native change and missing view',()=>{
 const old=base(),c=candidate(),fresh=()=>native(old,c);
 assert.throws(()=>prepareDraftCommit(null,old,()=>fresh()),/Review the new character/);assert.throws(()=>prepareDraftCommit(c,old,()=>null),/Native draft add/);
 for(const alter of [
  v=>delete v.collection,v=>delete v.sheet,v=>v.collection.active=1,v=>v.collection.next_id=4,v=>v.collection.version=2,v=>v.collection.characters.pop(),
  v=>v.collection.characters[0].character.name='Changed',v=>v.collection.campaigns.campaigns.push({name:'Changed'}),v=>v.collection.library.homebrew.push({name:'Changed'}),
  v=>v.collection.characters[1].id=3,v=>v.collection.characters[1].character.name='Wrong',v=>v.sheet.character.name='Wrong',v=>{v.collection.characters[1].character.name='Wrong';v.sheet.character.name='Wrong'},
 ]){const v=fresh();alter(v);assert.throws(()=>prepareDraftCommit(c,old,()=>v),/Native draft add/)}
 assert.throws(()=>prepareDraftCommit(c,old,()=>{throw Error('Native invalid')}),/Native invalid/);
});
