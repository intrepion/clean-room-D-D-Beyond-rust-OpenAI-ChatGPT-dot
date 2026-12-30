import test from 'node:test';
import assert from 'node:assert/strict';
import {previewDraftGear,reviewedDraftGear} from '../src/lib/new-character-gear.mjs';
const candidate=()=>({character:{name:'Sable',armor:'none',shield:false,inventory:[],combat:{coins:[0,0,0,0,0]}},derived:{ac:12}});
const selection=()=>({armor:'chain_mail',shield:true,items:[{name:'Rope',quantity:1,weight_hundredths:1000},{name:'Token',quantity:2}]});
test('equipment and each gear line apply to a fresh native candidate, not active sheet or coins',()=>{
 const before=candidate(),copy=structuredClone(before),gear=selection(),calls=[];
 const request=cmd=>{
  calls.push(cmd);
  const character=cmd.action==='equipment'?{...cmd.character,armor:cmd.armor,shield:cmd.shield}:{...cmd.character,inventory:[...cmd.character.inventory,cmd.item]};
  return {kind:'sheet',sheet:{character,derived:{ac:18}}};
 };
 const review=previewDraftGear(before,gear,request);assert.deepEqual(calls.map(c=>c.action),['equipment','add_item','add_item']);assert.equal(calls[0].armor,'chain_mail');assert.equal(calls[0].shield,true);assert.deepEqual(calls[2].character.inventory,[gear.items[0]]);
 assert.deepEqual(review.sheet.character.inventory,gear.items);assert.deepEqual(review.sheet.character.combat.coins,copy.character.combat.coins);assert.deepEqual(before,copy);
 assert.deepEqual(previewDraftGear(before,gear,request),review);
 assert.equal(reviewedDraftGear(review,before,gear),review.sheet);
 assert.equal(reviewedDraftGear(review,before,{...gear,shield:false}),null);
 assert.equal(reviewedDraftGear(review,before,{...gear,items:[{name:'Different',quantity:1}]}),null);
 assert.equal(reviewedDraftGear(review,{...before,derived:{ac:14}},gear),null);
 assert.equal(reviewedDraftGear(null,before,gear),null);
 assert.equal(reviewedDraftGear(review,null,gear),null);
 assert.deepEqual(previewDraftGear(before,{...gear,items:[]},request).sheet.character.inventory,[]);
});
test('gear preview stops on missing prerequisite, excess lines, or native errors',()=>{
 const c=candidate(),g=selection();let count=0;const request=()=>{count++;return {kind:'sheet',sheet:c}};
 assert.throws(()=>previewDraftGear(null,g,request),/Review a new character/);
 assert.throws(()=>previewDraftGear(c,{...g,items:null},request),/Choose up to three/);
 assert.throws(()=>previewDraftGear(c,{...g,items:Array(4).fill(g.items[0])},request),/Choose up to three/);assert.equal(count,0);
 assert.throws(()=>previewDraftGear(c,g,()=>({kind:'other'})),/Unable to review armor/);
 count=0;assert.throws(()=>previewDraftGear(c,g,()=>++count===1?{kind:'sheet',sheet:c}:{kind:'other'}),/Unable to review gear/);assert.equal(count,2);
 assert.throws(()=>previewDraftGear(c,g,()=>{throw Error('Native invalid gear')}),/Native invalid gear/);
});
