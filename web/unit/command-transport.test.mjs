import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encodeCommand,ROOT_FIELDS17,CAMPAIGN_FIELDS18} from '../src/lib/command-transport.mjs';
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

test('v5 tuple records preserve exact schema order and all native defaults without mutating backups',()=>{
 const token={id:5,name:'Guard',x:0,y:0,size:1,color:'enemy'},map={id:4,name:'Road map',width:4,height:4,feet:5,terrain:Array(16).fill(0),tokens:[token]};
 const participant={id:3,name:'Guard',ac:12,max_hp:10,hp:10,initiative:5,source:'Manual'},encounter={id:2,name:'Road watch',round:1,participants:[participant]};
 const campaign={id:1,name:'Road',notes:'',encounters:[encounter],maps:[map]},collection={version:1,next_id:1,active:null,characters:[],campaigns:{next_id:6,campaigns:[campaign]}};
 const original=JSON.stringify(collection);
 const wire=encodeCommand({action:'collection',collection,change:{operation:'inspect'}},5).collection.collection;
 const p=[3,'Guard',12,10,10,5,'Manual',null,null,null,null,[],[],null,{temporary_hp:0,successes:0,failures:0,stable:false,dead:false},null,null];
 const e=[2,'Road watch',1,null,[p],[],null,null,[],null];
 const m=[4,'Road map',4,4,5,Array(16).fill(0),[[5,'Guard',0,0,1,'enemy',null,false]],null,[],[],null];
 assert.deepEqual(wire.campaigns.campaigns,[[1,false,[],'Road','',[e],[],[],[],null,[],[],[],[],[],[m]]]);
 assert.equal(JSON.stringify(collection),original);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:collection}},5).collection.change.import_campaign.bundle,wire);
 assert.deepEqual(encodeCommand({action:'collection',collection,change:{operation:'inspect'}},4).collection.collection,collection);
});
test('v5 explicitly rejects positional input and preserves unknown field rejection',()=>{
 const toWire=c=>encodeCommand({action:'collection',collection:{campaigns:{campaigns:[c]}},change:{operation:'inspect'}},5).collection.collection.campaigns.campaigns[0];
 for(const value of [null,[],false,'x'])assert.equal(toWire(value),null);
 const extra={id:1,unexpected:true};assert.deepEqual(toWire(extra),extra);
 const missing=JSON.parse(JSON.stringify(toWire({id:1})));
 assert.equal(missing[3],null);assert.equal(missing[4],null);
 assert.deepEqual(encodeCommand({action:'collection',collection:{campaigns:{campaigns:null}},change:{operation:'inspect'}},5).collection.collection.campaigns.campaigns,null);
 assert.deepEqual(encodeCommand({action:'inspect',character:{feat_decisions:[{level:4,choice:{kind:'alert'}}]}},5),{inspect:{character:{feat_decisions:[{level:4,choice:'alert'}]}}});
});

test('v6 collection wrapper and entries are positional without dropping native defaults',()=>{
 const collection={version:1,next_id:1,active:null,characters:[]},cmd={action:'collection',collection,change:{operation:'inspect'}};
 const defaultLibrary={version:1,next_id:1,bookmarks:[],homebrew:[]};
 assert.deepEqual(encodeCommand(cmd,6),{collection:{collection:[1,1,null,[],defaultLibrary,[1,[]]],change:'inspect'}});
 assert.deepEqual(encodeCommand(cmd,5),{collection:{collection,change:'inspect'}});
 const hero={name:'Hero',feat_decisions:[{level:4,choice:{kind:'alert'}}]},campaign={id:1,name:'Road',notes:'',encounters:[]};
 const populated={version:1,next_id:2,active:1,characters:[{id:1,character:hero}],campaigns:{next_id:2,campaigns:[campaign]}};
 const before=JSON.stringify(populated),wire=encodeCommand({action:'collection',collection:populated,change:{operation:'inspect'}},6).collection.collection;
 assert.deepEqual(wire[3],[[1,{name:'Hero',feat_decisions:[{level:4,choice:'alert'}]}]]);
 assert.deepEqual(wire[5],[2,[[1,false,[],'Road','',[],[],[],[],null,[],[],[],[],[],[]]]]);
 assert.equal(JSON.stringify(populated),before);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:populated}},6).collection.change.import_campaign.bundle,wire);
 const invalid={...collection,unknown:true};assert.deepEqual(encodeCommand({action:'collection',collection:invalid,change:{operation:'inspect'}},6).collection.collection,invalid);
 assert.equal(encodeCommand({action:'collection',collection:[],change:{operation:'inspect'}},6).collection.collection,null);
 assert.equal(encodeCommand({action:'collection',collection:{...collection,campaigns:null},change:{operation:'inspect'}},6).collection.collection[5],null);
});

