import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeCommand} from '../src/lib/command-transport.mjs';
test('tags top-level and all known nested command domains without touching data',()=>{
 const character={name:'test',change:{operation:'literal'},spellbook:{entries:[]}};
 assert.deepEqual(encodeCommand({action:'inspect',character}),{inspect:{character}});
 assert.equal(encodeCommand({action:'rule_catalog'}),'rule_catalog');
 for(const action of ['combat','spellbook','subclass','advancement']){
  assert.deepEqual(encodeCommand({action,character,change:{operation:'undo_last'}}),{[action]:{character,change:'undo_last'}});
  assert.deepEqual(encodeCommand({action,character,change:{operation:'select',choice:{kind:'asi',bonuses:[2,0,0,0,0,0]}}}),{[action]:{character,change:{select:{choice:{kind:'asi',bonuses:[2,0,0,0,0,0]}}}}});
 }
 const c={version:1,characters:[{id:1,character}],library:{homebrew:[{data:{kind:'roll',mode:'normal'}}]}};
 assert.deepEqual(encodeCommand({action:'collection',collection:c,change:{operation:'inspect'}}),{collection:{collection:c,change:'inspect'}});
 for(const operation of ['campaign','campaign_timed']){
  assert.deepEqual(encodeCommand({action:'collection',collection:c,change:{operation,change:{operation:'vitality',id:1,change:{operation:'damage',amount:2,critical:false}}}}),{collection:{collection:c,change:{[operation]:{change:{vitality:{id:1,change:{damage:{amount:2,critical:false}}}}}}}});
 }
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'library',change:{operation:'bookmark',key:{kind:'rule',key:'ability-check'},enabled:true}}}),{collection:{change:{library:{change:{bookmark:{key:{kind:'rule',key:'ability-check'},enabled:true}}}}}});
});
test('invalid wrappers fail, unknown fields remain for Rust to reject',()=>{
 for(const v of [null,[],{},'inspect',{action:3},Object.create({action:'inspect'}),{action:'collection',change:null}])assert.throws(()=>encodeCommand(v));
 assert.deepEqual(encodeCommand({action:'rule_catalog',extra:true}),{rule_catalog:{extra:true}});
 assert.deepEqual(encodeCommand({action:'unknown',change:{operation:'literal'}}),{unknown:{change:{operation:'literal'}}});
 // No prototype assignment; this is a literal JSON property for Rust to reject.
 const result=encodeCommand({action:'__proto__',extra:1});assert.equal(Object.getPrototypeOf(result),Object.prototype);assert.deepEqual(Object.keys(result),['__proto__']);
});
