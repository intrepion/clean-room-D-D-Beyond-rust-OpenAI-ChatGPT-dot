import test from 'node:test';
import assert from 'node:assert/strict';
import {previewDraftTraining,reviewedDraftTraining} from '../src/lib/new-character-training.mjs';
const candidate=()=>({character:{name:'Neri',class_training:[]},derived:{class_skill_count:2,class_skill_options:[0,3,5],skills:[0,0,0,3,0,1]}});
test('draft skill review uses the native candidate, valid options and exact proposed IDs',()=>{
 const initial=candidate(),before=structuredClone(initial),selected=[0,3],result={...initial,character:{...initial.character,class_training:selected}},calls=[];
 const request=cmd=>{calls.push(cmd);return {kind:'sheet',sheet:result}};
 const review=previewDraftTraining(initial,selected,request);assert.deepEqual(calls,[{action:'class_training',character:initial.character,skills:selected}]);assert.deepEqual(initial,before);assert.notEqual(review.skills,selected);assert.deepEqual(review.skills,selected);
 assert.equal(reviewedDraftTraining(review,initial,selected),result);
 assert.equal(reviewedDraftTraining(review,initial,[0,5]),null);
 assert.equal(reviewedDraftTraining(review,{...initial,character:{...initial.character,name:'Other'}},selected),null);
 assert.equal(reviewedDraftTraining(null,initial,selected),null);
 assert.equal(reviewedDraftTraining(review,null,selected),null);
 assert.deepEqual(previewDraftTraining(initial,selected,request),review);
});
test('draft skill review rejects stale, duplicate, background-excluded and invalid native choices',()=>{
 const initial=candidate();let calls=0;const request=()=>{calls++;return {kind:'sheet'}};
 for(const skills of [null,[],[0],[0,0],[0,2],[0,3,5]])assert.throws(()=>previewDraftTraining(initial,skills,request),/Choose exactly/);
 assert.throws(()=>previewDraftTraining(null,[0,3],request),/Review a new character/);assert.equal(calls,0);
 assert.throws(()=>previewDraftTraining(initial,[0,3],()=>({kind:'error'})),/Unable to review/);
 assert.throws(()=>previewDraftTraining(initial,[0,3],()=>{throw Error('Native error')}),/Native error/);
});