test('v7 character records keep native defaults, exact fields and prior transport compatibility',()=>{
 const hero={version:1,name:'Hero',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14],proficient:Array(18).fill(false),armor:'none',shield:false,hp:10,inventory:[]};
 const before=JSON.stringify(hero),wire=[1,null,{level:1,experience:0},[],[],[],null,[],{},{},'Hero','fighter','Human','Sage',hero.scores,hero.proficient,'none',false,10,[],1];
 assert.deepEqual(encodeCommand({action:'inspect',character:hero},7),{inspect:{character:wire}});
 assert.deepEqual(encodeCommand({action:'inspect',character:hero},6),{inspect:{character:hero}});
 for(const operation of ['add','replace'])assert.deepEqual(encodeCommand({action:'collection',change:{operation,character:hero}},7),{collection:{change:{[operation]:{character:wire}}}});
 const collection={version:1,next_id:2,active:1,characters:[{id:1,character:hero}]};
 const compact=encodeCommand({action:'collection',collection,change:{operation:'inspect'}},7).collection.collection;
 assert.deepEqual(compact[3],[[1,wire]]);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:collection}},7).collection.change.import_campaign.bundle,compact);
 const full={...hero,biography:{personality:'Friendly'},progression:{level:4,experience:2700},secondary_classes:[{class:'rogue',level:1}],subclasses:[{class:'fighter',name:'champion'}],feat_decisions:[{level:4,choice:{kind:'alert'}}],origin:{species:'human'},class_training:[1],combat:{coins:[1,2,3,4,5]},spellbook:{entries:[]},next_container_id:9};
 const f=encodeCommand({action:'inspect',character:full},7).inspect.character;
 assert.deepEqual(f.slice(1,10),[full.biography,full.progression,full.secondary_classes,full.subclasses,[{level:4,choice:'alert'}],full.origin,full.class_training,full.combat,full.spellbook]);assert.equal(f[20],9);
 assert.deepEqual(encodeCommand({action:'inspect',character:{...hero,unexpected:1}},7).inspect.character,{...hero,unexpected:1});
 assert.equal(encodeCommand({action:'inspect',character:[]},7).inspect.character,null);
 const missing=JSON.parse(JSON.stringify(encodeCommand({action:'inspect',character:{version:1}},7).inspect.character));assert.equal(missing[10],null);assert.equal(missing[20],1);
 assert.equal(JSON.stringify(hero),before);
});

test('v7 converts only character records, never a root character identity',()=>{
 const collection={version:1,next_id:1,active:null,characters:[]};
 const cmd={action:'player_journal',campaign:1,session:2,character:7,collection};
 const wire=encodeCommand(cmd,7).player_journal;
 assert.equal(wire.character,7);assert.equal(wire.collection[0],1);
 assert.equal(encodeCommand(cmd,6).player_journal.character,7);
 assert.deepEqual(encodeCommand({action:'unknown',character:{name:'Literal'}},7),{unknown:{character:{name:'Literal'}}});
});

test('v8 compacts nested Combat and Spellbook records including omitted native defaults, not character IDs',()=>{
 const hero={version:1,name:'Hero',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14],proficient:Array(18).fill(false),armor:'none',shield:false,hp:10,inventory:[]};
 const defaults=[0,0,0,0,false,false,0,[],[0,0,0,0,0],[],false,[],[]],spells=[[],Array(9).fill(0),null];
 const wire=encodeCommand({action:'inspect',character:hero},8).inspect.character;
 assert.deepEqual(wire[8],defaults);assert.deepEqual(wire[9],spells);
 const old=encodeCommand({action:'inspect',character:hero},7).inspect.character;assert.deepEqual(old[8],{});assert.deepEqual(old[9],{});
 const full={...hero,combat:{temporary_hp:4,hit_dice_spent:1,successes:1,failures:2,stable:false,dead:false,exhaustion:3,conditions:['prone'],coins:[5,4,3,2,1],attacks:[{name:'Staff'}],heroic_inspiration:true,features:[{name:'Ward'}],modifiers:[{source:'Potion'}]},spellbook:{entries:[{name:'Bolt'}],spent:[1,0,0,0,0,0,0,0,0],concentration:'Ward'}};
 const before=JSON.stringify(full),f=encodeCommand({action:'inspect',character:full},8).inspect.character;
 assert.deepEqual(f[8],[4,1,1,2,false,false,3,['prone'],[5,4,3,2,1],[{name:'Staff'}],true,[{name:'Ward'}],[{source:'Potion'}]]);
 assert.deepEqual(f[9],[[{name:'Bolt'}],[1,0,0,0,0,0,0,0,0],'Ward']);assert.equal(JSON.stringify(full),before);
 const collection={version:1,next_id:2,active:1,characters:[{id:1,character:full}]};
 const compact=encodeCommand({action:'collection',collection,change:{operation:'inspect'}},8).collection.collection;assert.ok(Array.isArray(compact));assert.deepEqual(compact[3][0][1],f);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:collection}},8).collection.change.import_campaign.bundle[3][0][1],f);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'replace',id:1,character:full}},8).collection.change.replace.character,f);
 assert.equal(encodeCommand({action:'player_journal',collection,campaign:1,session:2,character:1},8).player_journal.character,1);
 for(const [key,index] of [['combat',8],['spellbook',9]]){
  assert.equal(encodeCommand({action:'inspect',character:{...hero,[key]:[]}},8).inspect.character[index],null);
  assert.deepEqual(encodeCommand({action:'inspect',character:{...hero,[key]:{unexpected:'bad'}}},8).inspect.character[index],{unexpected:'bad'});
 }
 const partial=encodeCommand({action:'inspect',character:{...hero,combat:{coins:[1,2,3,4,5]},spellbook:{concentration:'Ward'}}},8).inspect.character;
 assert.deepEqual(partial[8],[0,0,0,0,false,false,0,[],[1,2,3,4,5],[],false,[],[]]);assert.deepEqual(partial[9],[[],Array(9).fill(0),'Ward']);
});

