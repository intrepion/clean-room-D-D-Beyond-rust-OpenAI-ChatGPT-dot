import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAdvancementUndo,prepareAdvancementUndo,advancementUndoReceipt} from '../src/lib/advancement-undo.mjs';
const original={name:'Fixture',hp:10,progression:{level:1,experience:0},subclasses:[],feat_decisions:[],spellbook:{entries:[]}};
const updated={...original,hp:25,progression:{level:4,experience:2700},subclasses:['champion'],feat_decisions:[{level:4,choice:{kind:'alert'}}]};
const before={version:1,next_id:3,active:2,characters:[{id:1,character:{...original}},{id:2,character:original}],campaigns:{campaigns:[{id:1,notes:'private'}]},library:{bookmarks:[]}};
const after={...structuredClone(before),characters:[structuredClone(before.characters[0]),{id:2,character:structuredClone(updated)}]};
const plan={id:2,name:'Fixture',view:{collection:after,sheet:{character:updated,derived:{ac:14}}}};
test('one exact durable advancement receipt previews only reversal of selected prior character',()=>{
 const copy=structuredClone([before,after]),receipt=createAdvancementUndo(before,plan,true);
 assert.equal(receipt.id,2);assert.deepEqual(receipt.prior,original);assert.notEqual(receipt.prior,original);
 const undo=prepareAdvancementUndo(receipt,after,change=>{assert.deepEqual(change,{operation:'replace',id:2,character:original});return {collection:structuredClone(before),sheet:{character:structuredClone(original),derived:{ac:12}}}});
 assert.deepEqual(undo.view.collection,before);assert.deepEqual([before,after],copy);
 assert.equal(advancementUndoReceipt(undo,true),'Restored Fixture (#2) · Saved on this device.');assert.match(advancementUndoReceipt(undo,false),/Not yet saved/);
});
test('no undurable, wrong identity, stale collection or changed gameplay is reversible',()=>{
 assert.equal(createAdvancementUndo(before,plan,false),null);
 assert.doesNotThrow(()=>assert.equal(createAdvancementUndo({...before,characters:[]},plan,true),null));
 assert.equal(createAdvancementUndo({...before,active:1},plan,true),null);
 assert.equal(createAdvancementUndo(before,{...plan,view:{...plan.view,collection:{...after,active:1}}},true),null);
 const receipt=createAdvancementUndo(before,plan,true),never=()=>assert.fail('must not request');
 for(const [r,c] of [[null,after],[receipt,null],[receipt,{...after,active:1}],[receipt,{...after,library:{bookmarks:[{kind:'rule'}]}}],[receipt,{...after,characters:[after.characters[0],{id:2,character:{...updated,hp:24}}]}]])assert.throws(()=>prepareAdvancementUndo(r,c,never),/no longer current/);
 assert.throws(()=>prepareAdvancementUndo(receipt,after,()=>({collection:{...before,active:1},sheet:{character:original,derived:{}}})),/Unexpected native advancement/);
});
