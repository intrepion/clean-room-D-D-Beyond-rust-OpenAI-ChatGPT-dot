import test from 'node:test';
import assert from 'node:assert/strict';
import {characterReadiness} from '../src/lib/character-readiness.mjs';
const sheet=()=>({character:{name:'Sable',class:'fighter',progression:{level:1},scores:[15,14,13,10,12,8],class_training:[0,1],origin:null,proficient:[false,false],inventory:[{name:'Rope'}]},derived:{origin:null,class_skill_count:2,ac:16,spellcasting:null}});
test('readiness distinguishes stored, optional and manual data without claiming legality',()=>{
 assert.deepEqual(characterReadiness(null),[]);
 const input=sheet(),clone=structuredClone(input),items=characterReadiness(input);
 assert.deepEqual(items.map(x=>x.status),['recorded','recorded','manual','recorded','recorded','not-applicable']);
 assert.match(items[1].text,/generation method is not recorded/);assert.match(items[3].text,/2 \/ 2 guided/);assert.match(items[4].text,/1 inventory entry · AC 16/);assert.deepEqual(input,clone);
 input.character.class_training=[];input.character.proficient=[true,false];input.character.inventory=[];input.derived.origin={speed:30};input.derived.spellcasting={prepared:0,prepared_limit:4,cantrips:0,cantrip_limit:3};
 const manual=characterReadiness(input);assert.deepEqual(manual.map(x=>x.status),['recorded','recorded','recorded','manual','review','review']);assert.match(manual[5].text,/0 \/ 4 prepared/);
 input.character.proficient=[false];input.character.class_training=[0];input.character.inventory=[{},{}];input.derived.spellcasting.prepared=1;
 assert.equal(characterReadiness(input)[3].status,'review');assert.equal(characterReadiness(input)[4].status,'recorded');assert.equal(characterReadiness(input)[5].status,'recorded');
 input.derived.spellcasting.prepared=0;input.derived.spellcasting.cantrips=1;assert.equal(characterReadiness(input)[5].status,'recorded');
 delete input.character.class_training;delete input.character.proficient;delete input.character.inventory;assert.match(characterReadiness(input)[3].text,/0 \/ 2 guided/);
});