test('v9 session and library tuples preserve legacy defaults and enum data without changing backups',()=>{
 const session={id:4,date:'2026-12-30',title:'Road',notes:'Private'},campaign={id:1,name:'Road',notes:'',encounters:[],sessions:[session]};
 const collection={version:1,next_id:1,active:null,characters:[],campaigns:{next_id:5,campaigns:[campaign]}};
 const old=JSON.stringify(collection),wire=encodeCommand({action:'collection',collection,change:{operation:'inspect'}},9).collection.collection;
 assert.ok(Array.isArray(wire));assert.deepEqual(wire[4],[1,1,[],[]]);assert.deepEqual(wire[5][1][0][6],[[4,'2026-12-30','Road','Private',[],[],[],null,[]]]);
 const previous=encodeCommand({action:'collection',collection,change:{operation:'inspect'}},8).collection.collection;assert.deepEqual(previous[5][1][0][6],[session]);assert.deepEqual(previous[4],{version:1,next_id:1,bookmarks:[],homebrew:[]});
 const full={...collection,library:{version:1,next_id:2,bookmarks:[{kind:'homebrew',id:1}],homebrew:[{id:1,name:'Ward',description:'Original',data:{kind:'rule'}}]}};
 const withLib=encodeCommand({action:'collection',collection:full,change:{operation:'inspect'}},9).collection.collection;
 assert.deepEqual(withLib[4],[1,2,[{homebrew:{id:1}}],[{id:1,name:'Ward',description:'Original',data:'rule'}]]);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:full}},9).collection.change.import_campaign.bundle,withLib);assert.equal(JSON.stringify(collection),old);
 const unknown={...collection,campaigns:{next_id:5,campaigns:[{...campaign,sessions:[{...session,unknown:true}]}]}};
 assert.deepEqual(encodeCommand({action:'collection',collection:unknown,change:{operation:'inspect'}},9).collection.collection[5][1][0][6][0],{...session,unknown:true});
 assert.equal(encodeCommand({action:'player_journal',collection,campaign:1,session:4,character:7},9).player_journal.character,7);
});

test('v9 compact combat undo and reviewed damage target preserve defaults and prior wire snapshots',()=>{
 const expected={id:3,hp:8,initiative:20},undo=[3,8,20,{temporary_hp:0,successes:0,failures:0,stable:false,dead:false},null,null];
 const campaign={id:1,name:'Road',notes:'',encounters:[{id:2,name:'Bridge',round:1,turn:null,participants:[],undo_edit:expected,redo_edit:null}]};
 const collection={version:1,next_id:1,active:null,characters:[],campaigns:{next_id:3,campaigns:[campaign]}};
 const cmd={action:'collection',collection,change:{operation:'campaign',change:{operation:'apply_group_damage',campaign:1,encounter:2,round:1,turn:null,targets:[{expected,amount:5,critical:false}]}}};
 const wire=encodeCommand(cmd,9).collection;assert.deepEqual(wire.collection[5][1][0][5][0][6],undo);assert.equal(wire.collection[5][1][0][5][0][7],null);assert.deepEqual(wire.change.campaign.change.apply_group_damage.targets,[[undo,5,false]]);
 const previous=encodeCommand(cmd,8).collection;assert.deepEqual(previous.collection[5][1][0][5][0][6],expected);assert.deepEqual(previous.change.campaign.change.apply_group_damage.targets,[{expected,amount:5,critical:false}]);
});

