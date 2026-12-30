import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combatAdvancementLines} from '../src/lib/combat-advancement.mjs';
const names=['Strength','Dexterity'],skills=['Athletics','Stealth'];
const weapon={name:'Dagger',attack_bonus:3,count:1,sides:4,flat:0,damage_bonus:-1,damage_type:'piercing',critical_threshold:20,trained:true};
const flat={name:'Dagger',attack_bonus:0,count:0,sides:0,flat:1,damage_bonus:1,damage_type:'piercing',critical_threshold:20,trained:false};
const sheet=()=>({character:{combat:{attacks:[{weapon:1,dexterity:true},{weapon:1,dexterity:false}]}},derived:{ac:12,passive_perception:10,saves:[3,-1],skills:[2,1],attacks:[{...weapon},{...flat}]}});
test('exact numerical combat and skill changes distinguish duplicate configured weapon rows',()=>{
 const before=sheet(),after=sheet();
 Object.assign(after.derived,{ac:13,passive_perception:13,saves:[4,-1],skills:[2,3]});
 Object.assign(after.derived.attacks[0],{attack_bonus:4,damage_bonus:0,critical_threshold:19});
 Object.assign(after.derived.attacks[1],{attack_bonus:2,damage_bonus:-1,trained:true});
 const saved=structuredClone([before,after]);
 assert.deepEqual(combatAdvancementLines(before,after,names,skills),[
  'Armor Class 12 → 13','Passive Perception 10 → 13','Strength saving throw 3 → 4','Stealth check 1 → 3',
  'Attack 1 · Dagger attack bonus 3 → 4','Attack 1 · Dagger damage 1d4 - 1 piercing → 1d4 + 0 piercing','Attack 1 · Dagger critical threshold 20 → 19',
  'Attack 2 · Dagger attack bonus 0 → 2','Attack 2 · Dagger damage 1 + 1 piercing → 1 - 1 piercing','Attack 2 · Dagger training untrained → trained'
 ]);
 assert.deepEqual([before,after],saved);
 assert.deepEqual(combatAdvancementLines(before,before,names,skills),[]);
 assert.ok(combatAdvancementLines(after,before,names,skills).includes('Attack 2 · Dagger training trained → untrained'));
});
test('changed attack configuration or derived count is never matched by name alone',()=>{
 const before=sheet(),after=sheet();
 after.character.combat.attacks.reverse();
 assert.deepEqual(combatAdvancementLines(before,after,names,skills),['Configured attacks changed; review individual attacks separately.']);
 after.character.combat.attacks.reverse();after.derived.attacks.push({...weapon});
 assert.deepEqual(combatAdvancementLines(before,after,names,skills),['Configured attacks changed; review individual attacks separately.']);
 after.derived.attacks.pop();after.derived.attacks.pop();
 assert.deepEqual(combatAdvancementLines(before,after,names,skills),['Configured attacks changed; review individual attacks separately.']);
});
