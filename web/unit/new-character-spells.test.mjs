import test from 'node:test';
import assert from 'node:assert/strict';
import {previewDraftSpells,reviewedDraftSpells} from '../src/lib/new-character-spells.mjs';
const base=()=>({character:{name:'Neri',spellbook:{entries:[],spent:[0,0,0,0,0,0,0,0,0],concentration:null}},derived:{spellcasting:{prepared_limit:2,cantrip_limit:1,remaining:[2,0,0,0,0,0,0,0,0]}}});
test('draft spells use native add and exact preparation, preserve slots and do not mutate prerequisite',()=>{
 const c=base(),copy=structuredClone(c),names=['Light','Magic Missile'],calls=[];
 const request=cmd=>{calls.push(cmd);const b=cmd.character.spellbook,change=cmd.change;
  const entries=change.operation==='add'?[...b.entries,{name:change.name,prepared:false}]:b.entries.map(e=>({...e,prepared:change.names.includes(e.name)}));
  return {kind:'sheet',sheet:{character:{...cmd.character,spellbook:{...b,entries}},derived:c.derived}};
 };
 const review=previewDraftSpells(c,names,request);
 assert.deepEqual(calls.map(x=>x.change),[{operation:'add',name:'Light'},{operation:'add',name:'Magic Missile'},{operation:'set_prepared',names}]);
 assert.deepEqual(calls[1].character.spellbook.entries,[{name:'Light',prepared:false}]);assert.deepEqual(review.sheet.character.spellbook.entries,names.map(name=>({name,prepared:true})));assert.deepEqual(review.sheet.character.spellbook.spent,copy.character.spellbook.spent);assert.deepEqual(c,copy);
 assert.equal(reviewedDraftSpells(review,c,names),review.sheet);assert.equal(reviewedDraftSpells(review,c,['Light']),null);assert.equal(reviewedDraftSpells(review,{...c,character:{...c.character,name:'Other'}},names),null);assert.equal(reviewedDraftSpells(null,c,names),null);assert.equal(reviewedDraftSpells(review,null,names),null);
 assert.deepEqual(previewDraftSpells(c,names,request),review);assert.deepEqual(previewDraftSpells(c,[],request).sheet.character.spellbook.entries,[]);
});
test('spell draft fails closed for noncaster, duplicate/excess and native rejection',()=>{
 const c=base();let count=0;const request=()=>{count++;return {kind:'sheet',sheet:c}};
 assert.throws(()=>previewDraftSpells(null,[],request),/base spellcasting/);assert.throws(()=>previewDraftSpells({...c,derived:{spellcasting:null}},[],request),/base spellcasting/);
 for(const names of [null,['A','A'],['A','B','C','D']])assert.throws(()=>previewDraftSpells(c,names,request),/distinct spells/);
 assert.equal(count,0);assert.throws(()=>previewDraftSpells(c,['Light'],()=>({kind:'other'})),/Unable to review spell/);
 assert.throws(()=>previewDraftSpells(c,[],()=>({kind:'other'})),/Unable to review spell preparation/);assert.throws(()=>previewDraftSpells(c,['Invalid'],()=>{throw Error('Native invalid spell')}),/Native invalid spell/);
});