test('v10 transient economy, effects and homebrew records preserve exact input locations and previous codecs',()=>{
 const economy={action:true,bonus:false,reaction:true,movement_limit:30,movement_used:5},ec=[true,false,true,30,5];
 const profile={name:'Ward',targets:[3],rounds:2,concentration:true,active:true},ep=['Ward',null,[3],2,true,true];
 const p={id:3,name:'Guard',ac:12,max_hp:10,hp:10,initiative:20,source:'Manual',economy};
 const undo={id:3,hp:10,initiative:20,economy};
 const encounter={id:2,name:'Bridge',round:1,turn:3,participants:[p],undo_edit:undo,spell_effects:[{id:4,profile}]};
 const note={id:1,name:'Ward',description:'Original',data:{kind:'rule'}};
 const collection={version:1,next_id:1,active:null,characters:[],campaigns:{next_id:5,campaigns:[{id:1,name:'Road',notes:'',encounters:[encounter]}]},library:{version:1,next_id:2,bookmarks:[{kind:'homebrew',id:1}],homebrew:[note]}};
 const original=JSON.stringify(collection),r=encodeCommand({action:'collection',collection,change:{operation:'inspect'}},10).collection.collection;
 assert.ok(Array.isArray(r));const e=r[5][1][0][5][0];
 assert.deepEqual(e[4][0][16],ec);assert.deepEqual(e[6][5],ec);assert.deepEqual(e[5],[[4,ep]]);
 assert.deepEqual(r[4],[1,2,[{homebrew:{id:1}}],[[1,'Ward','Original','rule']]]);
 const old=encodeCommand({action:'collection',collection,change:{operation:'inspect'}},9).collection.collection;
 assert.deepEqual(old[5][1][0][5][0][4][0][16],economy);assert.deepEqual(old[5][1][0][5][0][5],[{id:4,profile}]);assert.deepEqual(old[4][3],[{...note,data:'rule'}]);
 const direct=(name,fields,version=10)=>encodeCommand({action:'collection',change:{operation:'campaign',change:{operation:name,...fields}}},version).collection.change.campaign.change[name];
 assert.deepEqual(direct('set_action_economy',{economy}).economy,ec);assert.equal(direct('set_action_economy',{economy:null}).economy,null);
 assert.deepEqual(direct('set_tracked_map_position',{expected:economy}).expected,ec);assert.deepEqual(direct('set_spell_effect',{profile}).profile,ep);
 const target={expected:undo,amount:5,critical:false};
 const d=direct('apply_group_damage',{targets:[target]});assert.deepEqual(d.targets[0][0][5],ec);assert.deepEqual(d.targets[0].slice(1),[5,false,null]);
 const restore={hp:8,vitality:{temporary_hp:2}};assert.deepEqual(direct('apply_group_damage',{targets:[{...target,amount:0,restore}]}).targets[0][3],[8,{temporary_hp:2}]);
 const bundle={format:'wayfarer-homebrew',version:1,entries:[note],bookmarked:[1]};
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'library',change:{operation:'import',bundle}}},10).collection.change.library.change.import.bundle,['wayfarer-homebrew',1,[[1,'Ward','Original','rule']],[1]]);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'library',change:{operation:'import',bundle}}},9).collection.change.library.change.import.bundle,{...bundle,entries:[{...note,data:'rule'}]});
 assert.deepEqual(direct('set_action_economy',{economy:{...economy,unknown:true}}).economy,{...economy,unknown:true});
 assert.equal(encodeCommand({action:'player_journal',collection,campaign:1,session:4,character:7},10).player_journal.character,7);assert.equal(JSON.stringify(collection),original);
});

test('v11 campaign profiles and wrappers have exact transient layouts and preserve v10 objects',()=>{
 const npc={name:'Keeper',role:'Guide',location:'Bridge',attitude:'friendly',notes:'Private',party_member:null},world={kind:'location',name:'Bridge',notes:'Fog',related:null,relationship:''},quest={name:'Cross',notes:'Clue',reward:'Passage',status:'open'},companion={name:'Mote',owner:null,summoned:false,ac:12,max_hp:9,initiative:1,creature:null,notes:''},handout={title:'Ticket',body:'Pass',private_notes:'Private'},scene={title:'Ferry',minutes:20,notes:'Private',encounter:null},event={title:'Board',world_time:'Dawn',notes:'Private',quest:null,encounter:null};
 const fixtures=[
  ['set_npc',npc,['Keeper','Guide','Bridge','friendly','Private',null,null,null]],
  ['set_world_entry',world,['location','Bridge','Fog',null,'']],
  ['set_quest',quest,['Cross','Clue','Passage','open']],
  ['set_companion',companion,['Mote',null,false,12,9,1,null,'']],
  ['set_handout',handout,['Ticket','Pass','Private',null]],
  ['set_scene',scene,['Ferry',20,'Private',null]],
  ['set_event',event,['Board','Dawn','Private',null,null]]
 ];
 for(const [operation,profile,expected] of fixtures){
  const command={action:'collection',change:{operation:'campaign',change:{operation,profile}}};
  const direct=encodeCommand(command,11).collection?.change?.campaign?.change?.[operation];assert.ok(direct);assert.deepEqual(direct.profile,expected);
  assert.deepEqual(encodeCommand(command,10).collection.change.campaign.change[operation].profile,profile);
  const bad={...profile,unexpected:true};command.change.change.profile=bad;
  assert.deepEqual(encodeCommand(command,11).collection.change.campaign.change[operation].profile,bad);
 }
 const record=(id,profile,extra={})=>({id,profile,...extra});
 const collection={version:1,next_id:1,characters:[],campaigns:{next_id:9,campaigns:[{id:1,name:'Road',notes:'',encounters:[],sessions:[{id:2,date:'2026-12-30',title:'Road',notes:'',handouts:[record(3,handout,{shared:false})],scenes:[record(4,scene,{done:true})],events:[record(5,event)]}],npcs:[record(6,npc)],world:[record(7,world)],quests:[record(8,quest,{objectives:[]})],companions:[record(9,companion)]}]}};
 const cmd={action:'collection',collection,change:{operation:'inspect'}},before=structuredClone(collection),wire=encodeCommand(cmd,11).collection.collection;assert.ok(Array.isArray(wire));const w=wire[5][1][0],previous=encodeCommand(cmd,10).collection.collection[5][1][0];
 assert.deepEqual(w[10],[[6,fixtures[0][2]]]);assert.deepEqual(w[11],[[7,fixtures[1][2]]]);assert.deepEqual(w[12],[[8,fixtures[2][2],[]]]);assert.deepEqual(w[8],[[9,fixtures[3][2]]]);
 assert.deepEqual(w[6][0][4],[[5,fixtures[6][2]]]);assert.deepEqual(w[6][0][5],[[4,fixtures[5][2],true]]);assert.deepEqual(w[6][0][6],[[3,fixtures[4][2],false]]);
 assert.deepEqual(previous[10],[record(6,npc)]);assert.deepEqual(previous[6][0][6],[record(3,handout,{shared:false})]);assert.deepEqual(collection,before);
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:collection}},11).collection.change.import_campaign.bundle[5][1][0],w);
});

