import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewAdvancementFeat,reviewedAdvancementFeat} from '../src/lib/advancement-feat.mjs';
const candidate={character:{name:'Original',scores:[14,14,12,10,10,10],feat_decisions:[],progression:{level:4,experience:2700}},derived:{unclaimed_feat_levels:[4]}};
const choice={kind:'asi',bonuses:[2,0,0,0,0,0]};
const after={character:{...candidate.character,scores:[16,14,12,10,10,10],feat_decisions:[{level:4,choice}]},derived:{unclaimed_feat_levels:[]}};
test('exact chosen native feat level, prerequisite and choice form a read-only review',()=>{
 const before=structuredClone(candidate),request=cmd=>{assert.deepEqual(cmd,{action:'advancement',character:candidate.character,change:{operation:'select',level:4,choice}});return {kind:'sheet',sheet:after}};
 const review=previewAdvancementFeat(candidate,4,choice,request);
 assert.deepEqual(previewAdvancementFeat(candidate,4,choice,request),review);
 assert.deepEqual(candidate,before);
 assert.equal(reviewedAdvancementFeat(review,candidate,4,choice),after);
 assert.equal(reviewedAdvancementFeat(review,candidate,8,choice),null);
 assert.equal(reviewedAdvancementFeat(review,candidate,4,{kind:'alert'}),null);
 assert.equal(reviewedAdvancementFeat(review,after,4,choice),null);
 assert.equal(reviewedAdvancementFeat(null,candidate,4,choice),null);
 assert.equal(reviewedAdvancementFeat(review,null,4,choice),null);
});
test('missing, unavailable, native failure and mismatched result cannot review',()=>{
 const never=()=>assert.fail('must not call engine');
 assert.throws(()=>previewAdvancementFeat(null,4,choice,never),/Review advancement/);
 assert.throws(()=>previewAdvancementFeat(candidate,8,choice,never),/unclaimed feat/);
 assert.throws(()=>previewAdvancementFeat(after,4,choice,never),/unclaimed feat/);
 assert.throws(()=>previewAdvancementFeat(candidate,4,choice,()=>({kind:'error'})),/Unable to review/);
 for(const feat_decisions of [undefined,[],[{level:8,choice}],[{level:4,choice:{kind:'alert'}}]])assert.throws(()=>previewAdvancementFeat(candidate,4,choice,()=>({kind:'sheet',sheet:{character:{feat_decisions}}})),/Unexpected reviewed feat/);
});
