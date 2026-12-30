import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewAdvancementDraft,reviewedAdvancementDraft} from '../src/lib/advancement-draft.mjs';
const character={name:'Original fixture',class:'fighter',progression:{level:1,experience:0}};
const sheet={character,derived:{max_hp:10}};
const sameName={...character};
const scope={active:1,characters:[{id:1,character},{id:2,character:sameName}],campaigns:{campaigns:[]}};
const progression={level:4,experience:2700};
const next={character:{...character,progression},derived:{max_hp:31}};
test('native guided level draft binds exact character, progression and current collection',()=>{
 const before=structuredClone([sheet,scope,progression]);
 const request=cmd=>{assert.deepEqual(cmd,{action:'progression',character,progression});return {kind:'sheet',sheet:next}};
 const review=previewAdvancementDraft(sheet,scope,progression,request);
 assert.deepEqual([sheet,scope,progression],before);
 assert.equal(reviewedAdvancementDraft(review,sheet,scope,progression),next);
 for(const [s,c,p] of [[sheet,{...scope,active:2},progression],[sheet,{...scope,campaigns:{campaigns:[{id:1}]}},progression],[sheet,scope,{...progression,level:5}],[sheet,scope,{...progression,experience:2701}],[{...sheet,character:{...character,name:'Other'}},scope,progression],[null,scope,progression]])assert.equal(reviewedAdvancementDraft(review,s,c,p),null);
 assert.equal(reviewedAdvancementDraft(null,sheet,scope,progression),null);
 assert.equal(reviewedAdvancementDraft({signature:null,sheet:next},null,scope,progression),null);
});
test('missing/stale identity and native invalid result cannot be reviewed',()=>{
 const never=()=>assert.fail('must not execute request');
 for(const [s,c] of [[null,scope],[sheet,null],[sheet,{...scope,active:null}],[sheet,{...scope,characters:null}],[sheet,{...scope,active:99}],[{...sheet,character:{...character,name:'Other'}},scope]])assert.throws(()=>previewAdvancementDraft(s,c,progression,never),/current saved character/);
 assert.throws(()=>previewAdvancementDraft(sheet,scope,progression,()=>({kind:'error'})),/Unable to review/);
 assert.throws(()=>previewAdvancementDraft(sheet,scope,progression,()=>({kind:'sheet',sheet})),/Unexpected reviewed/);
});