test('v12 campaign auxiliary records use exact transient tuple paths, retain native object defaults and earlier versions',()=>{
 const task={id:6,title:'Draw map',done:false},prep={agenda:'Secret',brief:'Public',tasks:[task]},party={id:7,name:'Guest',character_id:null},share={character_id:1,name:'Hero',xp:15,coins:[0,0,0,2,0]},reward={id:8,title:'Crossing',loot:'Original notes',shares:[share],reversed:false},recap={text:'Public note',revision:1},journal={member:7,notes:'Private notes',acknowledged:null},completion={notes:'Finished'},quest={id:9,profile:{name:'Quest',notes:'',reward:'',status:'open'},objectives:[task]};
 const campaign={id:1,name:'Road',notes:'',encounters:[{id:2,name:'Bridge',round:1,turn:null,participants:[],completion}],sessions:[{id:3,date:'2026-12-30',title:'Road',notes:'',recap,journals:[journal]}],party:[party],prep,rewards:[reward],quests:[quest]};
 const collection={version:1,next_id:1,characters:[],campaigns:{next_id:10,campaigns:[campaign]}},cmd={action:'collection',collection,change:{operation:'inspect'}},before=structuredClone(collection);
 const wire=encodeCommand(cmd,12).collection.collection;assert.ok(Array.isArray(wire));const c=wire[5][1][0];
 assert.deepEqual(c[5][0][9],['Finished',null]);assert.deepEqual(c[6][0][7],['Public note',1]);assert.deepEqual(c[6][0][8],[[7,'Private notes',null]]);assert.deepEqual(c[7],[[7,'Guest',null]]);assert.deepEqual(c[9],['Secret','Public',[[6,'Draw map',false]]]);assert.deepEqual(c[12][0][2],[[6,'Draw map',false]]);assert.deepEqual(c[14],[[8,'Crossing','Original notes',[[1,'Hero',15,[0,0,0,2,0]]],false]]);
 const old=encodeCommand(cmd,11).collection.collection[5][1][0];assert.deepEqual(old[5][0][9],completion);assert.deepEqual(old[6][0][7],recap);assert.deepEqual(old[6][0][8],[journal]);assert.deepEqual(old[7],[party]);assert.deepEqual(old[9],prep);assert.deepEqual(old[12][0][2],[task]);assert.deepEqual(old[14],[reward]);assert.deepEqual(collection,before);
 const malformed=structuredClone(collection);malformed.campaigns.campaigns[0].prep.unexpected=true;assert.deepEqual(encodeCommand({...cmd,collection:malformed},12).collection.collection[5][1][0][9],{...prep,tasks:[[6,'Draw map',false]],unexpected:true});
 assert.deepEqual(encodeCommand({action:'collection',change:{operation:'import_campaign',bundle:collection}},12).collection.change.import_campaign.bundle[5][1][0],c);
});

test('v13 compact vitality, history and map layer records retain defaults and v12 shapes',()=>{
 const vitality={temporary_hp:2},full={temporary_hp:2,successes:0,failures:0,stable:false,dead:false},life=[2,0,0,false,false],defaultLife=[0,0,0,false,false],overlay={cell:3,obstacle:true,elevation:4},undoCell={terrain:0,layer:overlay},event={round:1,text:'Temporary HP',timestamp_ms:123};
 const participant={id:3,name:'Guard',ac:12,max_hp:10,hp:5,initiative:10,source:'Manual',vitality},other={id:4,name:'Other',ac:12,max_hp:10,hp:10,initiative:5,source:'Manual'},undo={id:3,hp:5,initiative:10,vitality},encounter={id:2,name:'Bridge',round:1,turn:3,participants:[participant,other],undo_edit:undo,redo_edit:{id:4,hp:10,initiative:5},history:[event,{round:1,text:'Legacy'}]},map={id:5,name:'Grid',width:4,height:4,feet:5,terrain:Array(16).fill(0),tokens:[],overlays:[overlay],undo_cell:undoCell};
 const collection={version:1,next_id:1,characters:[],campaigns:{next_id:6,campaigns:[{id:1,name:'Road',notes:'',encounters:[encounter],maps:[map]}]}};
 const cmd={action:'collection',collection,change:{operation:'inspect'}},before=structuredClone(collection),wire=encodeCommand(cmd,13).collection.collection;assert.ok(Array.isArray(wire));const c=wire[5][1][0],e=c[5][0],m=c[15][0];
 assert.deepEqual(e[4][0][14],life);assert.deepEqual(e[4][1][14],defaultLife);assert.deepEqual(e[6][3],life);assert.deepEqual(e[7][3],defaultLife);assert.deepEqual(e[8],[[1,'Temporary HP',123],[1,'Legacy',null]]);assert.deepEqual(m[9],[[3,true,4]]);assert.deepEqual(m[10],[0,[3,true,4]]);
 const old=encodeCommand(cmd,12).collection.collection[5][1][0];assert.deepEqual(old[5][0][4][0][14],vitality);assert.deepEqual(old[5][0][4][1][14],{...full,temporary_hp:0});assert.deepEqual(old[5][0][6][3],vitality);assert.deepEqual(old[5][0][8],encounter.history);assert.deepEqual(old[15][0][9],[overlay]);assert.deepEqual(old[15][0][10],undoCell);
 const direct=(target,version)=>encodeCommand({action:'collection',change:{operation:'campaign',change:{operation:'apply_group_damage',targets:[target]}}},version).collection.change.campaign.change.apply_group_damage.targets[0];
 assert.deepEqual(direct({expected:undo,amount:0,critical:false,restore:{hp:7,vitality}},13),[[3,5,10,life,null,null],0,false,[7,life]]);
 assert.deepEqual(direct({expected:undo,amount:0,critical:false,restore:{hp:7,vitality}},12),[[3,5,10,vitality,null,null],0,false,[7,vitality]]);
 const bad=structuredClone(collection);bad.campaigns.campaigns[0].encounters[0].participants[0].vitality.unexpected=true;
 assert.deepEqual(encodeCommand({...cmd,collection:bad},13).collection.collection[5][1][0][5][0][4][0][14],{...vitality,unexpected:true});assert.deepEqual(collection,before);
});

