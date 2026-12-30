import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spellAdvancementLines} from '../src/lib/spell-advancement.mjs';
const wizard=(opts={})=>({casting:{pact:false,slots:[2,0],attack:4,dc:12,...opts.casting},remaining:opts.remaining??[2,0],prepared:opts.prepared??0,prepared_limit:opts.prepared_limit??4,cantrips:opts.cantrips??0,cantrip_limit:opts.cantrip_limit??3,highest_slot:opts.highest_slot??1});
const single=spellcasting=>({spellcasting,multiclass_slots:null});
test('native single-class review separates capacity, available slots and preparation limits',()=>{
 const old=single(wizard({remaining:[1,0]}));
 const next=single(wizard({casting:{slots:[4,3,2],attack:5,dc:13},remaining:[3,3,2],prepared:2,prepared_limit:9,cantrips:1,cantrip_limit:4,highest_slot:3}));
 const copy=structuredClone([old,next]);
 assert.deepEqual(spellAdvancementLines(old,next),[
  'Spell attack bonus 4 → 5','Spell save DC 12 → 13','Prepared spells 0/4 → 2/9','Cantrips 0/3 → 1/4','Highest tracked slot 1 → 3','Tracked slot capacity L1 × 2 → L1 × 4, L2 × 3, L3 × 2','Tracked slots remaining L1 × 1 → L1 × 3, L2 × 3, L3 × 2'
 ]);
 assert.deepEqual([old,next],copy);
 assert.deepEqual(spellAdvancementLines(old,old),[]);
});
test('new or lost pool and mixed capacities are explicit without inventing spending',()=>{
 const none=single(null),pact=single(wizard({casting:{pact:true,slots:[0,1]},remaining:[0,0],highest_slot:2}));
 assert.deepEqual(spellAdvancementLines(none,none),[]);
 assert.deepEqual(spellAdvancementLines(none,pact),['Tracked spell pool none → Pact Magic','Tracked slot capacity none → L2 × 1']);
 assert.deepEqual(spellAdvancementLines(pact,none),['Tracked spell pool Pact Magic → none','Tracked slot capacity L2 × 1 → none']);
 const mixed={...pact,multiclass_slots:{regular:[3,1],pact:[0,1]}};
 assert.deepEqual(spellAdvancementLines(pact,mixed),['Combined ordinary capacity none → L1 × 3, L2 × 1','Combined Pact Magic capacity none → L2 × 1','Secondary spell selection and untracked pool spending remain manual.']);
 assert.deepEqual(spellAdvancementLines(mixed,pact),['Combined ordinary capacity L1 × 3, L2 × 1 → none','Combined Pact Magic capacity L2 × 1 → none','Secondary spell selection and untracked pool spending remain manual.']);
 assert.deepEqual(spellAdvancementLines(mixed,mixed),[]);
 const ordinary=single(wizard());
 assert.equal(spellAdvancementLines(pact,ordinary)[0],'Tracked spell pool Pact Magic → Ordinary');
});
