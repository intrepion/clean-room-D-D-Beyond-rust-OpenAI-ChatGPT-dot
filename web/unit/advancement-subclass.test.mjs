import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewAdvancementSubclass,reviewedAdvancementSubclass} from '../src/lib/advancement-subclass.mjs';
const candidate={character:{name:'Original',class:'fighter',subclasses:[],progression:{level:3,experience:900}},derived:{available_subclasses:['champion']}};
const after={character:{...candidate.character,subclasses:['champion']},derived:{available_subclasses:[]}};
test('optional subclass review depends on exact active level candidate and specific choice',()=>{
 const saved=structuredClone(candidate),request=cmd=>{assert.deepEqual(cmd,{action:'subclass',character:candidate.character,change:{operation:'choose',subclass:'champion'}});return {kind:'sheet',sheet:after}};
 const review=previewAdvancementSubclass(candidate,'champion',request);
 assert.deepEqual(previewAdvancementSubclass(candidate,'champion',request),review);
 assert.deepEqual(candidate,saved);
 assert.equal(reviewedAdvancementSubclass(review,candidate,'champion'),after);
 assert.equal(reviewedAdvancementSubclass(review,candidate,'evoker'),null);
 assert.equal(reviewedAdvancementSubclass(review,{...candidate,character:{...candidate.character,progression:{level:4,experience:2700}}},'champion'),null);
 assert.equal(reviewedAdvancementSubclass(null,candidate,'champion'),null);
 assert.equal(reviewedAdvancementSubclass(review,null,'champion'),null);
});
test('unavailable or already-selected subclass and malformed native result reject',()=>{
 const never=()=>assert.fail('must not call native');
 assert.throws(()=>previewAdvancementSubclass(null,'champion',never),/Review advancement/);
 assert.throws(()=>previewAdvancementSubclass(candidate,'evoker',never),/available subclass/);
 assert.throws(()=>previewAdvancementSubclass(after,'champion',never),/available subclass/);
 assert.throws(()=>previewAdvancementSubclass(candidate,'champion',()=>({kind:'error'})),/Unable to review/);
 assert.throws(()=>previewAdvancementSubclass(candidate,'champion',()=>({kind:'sheet',sheet:candidate})),/Unexpected subclass/);
 assert.throws(()=>previewAdvancementSubclass(candidate,'champion',()=>({kind:'sheet',sheet:{character:{},derived:{}}})),/Unexpected subclass/);
});