test('v14 nested character records and direct edits use exact tuples without mutating old layouts',()=>{
 const ch={version:1,name:'Test',class:'fighter',ancestry:'Human',background:'Sage',scores:[15,14,13,10,12,8],proficient:Array(18).fill(false),armor:'none',shield:false,hp:8,progression:{level:4,experience:100},secondary_classes:[{class:'cleric',level:1}],feat_decisions:[{level:4,choice:{kind:'alert'}}],biography:{personality:'A',ideals:'B',bonds:'C',flaws:'D',backstory:'E'},origin:{species:'human',size:'medium',background:'sage',languages:['common','elvish'],base_scores:[15,14,13,10,12,8],bonuses:[0,0,0,0,0,0],feature_notes:[]},inventory:[{name:'Lamp',quantity:1,charges:{maximum:3,remaining:2}}],combat:{attacks:[{weapon:0,dexterity:false,versatile:false,magic_bonus:0}],features:[{name:'Charge',maximum:2,remaining:1,recharge:'short_rest'}],modifiers:[{source:'Aid',target:'armor_class',bonus:1}]},spellbook:{entries:[{name:'Light',prepared:true}]}};
 const copy=structuredClone(ch),wire=encodeCommand({action:'inspect',character:ch},14).inspect.character;
 assert.deepEqual(wire[1],['A','B','C','D','E',null]);assert.deepEqual(wire[2],[4,100]);assert.deepEqual(wire[3],[['cleric',1]]);assert.deepEqual(wire[5],[[4,'alert']]);assert.deepEqual(wire[6],['human','medium',null,'sage',['common','elvish'],[15,14,13,10,12,8],[0,0,0,0,0,0],[]]);
 assert.deepEqual(wire[8][9],[[0,false,false,null,0,null]]);assert.deepEqual(wire[8][11],[['Charge',2,1,'short_rest',null]]);assert.deepEqual(wire[8][12],[['Aid','armor_class',null,1]]);assert.deepEqual(wire[9][0],[['Light',true]]);
 assert.deepEqual(wire[19],[['Lamp',1,null,false,false,null,null,false,[3,2]]]);assert.deepEqual(ch,copy);
 const legacy=encodeCommand({action:'inspect',character:ch},13).inspect.character;assert.deepEqual(legacy[2],ch.progression);assert.deepEqual(legacy[19],ch.inventory);assert.deepEqual(legacy[8][9],ch.combat.attacks);
 const missing=encodeCommand({action:'inspect',character:{...ch,progression:undefined}},14).inspect.character;assert.equal(missing[2],null);
 const minimal=structuredClone(ch);delete minimal.progression;assert.deepEqual(encodeCommand({action:'inspect',character:minimal},14).inspect.character[2],[1,0]);
 for(const v of [null,[],{name:'X',quantity:1,extra:1}])assert.deepEqual(encodeCommand({action:'add_item',character:ch,item:v},14).add_item.item,Array.isArray(v)?null:v);
 assert.deepEqual(encodeCommand({action:'collection',collection:{version:1,next_id:2,characters:[{id:1,character:ch}]},change:{operation:'replace',id:1,character:ch}},14).collection.change.replace.character,wire);
 assert.deepEqual(encodeCommand({action:'multiclass',character:ch,progression:ch.progression,secondary:ch.secondary_classes},14).multiclass.secondary,[['cleric',1]]);
 assert.deepEqual(encodeCommand({action:'progression',character:ch,progression:ch.progression},14).progression.progression,[4,100]);
 assert.deepEqual(encodeCommand({action:'origin',character:ch,origin:ch.origin},14).origin.origin,wire[6]);
 for(const action of ['add_item','edit_item'])assert.deepEqual(encodeCommand({action,character:ch,item:ch.inventory[0]},14)[action].item,wire[19][0]);
 for(const [operation,key,value,expected] of [['add_attack','attack',ch.combat.attacks[0],wire[8][9][0]],['edit_attack','attack',ch.combat.attacks[0],wire[8][9][0]],['add_feature','resource',ch.combat.features[0],wire[8][11][0]],['add_modifier','modifier',ch.combat.modifiers[0],wire[8][12][0]]])assert.deepEqual(encodeCommand({action:'combat',character:ch,change:{operation,[key]:value}},14).combat.change[operation][key],expected);
 assert.deepEqual(encodeCommand({action:'player_snapshot',character_id:1,collection:{version:1,next_id:2,characters:[{id:1,character:ch}]}},14).player_snapshot.collection[3][0][1],wire);
});

