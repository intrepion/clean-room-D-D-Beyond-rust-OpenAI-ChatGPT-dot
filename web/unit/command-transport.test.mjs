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

test('v4 converts only the four typed data enum locations without modifying input',()=>{
 const char={name:'Literal kind',feat_decisions:[{level:4,choice:{kind:'asi',bonuses:[2,0,0,0,0,0]}},{level:8,choice:{kind:'alert'}}],note:{kind:'untouched'}};
 const entry={id:5,name:'Ward',data:{kind:'rule'},note:{kind:'untouched'}};
 const pin={kind:'note',title:'A',body:'Kind is literal'};
 const c={characters:[{id:1,character:char}],campaigns:{campaigns:[{id:2,dm_pins:[pin],note:{kind:'untouched'}}]},library:{bookmarks:[{kind:'homebrew',id:5}],homebrew:[entry]},note:{kind:'untouched'}};
 const raw=JSON.stringify(c);
 const expectedChar={...char,feat_decisions:[{level:4,choice:{asi:{bonuses:[2,0,0,0,0,0]}}},{level:8,choice:'alert'}]};
 const expectedEntry={...entry,data:'rule'};
 const expected={...c,characters:[{id:1,character:expectedChar}],campaigns:{campaigns:[{id:2,dm_pins:[{note:{title:'A',body:'Kind is literal'}}],note:{kind:'untouched'}}]},library:{bookmarks:[{homebrew:{id:5}}],homebrew:[expectedEntry]}};
 assert.deepEqual(encodeCommand({action:'collection',collection:c,change:{operation:'inspect'}},4),{collection:{collection:expected,change:'inspect'}});
 assert.equal(JSON.stringify(c),raw);
 assert.deepEqual(encodeCommand({action:'inspect',character:char},4),{inspect:{character:expectedChar}});
 assert.deepEqual(encodeCommand({action:'advancement',character:char,change:{operation:'select',choice:{kind:'alert'}}},4),{advancement:{character:expectedChar,change:{select:{choice:'alert'}}}});
 for(const operation of ['add','replace'])assert.deepEqual(encodeCommand({action:'collection',change:{operation,character:char}},4),{collection:{change:{[operation]:{character:expectedChar}}}});
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:c}},4),{collection:{change:{import_campaign:{bundle:expected}}}});
 for(const operation of ['campaign','campaign_timed'])assert.deepEqual(encodeCommand({action:'collection',change:{operation,change:{operation:'set_dm_pins',pins:[pin]}}},4),{collection:{change:{[operation]:{change:{set_dm_pins:{pins:[{note:{title:'A',body:'Kind is literal'}}]}}}}}});
 const lib=change=>encodeCommand({action:'collection',change:{operation:'library',change}},4).collection.change.library.change;
 assert.deepEqual(lib({operation:'bookmark',key:{kind:'spell',name:'Fire Bolt'},enabled:true}),{bookmark:{key:{spell:{name:'Fire Bolt'}},enabled:true}});
 for(const operation of ['add','edit'])assert.deepEqual(lib({operation,data:{kind:'rule'}}),{[operation]:{data:'rule'}});
 assert.deepEqual(lib({operation:'import',bundle:{entries:[entry]}}),{import:{bundle:{entries:[expectedEntry]}}});
 assert.deepEqual(lib({operation:'delete',id:1}),{delete:{id:1}});
 assert.deepEqual(encodeCommand({action:'advancement',change:{operation:'undo_last'}},4),{advancement:{change:'undo_last'}});
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'campaign',change:{operation:'start'}},collection:{}},4),{collection:{change:{campaign:{change:'start'}},collection:{}}});
 assert.deepEqual(encodeCommand({action:'collection',collection:c,change:{operation:'inspect'}},3),{collection:{collection:c,change:'inspect'}});
});
test('v4 rejects already-transformed or missing data tags, preserves invalid extras for Rust',()=>{
 for(const choice of ['alert',{alert:null},null,[],{}, {kind:4}])assert.throws(()=>encodeCommand({action:'advancement',change:{operation:'select',choice}},4));
 for(const character of [null,[],false,'invalid',{feat_decisions:null}])assert.deepEqual(encodeCommand({action:'inspect',character},4),{inspect:{character}});
 assert.deepEqual(encodeCommand({action:'advancement',change:{operation:'select',choice:{kind:'alert',extra:1}}},4),{advancement:{change:{select:{choice:{alert:{extra:1}}}}}});
 assert.deepEqual(encodeCommand({action:'unknown',change:{operation:'literal'}},4),{unknown:{change:{operation:'literal'}}});
});