test('v15 typed homebrew details and snapshots preserve exact wire layout and previous adapters',()=>{
 const actions=[{name:'Pulse',effect:'Original action',attack_bonus:4,save:{ability:1,dc:12},damage:{sides:6,count:1,bonus:2},recharge_min:5},{name:'Ward',effect:'Original trait',attack_bonus:null,save:null,damage:null,kind:'trait',uses_per_day:2}];
 const details={size:'Medium',creature_type:'Construct',speed:30,abilities:[12,14,13,10,11,9],actions};
 const creature={kind:'creature',ac:12,hp:10,initiative:0,details};
 const spell={kind:'spell',level:1,school:'Evocation',ritual:false,concentration:false,details:{casting_time:'Action',range:'Touch',duration:'One minute',components:'V'}};
 const item={kind:'item',weight_quarters:1,cost_cp:2,details:{category:'Trinket',requires_attunement:false}};
 const entries=[{id:1,name:'Guardian',description:'Original',data:creature},{id:2,name:'Spell',description:'Original',data:spell},{id:3,name:'Charm',description:'Original',data:item}];
 const expectedCreature=['Medium','Construct',30,[12,14,13,10,11,9],[['Pulse','Original action',4,[1,12],[6,1,2],'action',5,null],['Ward','Original trait',null,null,null,'trait',null,2]],null,null];
 const snapshot={name:'Guardian',description:'Original',details};
 const participant={id:1,name:'Guard',ac:12,max_hp:10,hp:10,initiative:0,source:'Homebrew snapshot',homebrew_snapshot:snapshot};
 const raw={version:1,next_id:1,characters:[],library:{version:1,next_id:4,bookmarks:[],homebrew:entries},campaigns:{next_id:4,campaigns:[{id:1,name:'Campaign',notes:'',encounters:[{id:2,name:'Encounter',round:1,participants:[participant]}],templates:[{id:3,name:'Template',round:1,participants:[participant]}]}]}};
 const copy=structuredClone(raw),wire=encodeCommand({action:'collection',collection:raw,change:{operation:'inspect'}},15).collection.collection;
 assert.ok(Array.isArray(wire));assert.ok(Array.isArray(wire[4]));assert.deepEqual(wire[4][3][0][3].creature.details,expectedCreature);assert.deepEqual(wire[4][3][1][3].spell.details,['Action','Touch','One minute','V']);assert.deepEqual(wire[4][3][2][3].item.details,['Trinket',false]);
 assert.deepEqual(wire[5][1][0][5][0][4][0][10],['Guardian','Original',expectedCreature]);assert.deepEqual(wire[5][1][0][13][0][4][0][10],['Guardian','Original',expectedCreature]);assert.deepEqual(raw,copy);
 const old=encodeCommand({action:'collection',collection:raw,change:{operation:'inspect'}},14).collection.collection;assert.deepEqual(old[4][3][0][3].creature.details,details);assert.deepEqual(old[5][1][0][5][0][4][0][10],snapshot);
 for(const operation of ['add','edit'])for(const [data,kind,expected] of [[creature,'creature',expectedCreature],[spell,'spell',['Action','Touch','One minute','V']],[item,'item',['Trinket',false]]]){
  const direct=encodeCommand({action:'collection',collection:raw,change:{operation:'library',change:{operation,data,name:'Test',description:'Original'}}},15);assert.deepEqual(direct.collection.change.library.change[operation].data[kind].details,expected);
 }
 const bundle=encodeCommand({action:'collection',collection:raw,change:{operation:'library',change:{operation:'import',bundle:{format:'wayfarer-homebrew',version:1,entries,bookmarked:[]}}}},15);
 assert.deepEqual(bundle.collection.change.library.change.import.bundle[2][0][3].creature.details,expectedCreature);
 const added=encodeCommand({action:'collection',collection:raw,change:{operation:'campaign',change:{operation:'add_participant',campaign:1,encounter:2,name:'Guard',homebrew_snapshot:snapshot}}},15);
 assert.deepEqual(added.collection.change.campaign.change.add_participant.homebrew_snapshot,['Guardian','Original',expectedCreature]);
 const malformed={...creature,details:{...details,extra:1}};
 const bad=encodeCommand({action:'collection',collection:raw,change:{operation:'library',change:{operation:'add',data:malformed}}},15).collection.change.library.change.add.data.creature.details;assert.equal(bad.extra,1);assert.deepEqual(bad.actions,expectedCreature[4]);
});
test('v16 transient journey, reward and snapshot HP records retain exact typed fields and reject unknown shape',()=>{
 const journey={pace:'normal',unit:'hour',amount:2,terrain:'forest',road:false,arctic_gear:false,slower_traveler:false,travelers:[0,0,3,0,0,0]};
 const grant={campaign:1,expected_id:2,title:'Ferry',loot:'Original',recipients:[1],xp:10,coins:[0,0,0,2,0]};
 const review={campaign:1,encounter:2,participant:3,member:4,character:5,round:1,turn:3,snapshot_hp:4,sheet_hp:5,maximum:8};
 const fixtures=[
  [{action:'travel',journey},w=>w.travel.journey,journey,['normal','hour',2,'forest',false,false,false,[0,0,3,0,0,0]]],
  [{action:'collection',change:{operation:'grant_reward',grant}},w=>w.collection.change.grant_reward.grant,grant,[1,2,'Ferry','Original',[1],10,[0,0,0,2,0]]],
  [{action:'collection',change:{operation:'reconcile_snapshot_hp',review}},w=>w.collection.change.reconcile_snapshot_hp.review,review,[1,2,3,4,5,1,3,4,5,8,null]],
 ];
 for(const [cmd,get,record,expected] of fixtures){
  const before=structuredClone(cmd);
  assert.deepEqual(get(encodeCommand(cmd,16)),expected);
  assert.deepEqual(get(encodeCommand(cmd,15)),record);
  assert.deepEqual(cmd,before);
  record.extra=true;
  assert.deepEqual(get(encodeCommand(cmd,16)),record);
  delete record.extra;
 }
 review.restore_hp=3;review.turn=null;
 assert.deepEqual(fixtures[2][1](encodeCommand(fixtures[2][0],16)),[1,2,3,4,5,1,null,4,5,8,3]);
});
test('v17 retains named legacy root fields but encodes exact ordered root payloads only',()=>{
 const cases=[
  {action:'roll',sides:20,count:1,bonus:3,mode:'normal',entropy:[19]},
  {action:'travel',journey:{pace:'normal',unit:'hour',amount:1,terrain:'forest',road:false,arctic_gear:false,slower_traveler:false,travelers:[0,0,1,0,0,0]}},
  {action:'create',name:'Fixture',class:'fighter',ancestry:'Human',background:'Sage',scores:[10,10,10,10,10,10]},
  {action:'collection',collection:{version:1,next_id:1,characters:[]},change:{operation:'inspect'}},
  {action:'player_journal',collection:{version:1,next_id:1,characters:[]},campaign:1,session:2,character:3},
 ];
 for(const cmd of cases){
  const before=structuredClone(cmd),name=cmd.action;
  const legacy=encodeCommand(cmd,16)[name];
  assert.deepEqual(encodeCommand(cmd,17),{[name]:ROOT_FIELDS17[name].map(key=>legacy[key])},name);
  assert.deepEqual(cmd,before);
 }
 const wire=encodeCommand(cases[3],17);assert.equal(wire.collection[1],'inspect');
 assert.equal(encodeCommand({action:'rule_catalog'},17),'rule_catalog');
 assert.deepEqual(encodeCommand({action:'unknown',extra:1},17),{unknown:{extra:1}});
 assert.deepEqual(encodeCommand({action:'roll',extra:1},17),{roll:{extra:1}});
 assert.deepEqual(encodeCommand({action:'roll',sides:20},17),{roll:[20,undefined,undefined,undefined,undefined]});
 assert.deepEqual(encodeCommand({action:'roll',sides:20},19),{roll:{sides:20}});
 assert.deepEqual(encodeCommand({action:'__proto__',extra:1},17),{['__proto__']:{extra:1}});
});
test('v18 all campaign operations use exact ordered transient fields, including defaults and nested tags',()=>{
 const packet=change=>({action:'collection',collection:{version:1,next_id:1,characters:[]},change:{operation:'campaign',change}});
 const wire=(change,version)=>encodeCommand(packet(change),version).collection[1].campaign.change[change.operation];
 for(const [operation,keys] of Object.entries(CAMPAIGN_FIELDS18)){
  const fields=Object.fromEntries(keys.map((key,i)=>[key,key==='change'?{operation:'damage',amount:1,critical:false}:i+1]));
  const command={operation,...fields},before=structuredClone(command),legacy=wire(command,17);
  assert.deepEqual(wire(command,18),keys.map(key=>legacy[key]),operation);
  assert.deepEqual(command,before);
  const bad=wire({...command,extra:true},18);assert.equal(bad.extra,true,operation);assert.ok(!Array.isArray(bad));
 }
 const participant={operation:'add_participant',campaign:1,encounter:2,name:'Original',ac:10,max_hp:8,hp:8,initiative:0,source:'Manual'};
 const quantity=CAMPAIGN_FIELDS18.add_participant.indexOf('quantity');
 assert.equal(wire(participant,18)[quantity],1);
 assert.equal(wire({...participant,quantity:undefined},18)[quantity],1);
 assert.equal(wire({...participant,quantity:0},18)[quantity],0);
 assert.equal(wire({...participant,quantity:null},18)[quantity],null);
 // v17 and future unknown versions do not silently change the nested wire.
 assert.equal(wire(participant,17).quantity,undefined);
 assert.deepEqual(wire({operation:'vitality',campaign:1,id:1,encounter:2,change:{operation:'damage',amount:1,critical:false}},18).at(-1),{damage:{amount:1,critical:false}});
});
