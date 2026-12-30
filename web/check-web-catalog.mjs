import {legendaryLairLimit} from './src/lib/monster-tactics.mjs';
import {resolutionHints} from './src/lib/spell-resolution.mjs';
import {decodeResponse,errorId} from './src/lib/error-catalog.mjs';
import {loadErrorCatalog} from './error-catalog-build.mjs';
// Fail CI on missing, stale, incomplete or modified generated catalog data.
import assert from 'node:assert/strict';
import {CHARACTER_ACTIONS,ROOT_FIELDS17,CAMPAIGN_FIELDS18,encodeCommand} from './src/lib/command-transport.mjs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
// Prevent accidental wire-field reorder when adding to a native record.
const transportSource=await readFile('src/lib/command-transport.mjs','utf8');
const commandSource=await readFile('../crates/rules/src/lib.rs','utf8');
const commandBody=commandSource.split('pub enum Command {')[1].split('\n}')[0];
const characterActions=[...commandBody.matchAll(/\b(\w+) \{([^}]+)\}/g)].filter(m=>/\bcharacter: Character,/.test(m[2])).map(m=>m[1].replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase()).sort();
assert.deepEqual([...CHARACTER_ACTIONS].sort(),characterActions,'Exact Character record command paths');
const commandFields=Object.fromEntries([...commandBody.matchAll(/\b(\w+) \{([^}]+)\}/g)].map(m=>[m[1].replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase(),[...m[2].matchAll(/^\s*(\w+):/gm)].map(f=>f[1])]));
assert.deepEqual(ROOT_FIELDS17,commandFields,'Exact root command field order');
const campaignSource=await readFile('../crates/rules/src/campaign.rs','utf8'),campaignBody=campaignSource.split('pub enum Change {')[1].split('\n}')[0];
const campaignFields=Object.fromEntries([...campaignBody.matchAll(/\b(\w+) \{([^}]+)\}/g)].map(m=>[m[1].replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase(),[...m[2].matchAll(/^\s*(\w+):/gm)].map(f=>f[1])]));
assert.deepEqual(CAMPAIGN_FIELDS18,campaignFields,'Exact campaign command field order');



for(const [file,record,converter] of [
 ['campaign.rs','Campaign','campaign5'],['campaign.rs','Encounter','encounter5'],['campaign.rs','Participant','participant5'],
 ['maps.rs','TacticalMap','map5'],['maps.rs','Token','token5'],['campaign.rs','Campaigns','campaigns6'],
 ['collection.rs','Collection','collection6'],['collection.rs','Entry','entry6'],['lib.rs','Character','character7'],['combat.rs','Combat','combat8'],['spellcasting/mod.rs','Spellbook','spellbook8'],['campaign.rs','Session','session9'],['library.rs','Library','library9'],['campaign.rs','CombatUndo','undo9'],['campaign.rs','GroupDamageTarget','damageTarget10'],['campaign.rs','GroupHealthRestore','healthRestore10'],['campaign.rs','ActionEconomy','economy10'],['campaign.rs','SpellEffectProfile','effectProfile10'],['campaign.rs','SpellEffect','effect10'],['library.rs','HomebrewEntry','homebrew10'],['library.rs','HomebrewBundle','bundle10'],['campaign.rs','NpcProfile','npcProfile11'],['campaign.rs','Npc','npc11'],['campaign.rs','WorldProfile','worldProfile11'],['campaign.rs','WorldEntry','world11'],['campaign.rs','QuestProfile','questProfile11'],['campaign.rs','Quest','quest11'],['campaign.rs','CompanionProfile','companionProfile11'],['campaign.rs','Companion','companion11'],['campaign.rs','HandoutProfile','handoutProfile11'],['campaign.rs','Handout','handout11'],['campaign.rs','SceneProfile','sceneProfile11'],['campaign.rs','Scene','scene11'],['campaign.rs','EventProfile','eventProfile11'],['campaign.rs','TimelineEvent','event11'],['campaign.rs','PrepTask','task12'],['campaign.rs','Preparation','prep12'],['campaign.rs','PartyMember','party12'],['campaign.rs','RewardShare','share12'],['campaign.rs','Reward','reward12'],['campaign.rs','PlayerRecap','recap12'],['campaign.rs','JournalEntry','journal12'],['campaign.rs','EncounterCompletion','completion12'],['combat.rs','Vitality','vitality13'],['campaign.rs','EncounterEvent','event13'],['maps.rs','MapOverlay','overlay13'],['maps.rs','MapCellUndo','cellUndo13'],['campaign.rs','GroupDamageTarget','damageTarget13'],['progression.rs','Progression','progression14'],['progression.rs','FeatDecision','feat14'],['progression.rs','ClassLevel','classLevel14'],['combat.rs','Attack','attack14'],['combat.rs','FeatureResource','feature14'],['combat.rs','EffectModifier','modifier14'],['lib.rs','Biography','biography14'],['lib.rs','Item','item14'],['lib.rs','ItemCharges','charges14'],['origin.rs','Origin','origin14'],['spellcasting/mod.rs','SpellChoice','spellChoice14'],['library.rs','SpellDetails','spellDetails15'],['library.rs','ItemDetails','itemDetails15'],['library.rs','SavePrompt','savePrompt15'],['library.rs','DamagePrompt','damagePrompt15'],['library.rs','CreatureAction','creatureAction15'],['library.rs','CreatureDetails','creatureDetails15'],['campaign.rs','HomebrewCreatureSnapshot','snapshot15'],['exploration.rs','Journey','journey16'],['collection.rs','SnapshotHpReview','snapshotHp16'],['collection.rs','GrantReward','grantReward16']
]){
 const source=await readFile('../crates/rules/src/'+file,'utf8');
 const start=source.indexOf('pub struct '+record+' {');assert.notEqual(start,-1,record);
 const body=source.slice(start,source.indexOf('\n}',start)+2);
 const nativeFields=[...body.matchAll(/\bpub (\w+):/g)].map(m=>m[1]);
 const startJs=transportSource.indexOf('function '+converter+'(');assert.notEqual(startJs,-1,converter);
 const endJs=transportSource.indexOf('\nfunction ',startJs+1);
 const wireFields=[...transportSource.slice(startJs,endJs).matchAll(/\['(\w+)'(?:,|\])/g)].map(m=>m[1]);
 assert.deepEqual(wireFields,nativeFields,'Compact record field order: '+record);
}
const names=await readdir('dist/generated');
const catalogNames=names.filter(x=>/^catalog-[a-f0-9]{20}\.json\.gz$/.test(x));
assert.equal(catalogNames.length,1);
const packed=await readFile('dist/generated/'+catalogNames[0]);
assert.equal(catalogNames[0],'catalog-'+createHash('sha256').update(packed).digest('hex').slice(0,20)+'.json.gz');
const catalog=JSON.parse(gunzipSync(packed));
const engineNames=names.filter(x=>/^engine-[a-f0-9]{20}\.wasm$/.test(x));assert.equal(engineNames.length,1);
const {instance:{exports:ex}}=await WebAssembly.instantiate(await readFile('dist/generated/'+engineNames[0]));
assert.equal(ex.wl_transport_version(),18);
assert.deepEqual(catalog.errors,{...await loadErrorCatalog()});
function execute(cmd){
 const bytes=Buffer.from(JSON.stringify(encodeCommand(cmd,18))),ptr=ex.wl_input(bytes.length);assert.notEqual(ptr,0);
 new Uint8Array(ex.memory.buffer,ptr,bytes.length).set(bytes);
 const out=ex.wl_execute();
 return decodeResponse(JSON.parse(Buffer.from(new Uint8Array(ex.memory.buffer,out,ex.wl_output_len())).toString()),catalog.errors);
}
for(const [action,field] of [['subclass_catalog','subclasses'],['rule_catalog','rules'],['spell_catalog','spells'],['weapon_catalog','weapons']]){
 const ordinary=JSON.parse(execFileSync('cargo',['run','--quiet','--locked','--manifest-path','../Cargo.toml','-p','wayfarer-cli'],{input:JSON.stringify({action}),maxBuffer:4*1024*1024}));
 assert.equal(ordinary.kind,action);
 assert.deepEqual(catalog[field],ordinary[field],field);
 assert.deepEqual(execute({action}),{kind:'error',error:'Use the bundled web reference catalog'});
}
assert.deepEqual(execute({action:'roll',sides:20,count:1,bonus:2,mode:'normal',entropy:[19]}),{kind:'roll',roll:{dice:[20],total:22}});
for(const cmd of [
 {action:'roll',sides:1,count:1,bonus:0,mode:'normal',entropy:[0]},
 {action:'roll',sides:20,count:0,bonus:0,mode:'normal',entropy:[]},
 {action:'create',name:'',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]},
 {action:'collection',collection:{version:9,next_id:1,active:null,characters:[]},change:{operation:'inspect'}}
]){
 const ordinary=JSON.parse(execFileSync('cargo',['run','--quiet','--locked','--manifest-path','../Cargo.toml','-p','wayfarer-cli'],{input:JSON.stringify(cmd)}));
 assert.equal(ordinary.kind,'error');assert.deepEqual(execute(cmd),ordinary);
}

const spellText=JSON.parse(await readFile('reference/srd-spells.json','utf8')).spells;
assert.equal(Object.keys(resolutionHints).length,25);
for(const [name,hint] of Object.entries(resolutionHints)){
 const spell=catalog.spells.find(s=>s.name===name);
 assert.ok(spell,name);assert.equal(spell.level,hint.level,name);
 assert.ok(spellText[name].includes(hint.count+'d'+hint.sides),name);
 assert.ok(Number.isInteger(hint.page)&&hint.page>=107&&hint.page<=171,name);
}
console.log('All four compressed catalogs exactly match the native Rust API; compact WASM uses bundled data.');
// Exhaustive mechanical eligibility parity for compact class masks (the
// native catalog is the independent source). Level 20 exposes all base slots.
let checked=0;
for(const cls of ['barbarian','bard','cleric','druid','fighter','monk','paladin','ranger','rogue','sorcerer','warlock','wizard']){
 const initial=execute({action:'create',name:'Catalog verifier',class:cls,ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]});
 assert.equal(initial.kind,'sheet');
 const raised=execute({action:'progression',character:initial.sheet.character,progression:{level:20,experience:355000}});
 assert.equal(raised.kind,'sheet');
 const {character,derived}=raised.sheet;
 for(const spell of catalog.spells){
  const result=execute({action:'spellbook',character,change:{operation:'add',name:spell.name}});
  const expected=!!derived.spellcasting&&spell.classes.includes(cls)&&spell.level<=derived.spellcasting.highest_slot;
  assert.equal(result.kind==='sheet',expected,cls+' · '+spell.name);
  checked++;
 }
}
const creatures=JSON.parse(await readFile('reference/srd-creatures.json','utf8'));
for(const {name} of creatures){
 const result=execute({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'library',change:{operation:'bookmark',key:{kind:'creature',name},enabled:true}}});
 assert.equal(result.kind,'collection',name);
}
const absent=execute({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'library',change:{operation:'bookmark',key:{kind:'creature',name:'Aboleth '},enabled:true}}});
assert.equal(absent.kind,'error');
const glossary=JSON.parse(await readFile('reference/srd-glossary-index.json','utf8'));
assert.equal(glossary.length,155);
assert.deepEqual(catalog.rules.map(({key,term,page,end_page,category})=>({key,term,page,end_page,category})),glossary);
const ruleKeys=new Set(glossary.map(r=>r.key));
for(const rule of catalog.rules){
 assert.ok(rule.text&&rule.related.every(key=>ruleKeys.has(key)&&key!==rule.key));
 const result=execute({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'library',change:{operation:'bookmark',key:{kind:'rule',key:rule.key},enabled:true}}});
 assert.equal(result.kind,'collection',rule.key);
}
function raw(json){const bytes=Buffer.from(json),ptr=ex.wl_input(bytes.length);new Uint8Array(ex.memory.buffer,ptr,bytes.length).set(bytes);const out=ex.wl_execute();return JSON.parse(Buffer.from(new Uint8Array(ex.memory.buffer,out,ex.wl_output_len())).toString())}
for(const input of [
 '{"roll":{"sides":20,"sides":4,"count":1,"bonus":0,"mode":"normal","entropy":[0]}}',
 '{"roll":{"sides":20,"count":1,"bonus":0,"mode":"normal","entropy":[0],"extra":true}}',
 '{"roll":{"sides":20,"count":1,"bonus":0,"mode":"normal","entropy":[0]},"rule_catalog":null}',
 '{"collection":{"collection":{"version":1,"next_id":1,"active":null,"characters":[]},"change":{"inspect":{"extra":true}}}}',
 '{"action":"roll","sides":20,"count":1,"bonus":0,"mode":"normal","entropy":[0]}'
])assert.equal(raw(input).kind,'error',input);
for(const input of [
 '{"roll":[20,1,0,"normal",[0]],"roll":[4,1,0,"normal",[0]]}',
 '{"roll":[20,1,0,"normal",[0]],"rule_catalog":null}',
 JSON.stringify(encodeCommand({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'inspect',extra:true}},18)),
 '{"advancement":[null,{"select":{"level":4,"choice":"alert"}}]}'
])assert.equal(raw(input).kind,'error',input);
assert.equal(raw('{}').error,'WL:'+errorId('Invalid command or character document'));
assert.equal(decodeResponse(raw('{}'),catalog.errors).error,'Invalid command or character document');
console.log('155 glossary keys and exact provenance; malformed external commands rejected; compact error catalog matches all literals.');
const lairRows=creatures.flatMap(c=>c.features.filter(f=>f.name==='Legendary action uses (base)').map(f=>({name:c.name,limit:legendaryLairLimit(c.stats,f.limit)})));
assert.equal(lairRows.length,30);assert.equal(lairRows.filter(r=>r.limit===4).length,27);
assert.deepEqual(lairRows.filter(r=>r.limit===null).map(r=>r.name).sort(),['Solar','Tarrasque','Unicorn']);
console.log(checked+' spell/class eligibility checks and '+creatures.length+' compact creature identities passed.');

function native(cmd){return JSON.parse(execFileSync('cargo',['run','--quiet','--locked','--manifest-path','../Cargo.toml','-p','wayfarer-cli'],{input:JSON.stringify(cmd),maxBuffer:4*1024*1024}))}
const campaignCases18=new Map();
function parity(cmd){
 const ordinary=native(cmd), before=JSON.stringify(cmd),compact=execute(cmd);
 assert.deepEqual(compact,ordinary,JSON.stringify(cmd).slice(0,300));assert.equal(JSON.stringify(cmd),before);
 assert.notEqual(compact.kind,'error',JSON.stringify(cmd).slice(0,300));if(cmd.action==='collection'&&['campaign','campaign_timed'].includes(cmd.change.operation))campaignCases18.set(cmd.change.change.operation,structuredClone(cmd));return compact;
}
let tagged=parity({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'inspect'}}).view.collection;
const changeTagged=change=>{tagged=parity({action:'collection',collection:tagged,change}).view.collection};
let h=parity({action:'create',name:'Tagged hero',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]}).sheet.character;
h=parity({action:'progression',character:h,progression:{level:20,experience:355000}}).sheet.character;
for(const [level,choice] of [[4,{kind:'asi',bonuses:[2,0,0,0,0,0]}],[6,{kind:'grappler',ability:1}],[8,{kind:'alert'}],[12,{kind:'savage_attacker'}],[14,{kind:'skilled',skills:[0,1,2]}],[16,{kind:'manual',name:'GM approved choice'}]]){
 h=parity({action:'advancement',character:h,change:{operation:'select',level,choice}}).sheet.character;
}
changeTagged({operation:'add',character:h});
changeTagged({operation:'campaign',change:{operation:'add_campaign',name:'Tagged campaign'}});
const cid=tagged.campaigns.campaigns[0].id;
changeTagged({operation:'campaign_timed',timestamp_ms:0,change:{operation:'set_dm_pins',campaign:cid,pins:[{kind:'note',title:'Note',body:'Original words'},{kind:'rule',key:'ability-check'},{kind:'roll',title:'Check',sides:20,count:1,bonus:0,mode:'normal'}]}});
changeTagged({operation:'campaign',change:{operation:'add_party_member',campaign:cid,name:'Tagged hero',character_id:tagged.characters[0].id}});
for(const data of [{kind:'spell',level:1,school:'Evocation',ritual:false,concentration:false},{kind:'item',weight_quarters:4,cost_cp:1},{kind:'creature',ac:12,hp:3,initiative:0},{kind:'feat',category:'general',prerequisite:'Level 4+',repeatable:false},{kind:'rule'},{kind:'roll',sides:20,count:1,bonus:0,mode:'normal',table:false}]){
 changeTagged({operation:'library',change:{operation:'add',name:'Example '+data.kind,description:'Original example',data}});
}
const typedDetails={size:'Medium',creature_type:'Construct',speed:30,abilities:[12,14,13,10,11,9],legendary_uses:3,lair_legendary_uses:4,actions:[{name:'Ward',effect:'Original trait.',kind:'trait',uses_per_day:2,attack_bonus:null,save:null,damage:null},{name:'Spore',effect:'Original action.',recharge_min:5,attack_bonus:null,save:null,damage:null},{name:'Regrow',effect:'Original legendary action.',kind:'legendary_action',attack_bonus:null,save:null,damage:null}]};
changeTagged({operation:'library',change:{operation:'add',name:'Typed guardian',description:'Original typed example',data:{kind:'creature',ac:14,hp:20,initiative:1,details:typedDetails}}});
changeTagged({operation:'campaign',change:{operation:'add_encounter',campaign:cid,name:'Typed encounter'}});
const encounterId=tagged.campaigns.campaigns[0].encounters[0].id;
changeTagged({operation:'campaign',change:{operation:'add_participant',campaign:cid,encounter:encounterId,name:'Guardian',ac:14,max_hp:20,hp:20,initiative:1,source:'Homebrew snapshot',homebrew_snapshot:{name:'Typed guardian',description:'Original typed example',details:typedDetails}}});
assert.deepEqual(tagged.campaigns.campaigns[0].encounters[0].participants[0].homebrew_snapshot.details,typedDetails);
changeTagged({operation:'campaign',change:{operation:'add_participant',campaign:cid,encounter:encounterId,name:'Wolf',ac:12,max_hp:11,hp:11,initiative:2,source:'SRD creature',creature:'Wolf',xp:50,quantity:3}});
const wolves=tagged.campaigns.campaigns[0].encounters[0].participants.filter(p=>p.creature==='Wolf');
assert.equal(wolves.length,3);
changeTagged({operation:'campaign',change:{operation:'group_initiative',campaign:cid,encounter:encounterId,ids:wolves.map(p=>p.id),initiative:17}});
assert.deepEqual(tagged.campaigns.campaigns[0].encounters[0].participants.filter(p=>p.creature==='Wolf').map(p=>p.initiative),[17,17,17]);

for(const key of [{kind:'spell',name:'Fire Bolt'},{kind:'creature',name:'Aboleth'},{kind:'weapon',index:0},{kind:'rule',key:'ability-check'},{kind:'homebrew',id:tagged.library.homebrew[0].id}]){
 changeTagged({operation:'library',change:{operation:'bookmark',key,enabled:true}});
}
changeTagged({operation:'campaign',change:{operation:'add_map',campaign:cid,name:'Layered',width:4,height:4,feet:5,layout:''}});
const layeredId=tagged.campaigns.campaigns[0].maps[0].id;
changeTagged({operation:'campaign',change:{operation:'set_map_overlay',campaign:cid,map:layeredId,x:1,y:2,obstacle:true,elevation:-15}});
assert.deepEqual(parity({action:'player_map',collection:tagged,campaign:cid,map:layeredId}).map.overlays,[{cell:9,obstacle:true,elevation:-15}]);
changeTagged({operation:'campaign',change:{operation:'set_map_fog',campaign:cid,map:layeredId,cell:[1,2],hidden:true}});
assert.equal(parity({action:'player_map',collection:tagged,campaign:cid,map:layeredId}).map.overlays,undefined);
// Multi-target condition updates are independent of initiative and HP.
const targetWolves=wolves.slice(0,2).map(p=>p.id);
changeTagged({operation:'campaign',change:{operation:'set_group_condition',campaign:cid,encounter:encounterId,ids:targetWolves,condition:'poisoned',rounds:3}});
const conditionRoster=tagged.campaigns.campaigns[0].encounters[0].participants;
for(const id of targetWolves)assert.deepEqual(conditionRoster.find(p=>p.id===id).conditions,[['poisoned',3]]);
assert.equal(conditionRoster.find(p=>p.id===wolves[2].id).conditions,undefined);
const badGroup={action:'collection',collection:tagged,change:{operation:'campaign',change:{operation:'set_group_condition',campaign:cid,encounter:encounterId,ids:[targetWolves[0],targetWolves[0]],condition:'poisoned',rounds:0}}};
assert.equal(execute(badGroup).kind,'error');assert.equal(native(badGroup).kind,'error');
changeTagged({operation:'campaign',change:{operation:'set_group_condition',campaign:cid,encounter:encounterId,ids:[targetWolves[0]],condition:'poisoned',rounds:null}});
assert.equal(tagged.campaigns.campaigns[0].encounters[0].participants.find(p=>p.id===targetWolves[0]).conditions,undefined);
const healthSnapshot=p=>({id:p.id,hp:p.hp,initiative:p.initiative,vitality:{temporary_hp:0,successes:0,failures:0,stable:false,dead:false,...p.vitality},death_saves:p.death_saves??null,economy:p.economy??null});
const initialDamage=tagged.campaigns.campaigns[0].encounters[0],healthBefore=initialDamage.participants.slice(0,2).map(healthSnapshot);
const applyDamage={operation:'apply_group_damage',campaign:cid,encounter:encounterId,round:initialDamage.round,turn:initialDamage.turn,targets:healthBefore.map((expected,i)=>({expected,amount:i+1,critical:false}))};
const rawDamageWire=encodeCommand({action:'collection',collection:tagged,change:{operation:'campaign',change:applyDamage}},18);
for(const expected of [true,false])for(const extra of [true,false]){
 const malformed=structuredClone(rawDamageWire),t=malformed.collection[1].campaign.change.apply_group_damage[4][0],record=expected?t[0]:t;
 if(extra)record.push(0);else record.pop();assert.equal(raw(JSON.stringify(malformed)).kind,'error');
}
changeTagged({operation:'campaign',change:applyDamage});
const healthAfter=tagged.campaigns.campaigns[0].encounters[0].participants.slice(0,2).map(healthSnapshot);
assert.equal(healthAfter[0].hp,healthBefore[0].hp-1);assert.equal(healthAfter[1].hp,healthBefore[1].hp-2);
const staleDamage={action:'collection',collection:tagged,change:{operation:'campaign',change:applyDamage}};assert.equal(execute(staleDamage).kind,'error');assert.equal(native(staleDamage).kind,'error');
const reversal={...applyDamage,targets:healthAfter.map((expected,i)=>({expected,amount:0,critical:false,restore:{hp:healthBefore[i].hp,vitality:healthBefore[i].vitality}}))};
changeTagged({operation:'campaign',change:reversal});
assert.deepEqual(tagged.campaigns.campaigns[0].encounters[0].participants.slice(0,2).map(healthSnapshot),healthBefore);
const staleReversal={action:'collection',collection:tagged,change:{operation:'campaign',change:reversal}};
assert.equal(execute(staleReversal).kind,'error');assert.equal(native(staleReversal).kind,'error');

// Linked map edits are atomic in both transports; reverse restores both fields.
const guardian=tagged.campaigns.campaigns[0].encounters[0].participants.find(p=>p.name==='Guardian').id;
const movementTracker={action:true,bonus:false,reaction:true,movement_limit:30,movement_used:5};
const changeMap=change=>changeTagged({operation:'campaign',change:{campaign:cid,map:layeredId,...change}});
changeMap({operation:'add_map_token',name:'Mapped guardian',x:0,y:0,size:1,color:'ally'});
const tokenId=tagged.campaigns.campaigns[0].maps[0].tokens[0].id;
changeMap({operation:'link_map_encounter',encounter:encounterId});
changeMap({operation:'link_map_token',id:tokenId,participant:guardian});
changeTagged({operation:'campaign',change:{operation:'set_action_economy',campaign:cid,encounter:encounterId,id:guardian,economy:movementTracker}});
const paired={operation:'set_tracked_map_position',id:tokenId,encounter:encounterId,participant:guardian,from:[0,0],to:[3,3],expected:movementTracker,movement_used:20,round:1,turn:null};
changeMap(paired);
assert.equal(tagged.campaigns.campaigns[0].maps[0].tokens[0].x,3);
assert.equal(tagged.campaigns.campaigns[0].encounters[0].participants.find(p=>p.id===guardian).economy.movement_used,20);
const staleMove={action:'collection',collection:tagged,change:{operation:'campaign',change:{campaign:cid,map:layeredId,...paired}}};
assert.equal(execute(staleMove).kind,'error');assert.equal(native(staleMove).kind,'error');
changeMap({...paired,from:[3,3],to:[0,0],expected:{...movementTracker,movement_used:20},movement_used:5});
assert.equal(tagged.campaigns.campaigns[0].maps[0].tokens[0].x,0);
// Objects with unknown fields must not be silently shortened into valid tuples.
const badRecord=structuredClone(tagged);badRecord.campaigns.campaigns[0].unexpected=true;
assert.equal(execute({action:'collection',collection:badRecord,change:{operation:'inspect'}}).kind,'error');assert.equal(native({action:'collection',collection:badRecord,change:{operation:'inspect'}}).kind,'error');
const positional=encodeCommand({action:'collection',collection:tagged,change:{operation:'inspect'}},18);
for(const extra of [true,false]){const malformed=structuredClone(positional);const record=malformed.collection[0][5][1][0];if(extra)record.push(0);else record.pop();assert.equal(raw(JSON.stringify(malformed)).kind,'error')}
// Direct legacy Character defaults and tuple shape are identical to native.
const legacyHero=structuredClone(h);
for(const name of ['biography','progression','secondary_classes','subclasses','feat_decisions','origin','class_training','combat','spellbook','next_container_id'])delete legacyHero[name];
legacyHero.hp=1;
assert.deepEqual(parity({action:'inspect',character:legacyHero}).sheet.character, native({action:'inspect',character:legacyHero}).sheet.character);
const badHero={...h,unknown:true};assert.equal(execute({action:'inspect',character:badHero}).kind,'error');assert.equal(native({action:'inspect',character:badHero}).kind,'error');
for(const extra of [true,false]){const bad=structuredClone(positional);const char=bad.collection[0][3][0][1];if(extra)char.push(0);else char.pop();assert.equal(raw(JSON.stringify(bad)).kind,'error')}
// Legacy omitted/partial nested defaults and malformed tuple records.
const minimalNested={...legacyHero,combat:{temporary_hp:1},spellbook:{}};
assert.equal(parity({action:'inspect',character:minimalNested}).sheet.character.combat.temporary_hp,1);
for(const [key,index] of [['combat',8],['spellbook',9]]){
 const bad={...h,[key]:{unknown:true}};
 assert.equal(execute({action:'inspect',character:bad}).kind,'error');assert.equal(native({action:'inspect',character:bad}).kind,'error');
 for(const extra of [true,false]){
  const malformed=structuredClone(positional);const fields=malformed.collection[0][3][0][1][index];if(extra)fields.push(0);else fields.pop();
  assert.equal(raw(JSON.stringify(malformed)).kind,'error');
 }
}
const missingHero=structuredClone(h);delete missingHero.name;assert.equal(execute({action:'inspect',character:missingHero}).kind,'error');assert.equal(native({action:'inspect',character:missingHero}).kind,'error');
changeTagged({operation:'campaign',change:{operation:'add_session',campaign:cid,date:'2026-12-30',title:'Journal fixture',notes:'Private'}});
const sid=tagged.campaigns.campaigns[0].sessions[0].id;
changeTagged({operation:'campaign',change:{operation:'set_player_recap',campaign:cid,session:sid,text:'Public recap'}});
assert.equal(parity({action:'player_journal',collection:tagged,campaign:cid,session:sid,character:tagged.characters[0].id}).journal.recap,'Public recap');
const sessionWire=encodeCommand({action:'collection',collection:tagged,change:{operation:'inspect'}},18);
for(const [record,index] of [['library',4],['session',6]])for(const extra of [true,false]){
 const bad=structuredClone(sessionWire),c=bad.collection[0];
 const tuple=record==='library'?c[index]:c[5][1][0][index][0];if(extra)tuple.push(0);else tuple.pop();assert.equal(raw(JSON.stringify(bad)).kind,'error');
}
const unknownSession=structuredClone(tagged);unknownSession.campaigns.campaigns[0].sessions[0].unknown=true;
assert.equal(execute({action:'collection',collection:unknownSession,change:{operation:'inspect'}}).kind,'error');assert.equal(native({action:'collection',collection:unknownSession,change:{operation:'inspect'}}).kind,'error');
const hb=parity({action:'homebrew_export',collection:tagged}).bundle;
const prior=tagged;
changeTagged({operation:'library',change:{operation:'import',bundle:hb}});
const bundle=structuredClone(prior);bundle.library={version:1,next_id:1,bookmarks:[],homebrew:[]};
changeTagged({operation:'import_campaign',bundle});
assert.equal(tagged.campaigns.campaigns.length,2);
for(const malformed of [
 {kind:'alert',unexpected:1},{kind:'skilled',skills:[0,0,0]}
]){
 const cmd={action:'advancement',character:h,change:{operation:'select',level:19,choice:malformed}};
 const result=execute(cmd),ordinary=native(cmd);assert.equal(result.kind,'error');assert.equal(ordinary.kind,'error');if(malformed.kind==='skilled')assert.deepEqual(result,ordinary);
}
assert.equal(raw('{"advancement":{"character":null,"change":{"select":{"level":4,"choice":"alert"}}}}').kind,'error');
console.log('Compact v18 tagged/tuple document parity: all feat, homebrew, reference and DM pin variants, two import paths, exact original JSON and malformed rejection.');

// A populated independent campaign exercises direct command, saved-document,
// export/import and malformed paths for every newly compacted record.
let profileCollection=parity({action:'collection',collection:{version:1,next_id:1,characters:[]},change:{operation:'inspect'}}).view.collection;
const profileChange=change=>{profileCollection=parity({action:'collection',collection:profileCollection,change:{operation:'campaign',change}}).view.collection};
profileChange({operation:'add_campaign',name:'Profile fixtures'});const profileCid=profileCollection.campaigns.campaigns[0].id;
profileChange({operation:'add_session',campaign:profileCid,date:'2026-12-30',title:'Ferry',notes:'Private'});
const profileSid=profileCollection.campaigns.campaigns[0].sessions[0].id;
const profileFixtures=[
 ['set_npc',{name:'Keeper',role:'Guide',location:'Bridge',attitude:'friendly',notes:'Private',party_member:null}],
 ['set_world_entry',{kind:'location',name:'Bridge',notes:'Fog',related:null,relationship:''}],
 ['set_quest',{name:'Cross',notes:'Clue',reward:'Passage',status:'open'}],
 ['set_companion',{name:'Mote',owner:null,summoned:false,ac:12,max_hp:9,initiative:1,creature:null,notes:''}],
 ['set_handout',{title:'Ticket',body:'Pass',private_notes:'Private'}],
 ['set_scene',{title:'Ferry',minutes:20,notes:'Private',encounter:null}],
 ['set_event',{title:'Board',world_time:'Dawn',notes:'Private',quest:null,encounter:null}],
];
for(const [operation,profile] of profileFixtures){
 const session=['set_handout','set_scene','set_event'].includes(operation)?{session:profileSid}:{};
 const change={operation,campaign:profileCid,id:null,profile,...session};
 const command={action:'collection',collection:profileCollection,change:{operation:'campaign',change}};
 const wire=encodeCommand(command,18);
 for(const extra of [true,false]){
  const malformed=structuredClone(wire),tuple=malformed.collection[1].campaign.change[operation][CAMPAIGN_FIELDS18[operation].indexOf('profile')];
  if(extra)tuple.push(0);else tuple.pop();assert.equal(raw(JSON.stringify(malformed)).kind,'error',operation);
 }
 const bad={...command,change:{operation:'campaign',change:{...change,profile:{...profile,unexpected:true}}}};
 assert.equal(execute(bad).kind,'error');assert.equal(native(bad).kind,'error');
 profileChange(change);
}
const allProfiles={action:'collection',collection:profileCollection,change:{operation:'inspect'}};
parity(allProfiles);
const profileWire=encodeCommand(allProfiles,18);
// Direct wrapper/profile malformed-length rejection in all seven locations.
for(const [sessionIndex,index] of [[null,8],[null,10],[null,11],[null,12],[0,4],[0,5],[0,6]])for(const nested of [true,false])for(const extra of [true,false]){
 const bad=structuredClone(profileWire),campaign=bad.collection[0][5][1][0];
 const record=(sessionIndex===null?campaign:campaign[6][sessionIndex])[index][0],tuple=nested?record[1]:record;
 if(extra)tuple.push(0);else tuple.pop();assert.equal(raw(JSON.stringify(bad)).kind,'error');
}
const independent=parity({action:'collection',collection:profileCollection,change:{operation:'import_campaign',bundle:profileCollection}}).view.collection;
assert.equal(independent.campaigns.campaigns.length,2);
assert.equal(independent.campaigns.campaigns[1].sessions[0].handouts[0].profile.private_notes,'Private');
console.log('All seven campaign/session profile and wrapper paths match native response and reject malformed wire lengths.');

// Populated native/compact auxiliary records: own campaign only.
const auxHero=parity({action:'create',name:'Auxiliary hero',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]}).sheet.character;
profileCollection=parity({action:'collection',collection:profileCollection,change:{operation:'add',character:auxHero}}).view.collection;
const auxId=profileCollection.characters[0].id;
profileChange({operation:'add_party_member',campaign:profileCid,name:'Auxiliary hero',character_id:auxId});
profileChange({operation:'set_prep',campaign:profileCid,agenda:'Private plan',brief:'Public brief'});
profileChange({operation:'add_prep_task',campaign:profileCid,title:'Draw map'});
const auxQuest=profileCollection.campaigns.campaigns[0].quests[0].id;
profileChange({operation:'set_objective',campaign:profileCid,quest:auxQuest,id:null,title:'Get ferry ticket',done:false});
profileChange({operation:'set_player_recap',campaign:profileCid,session:profileSid,text:'Public recap'});
profileChange({operation:'set_player_journal',campaign:profileCid,session:profileSid,character:auxId,notes:'Private player notes'});
profileChange({operation:'acknowledge_player_recap',campaign:profileCid,session:profileSid,character:auxId,revision:1});
profileChange({operation:'add_encounter',campaign:profileCid,name:'Completed ferry encounter'});
const auxEncounter=profileCollection.campaigns.campaigns[0].encounters[0].id;
profileChange({operation:'finish_encounter',campaign:profileCid,encounter:auxEncounter,notes:'Safely crossed'});
profileCollection=parity({action:'collection',collection:profileCollection,change:{operation:'grant_reward',grant:{campaign:profileCid,expected_id:profileCollection.campaigns.next_id,title:'Ferry reward',loot:'Original notes',recipients:[auxId],xp:15,coins:[0,0,0,2,0]}}}).view.collection;
const auxCommand={action:'collection',collection:profileCollection,change:{operation:'inspect'}},auxWire=encodeCommand(auxCommand,18);
parity(auxCommand);
const paths=[
 c=>c[5][0][9],c=>c[6][0][7],c=>c[6][0][8][0],c=>c[7][0],c=>c[9],c=>c[9][2][0],c=>c[12][0][2][0],c=>c[14][0],c=>c[14][0][3][0]
];
for(const path of paths)for(const extra of [true,false]){
 const bad=structuredClone(auxWire),tuple=path(bad.collection[0][5][1][0]);if(extra)tuple.push(0);else tuple.pop();assert.equal(raw(JSON.stringify(bad)).kind,'error');
}
const malformedAux=structuredClone(profileCollection);malformedAux.campaigns.campaigns[0].prep.unexpected=true;
const badAux={...auxCommand,collection:malformedAux};assert.equal(execute(badAux).kind,'error');assert.equal(native(badAux).kind,'error');
assert.deepEqual(parity({action:'player_journal',collection:profileCollection,campaign:profileCid,session:profileSid,character:auxId}).journal.notes,'Private player notes');
console.log('All auxiliary roster, rewards, prep, recap, journal and completion tuple layouts retain exact native response and strict malformed rejection.');

// Explicit positive snapshot HP reconciliation uses the same native collection
// operation in both transports, with no identity inference or other writes.
profileChange({operation:'add_encounter',campaign:profileCid,name:'Health comparison encounter'});
const hpEncounter=profileCollection.campaigns.campaigns[0].encounters.find(e=>e.name==='Health comparison encounter').id;
const hpEntry=profileCollection.characters.find(ch=>ch.id===auxId),hpMax=parity({action:'inspect',character:hpEntry.character}).sheet.derived.max_hp;
const hpMember=profileCollection.campaigns.campaigns[0].party.find(m=>m.character_id===auxId).id;
profileChange({operation:'add_participant',campaign:profileCid,encounter:hpEncounter,name:hpEntry.character.name,ac:12,max_hp:hpMax,hp:hpEntry.character.hp-1,initiative:10,source:'Character snapshot'});
const hpSnapshot=profileCollection.campaigns.campaigns[0].encounters.find(e=>e.id===hpEncounter),hpParticipant=hpSnapshot.participants[0];
const hpChange={operation:'reconcile_snapshot_hp',review:{campaign:profileCid,encounter:hpEncounter,participant:hpParticipant.id,member:hpMember,character:auxId,round:hpSnapshot.round,turn:hpSnapshot.turn,snapshot_hp:hpParticipant.hp,sheet_hp:hpEntry.character.hp,maximum:hpMax}};
const hpBefore=structuredClone(profileCollection),hpCommand={action:'collection',collection:profileCollection,change:hpChange};
const hpAfter=parity(hpCommand).view.collection,hpExpected=structuredClone(hpBefore);hpExpected.characters.find(ch=>ch.id===auxId).character.hp=hpParticipant.hp;
assert.deepEqual(hpAfter,hpExpected);
const staleHp={...hpCommand,collection:hpAfter};assert.equal(execute(staleHp).kind,'error');assert.equal(native(staleHp).kind,'error');
const unknownHp={...hpCommand,change:{...hpChange,review:{...hpChange.review,extra:true}}};assert.equal(execute(unknownHp).kind,'error');assert.equal(native(unknownHp).kind,'error');
console.log('Explicit reviewed HP correction matches native/compact transports, with strict stale/malformed rejection.');

const hpUndo={operation:'reconcile_snapshot_hp',review:{...hpChange.review,sheet_hp:hpParticipant.hp,restore_hp:hpEntry.character.hp}};
const hpRestored=parity({action:'collection',collection:hpAfter,change:hpUndo}).view.collection;
assert.deepEqual(hpRestored,hpBefore);
const hpUndoStale={action:'collection',collection:hpRestored,change:hpUndo};assert.equal(execute(hpUndoStale).kind,'error');assert.equal(native(hpUndoStale).kind,'error');
const hpUndoInvalid={action:'collection',collection:hpAfter,change:{...hpUndo,review:{...hpUndo.review,restore_hp:hpMax+1}}};assert.equal(execute(hpUndoInvalid).kind,'error');assert.equal(native(hpUndoInvalid).kind,'error');
console.log('Exact sheet HP reversal retains native/compact parity, rejects stale and invalid restore values.');

// Exact native/compact defaults, populated vitality/history/map layers and
// strict rejection of malformed nested v13 records.
profileChange({operation:'add_encounter',campaign:profileCid,name:'Codec life and layers'});
const lifeEnc=profileCollection.campaigns.campaigns[0].encounters.find(e=>e.name==='Codec life and layers').id;
profileChange({operation:'add_participant',campaign:profileCid,encounter:lifeEnc,name:'Fixture guard',ac:12,max_hp:10,hp:5,initiative:10,source:'Manual'});
const lifeId=profileCollection.campaigns.campaigns[0].encounters.find(e=>e.id===lifeEnc).participants[0].id;
profileCollection=parity({action:'collection',collection:profileCollection,change:{operation:'campaign_timed',timestamp_ms:123456,change:{operation:'vitality',campaign:profileCid,encounter:lifeEnc,id:lifeId,change:{operation:'temporary_hp',amount:2}}}}).view.collection;
profileChange({operation:'add_map',campaign:profileCid,name:'Life layers',width:6,height:6,feet:5,layout:''});
const lifeMap=profileCollection.campaigns.campaigns[0].maps.find(m=>m.name==='Life layers').id;
profileChange({operation:'set_map_overlay',campaign:profileCid,map:lifeMap,x:2,y:2,obstacle:true,elevation:3});
const lifeC=profileCollection.campaigns.campaigns[0],lifeIndex=lifeC.encounters.findIndex(e=>e.id===lifeEnc),mapIndex=lifeC.maps.findIndex(m=>m.id===lifeMap),lifeE=lifeC.encounters[lifeIndex],lifeBefore=healthSnapshot(lifeE.participants[0]);
const lifeWire=encodeCommand({action:'collection',collection:profileCollection,change:{operation:'inspect'}},18);
const paths13=[
 c=>c[5][lifeIndex][4][0][14],c=>c[5][lifeIndex][6][3],c=>c[5][lifeIndex][8][0],c=>c[15][mapIndex][9][0],c=>c[15][mapIndex][10],c=>c[15][mapIndex][10][1]
];
for(const path of paths13)for(const extra of [true,false]){
 const bad=structuredClone(lifeWire),tuple=path(bad.collection[0][5][1][0]);if(extra)tuple.push(0);else tuple.pop();assert.equal(raw(JSON.stringify(bad)).kind,'error');
}
const lifeChange={operation:'apply_group_damage',campaign:profileCid,encounter:lifeEnc,round:lifeE.round,turn:lifeE.turn,targets:[{expected:lifeBefore,amount:1,critical:false}]};
profileChange(lifeChange);const lifeAfter=healthSnapshot(profileCollection.campaigns.campaigns[0].encounters[lifeIndex].participants[0]);
const lifeUndo={...lifeChange,targets:[{expected:lifeAfter,amount:0,critical:false,restore:{hp:lifeBefore.hp,vitality:lifeBefore.vitality}}]};
const undoWire13=encodeCommand({action:'collection',collection:profileCollection,change:{operation:'campaign',change:lifeUndo}},18);
for(const path of [t=>t[0][3],t=>t[3][1]])for(const extra of [true,false]){
 const bad=structuredClone(undoWire13),tuple=path(bad.collection[1].campaign.change.apply_group_damage[4][0]);if(extra)tuple.push(0);else tuple.pop();assert.equal(raw(JSON.stringify(bad)).kind,'error');
}
profileChange(lifeUndo);assert.deepEqual(healthSnapshot(profileCollection.campaigns.campaigns[0].encounters[lifeIndex].participants[0]),lifeBefore);
const partial=structuredClone(profileCollection);partial.campaigns.campaigns[0].encounters[lifeIndex].participants[0].vitality={temporary_hp:2};parity({action:'collection',collection:partial,change:{operation:'inspect'}});
console.log('v13 vitality/history/map layer native parity, exact reversal and strict nested malformed tuple rejection.');

// Exact populated native records and all newly compacted direct edit fields.
const c14=JSON.parse(await readFile('../crates/rules/tests/fixtures/reedwater-campaign.json','utf8')).collection;
let hero14=parity({action:'create',name:'Nested codec hero',class:'fighter',ancestry:'Human',background:'Sage',scores:[15,14,13,10,12,8]}).sheet.character;
const direct14=(command,path)=>{
 const wire=encodeCommand(command,18);
 for(const extra of [false,true]){
  const bad=structuredClone(wire),record=path(bad);assert.ok(Array.isArray(record));
  if(extra)record.push(0);else record.pop();assert.equal(raw(JSON.stringify(bad)).kind,'error');
 }
 return parity(command).sheet.character;
};
hero14=direct14({action:'progression',character:hero14,progression:{level:4,experience:2700}},w=>w.progression[1]);
hero14=parity({action:'advancement',character:hero14,change:{operation:'select',level:4,choice:{kind:'alert'}}}).sheet.character;
hero14=direct14({action:'add_item',character:hero14,item:{name:'Charge lamp',quantity:1,charges:{maximum:3,remaining:2}}},w=>w.add_item[1]);
hero14=direct14({action:'edit_item',character:hero14,index:0,item:{name:'Charge lamp',quantity:1,charges:{maximum:3,remaining:1}}},w=>w.edit_item[2][8]);
hero14=direct14({action:'combat',character:hero14,change:{operation:'add_attack',attack:{weapon:0,dexterity:false,versatile:false,magic_bonus:0,training_override:null}}},w=>w.combat[1].add_attack.attack);
hero14=direct14({action:'combat',character:hero14,change:{operation:'edit_attack',index:0,attack:{weapon:0,dexterity:false,versatile:false,magic_bonus:1,training_override:null}}},w=>w.combat[1].edit_attack.attack);
hero14=direct14({action:'combat',character:hero14,change:{operation:'add_feature',resource:{name:'Fixture charge',maximum:2,remaining:1,recharge:'short_rest'}}},w=>w.combat[1].add_feature.resource);
hero14=direct14({action:'combat',character:hero14,change:{operation:'add_modifier',modifier:{source:'Fixture ward',target:'armor_class',bonus:1}}},w=>w.combat[1].add_modifier.modifier);
hero14.biography={personality:'Curious',ideals:'Fairness',bonds:'Crew',flaws:'Impulsive',backstory:'River traveler'};
for(const path of [w=>w.inspect[0][1],w=>w.inspect[0][2],w=>w.inspect[0][5][0],w=>w.inspect[0][8][9][0],w=>w.inspect[0][8][11][0],w=>w.inspect[0][8][12][0],w=>w.inspect[0][19][0],w=>w.inspect[0][19][0][8]])direct14({action:'inspect',character:hero14},path);
let mixed14=parity({action:'create',name:'Nested mixed',class:'fighter',ancestry:'Human',background:'Sage',scores:[15,14,13,10,12,8]}).sheet.character;
mixed14=direct14({action:'multiclass',character:mixed14,progression:{level:3,experience:900},secondary:[{class:'rogue',level:1}]},w=>w.multiclass[2][0]);
direct14({action:'inspect',character:mixed14},w=>w.inspect[0][3][0]);
let originHero14=parity({action:'create',name:'Nested origin',class:'wizard',ancestry:'Human',background:'Sage',scores:[10,10,10,10,10,10]}).sheet.character;
originHero14=direct14({action:'origin',character:originHero14,origin:{species:'elf',size:'medium',elf_lineage:'wood',background:'sage',languages:['dwarvish','elvish'],base_scores:[10,10,10,10,10,10],bonuses:[0,0,1,2,0,0],feature_notes:['My feat']}},w=>w.origin[1]);
direct14({action:'inspect',character:originHero14},w=>w.inspect[0][6]);
const caster14=c14.characters.find(e=>e.character.spellbook.entries.length).character;
direct14({action:'inspect',character:caster14},w=>w.inspect[0][9][0][0]);
parity({action:'collection',collection:c14,change:{operation:'inspect'}});
const old14=structuredClone(hero14);delete old14.progression;old14.feat_decisions=[];old14.hp=1;parity({action:'inspect',character:old14});
for(const [edit,operation] of [[{item:{name:'X',quantity:1,extra:1}},'add_item'],[{progression:{level:4,experience:0,extra:1}},'progression']]){
 const cmd={action:operation,character:hero14,...edit};assert.equal(execute(cmd).kind,'error');assert.equal(native(cmd).kind,'error');
}
console.log('v14 populated nested sheet and direct edit tuples match exact native JSON; all malformed lengths and unknown fields rejected.');

// Populate actual native typed details, snapshots, and all exact malformed
// nested record tuple paths. Source object persistence remains unchanged.
let lib15=parity({action:'collection',collection:{version:1,next_id:1,characters:[]},change:{operation:'inspect'}}).view.collection;
const change15=change=>{lib15=parity({action:'collection',collection:lib15,change}).view.collection};
const data15fixtures=[
 {kind:'spell',level:1,school:'Evocation',ritual:false,concentration:false,details:{casting_time:'Action',range:'Touch',duration:'One minute',components:'V'}},
 {kind:'item',weight_quarters:1,cost_cp:2,details:{category:'Trinket',requires_attunement:false}},
 {kind:'creature',ac:12,hp:10,initiative:0,details:{size:'Medium',creature_type:'Construct',speed:30,abilities:[12,14,13,10,11,9],actions:[{name:'Pulse',effect:'Original fixture action.',attack_bonus:4,save:{ability:1,dc:12},damage:{sides:6,count:1,bonus:2},recharge_min:5}]}}
];
const malformed15=(command,path)=>{
 const wire=encodeCommand(command,18);
 for(const extra of [false,true]){const malformed=structuredClone(wire),r=path(malformed);assert.ok(Array.isArray(r));if(extra)r.push(0);else r.pop();assert.equal(raw(JSON.stringify(malformed)).kind,'error')}
};
for(const data of data15fixtures){
 const change={operation:'library',change:{operation:'add',name:'Fixture '+data.kind,description:'Original typed data',data}};
 const command={action:'collection',collection:lib15,change};
 malformed15(command,w=>w.collection[1].library.change.add.data[data.kind].details);
 if(data.kind==='creature')for(const path of [r=>r[4][0],r=>r[4][0][3],r=>r[4][0][4]])malformed15(command,w=>path(w.collection[1].library.change.add.data.creature.details));
 const bad={...command,change:{operation:'library',change:{...change.change,data:{...data,details:{...data.details,unexpected:true}}}}};
 assert.equal(execute(bad).kind,'error');assert.equal(native(bad).kind,'error');
 change15(change);
 const id=lib15.library.homebrew.find(e=>e.name==='Fixture '+data.kind).id;
 change15({operation:'library',change:{operation:'edit',id,name:'Fixture '+data.kind,description:'Updated typed data',data}});
}
change15({operation:'campaign',change:{operation:'add_campaign',name:'Typed fixture'}});
change15({operation:'campaign',change:{operation:'add_encounter',campaign:1,name:'Typed encounter'}});
const e15=lib15.campaigns.campaigns[0].encounters[0].id;
const add15={operation:'campaign',change:{operation:'add_participant',campaign:1,encounter:e15,name:'Typed guardian',ac:12,max_hp:10,hp:10,initiative:1,source:'Homebrew snapshot',homebrew_snapshot:{name:'Fixture creature',description:'Original typed data',details:data15fixtures[2].details}}};
malformed15({action:'collection',collection:lib15,change:add15},w=>w.collection[1].campaign.change.add_participant[10]);
change15(add15);
const inspect15={action:'collection',collection:lib15,change:{operation:'inspect'}};
malformed15(inspect15,w=>w.collection[0][5][1][0][5][0][4][0][10][2][4][0][4]);
parity(inspect15);
const bundle15fixture=parity({action:'homebrew_export',collection:lib15}).bundle;
change15({operation:'library',change:{operation:'import',bundle:bundle15fixture}});
parity({action:'collection',collection:lib15,change:{operation:'inspect'}});
console.log('v15 populated native homebrew detail and nested snapshot tuple parity, direct edit/import and malformed rejection.');
// v16 only changes three transient request records; native object schema and
// full collection/response bytes retain the same meaning.
const journey16={action:'travel',journey:{pace:'normal',unit:'hour',amount:2,terrain:'forest',road:false,arctic_gear:false,slower_traveler:false,travelers:[0,0,3,0,0,0]}};
const reward16={action:'collection',collection:hpBefore,change:{operation:'grant_reward',grant:{campaign:profileCid,expected_id:hpBefore.campaigns.next_id,title:'Independent codec reward',loot:'Original fixture',recipients:[auxId],xp:1,coins:[0,0,0,1,0]}}};
for(const [command,record,path] of [
 [journey16,journey16.journey,wire=>wire.travel[0]],
 [reward16,reward16.change.grant,wire=>wire.collection[1].grant_reward.grant],
 [hpCommand,hpChange.review,wire=>wire.collection[1].reconcile_snapshot_hp.review],
 [{action:'collection',collection:hpAfter,change:hpUndo},hpUndo.review,wire=>wire.collection[1].reconcile_snapshot_hp.review],
]){
 const before=structuredClone(command);
 const result=parity(command);assert.notEqual(result.kind,'error');
 assert.deepEqual(command,before);
 const wire=encodeCommand(command,18);
 assert.ok(Array.isArray(path(wire)));
 for(const extra of [true,false]){
  const wrong=structuredClone(wire),tuple=path(wrong);
  if(extra)tuple.push(true);else tuple.pop();
  assert.equal(raw(JSON.stringify(wrong)).kind,'error');
 }
 record.extra=true;
 assert.equal(execute(command).kind,'error');assert.equal(native(command).kind,'error');
 delete record.extra;
}
console.log('v16 typed journey, reward and reviewed HP requests match native, retain exact reverse and reject extra/missing fields.');
// Every named root command has one independently valid native fixture.
// Reject outer tuple under/over-length as well as all existing nested
// malformed-record tests and unknown fields. Unit catalogue tags are
// already checked against the native generated reference data above.
const rootHero17=parity({action:'create',name:'Root fixture fighter',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]}).sheet;
const rootCaster17=parity({action:'create',name:'Root fixture wizard',class:'wizard',ancestry:'Human',background:'Sage',scores:[10,10,10,10,10,10]}).sheet;
const lvl17=parity({action:'progression',character:rootHero17.character,progression:{level:4,experience:2700}}).sheet.character;
const handout17=profileCollection.campaigns.campaigns[0].sessions.find(s=>s.id===profileSid).handouts[0];
const rootFixtures17=[
 {action:'damage_preview',damage_type:'fire',amount:9,resistant:true,vulnerable:false,immune:false},
 {action:'player_journal',collection:profileCollection,campaign:profileCid,session:profileSid,character:auxId},
 {action:'player_handout',collection:profileCollection,campaign:profileCid,session:profileSid,id:handout17.id,preview:true},
 {action:'player_map',collection:tagged,campaign:cid,map:layeredId},
 {action:'player_snapshot',collection:profileCollection,campaign:profileCid,character_id:auxId},
 {action:'homebrew_export',collection:lib15},
 journey16,
 {action:'spellbook',character:rootCaster17.character,change:{operation:'add',name:'Fire Bolt'}},
 {action:'combat',character:rootHero17.character,change:{operation:'coins',coins:[0,0,0,1,0]}},
 {action:'attack_roll',character:hero14,index:0,mode:'normal',entropy:[19]},
 {action:'damage_roll',character:hero14,index:0,critical:false,entropy:[1]},
 {action:'class_training',character:rootHero17.character,skills:rootHero17.derived.class_skill_options.slice(0,rootHero17.derived.class_skill_count)},
 {action:'origin',character:rootCaster17.character,origin:originHero14.origin},
 {action:'clear_origin',character:originHero14},
 {action:'progression',character:rootHero17.character,progression:{level:4,experience:2700}},
 {action:'subclass',character:lvl17,change:{operation:'choose',subclass:'champion'}},
 {action:'multiclass',character:rootHero17.character,progression:{level:3,experience:900},secondary:[{class:'rogue',level:1}]},
 {action:'advancement',character:lvl17,change:{operation:'select',level:4,choice:{kind:'manual',name:'Original GM decision'}}},
 {action:'encounter_budget',levels:[1,2],xp:[50,null]},
 {action:'ability_budget',mode:'point_buy',scores:[15,14,13,10,12,8]},
 {action:'collection',collection:profileCollection,change:{operation:'inspect'}},
 {action:'create',name:'Root fixture second',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]},
 {action:'update',character:rootHero17.character,name:'Root fixture rename',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]},
 {action:'inspect',character:rootHero17.character},
 {action:'hp',character:rootHero17.character,delta:-1},
 {action:'equipment',character:rootHero17.character,armor:'chain_mail',shield:true},
 {action:'skill',character:rootHero17.character,index:0,enabled:true},
 {action:'add_item',character:rootHero17.character,item:{name:'Root fixture token',quantity:1}},
 {action:'edit_item',character:hero14,index:0,item:{name:'Root fixture changed lamp',quantity:2}},
 {action:'remove_item',character:hero14,index:0},
 {action:'roll',sides:20,count:1,bonus:2,mode:'normal',entropy:[19]},
];
assert.deepEqual(rootFixtures17.map(c=>c.action).sort(),Object.keys(ROOT_FIELDS17).sort());
for(const command of rootFixtures17){
 parity(command);
 const w=encodeCommand(command,18),key=command.action;
 assert.equal(w[key].length,ROOT_FIELDS17[key].length,key);
 for(const extra of [false,true]){
  const wrong=structuredClone(w);if(extra)wrong[key].push(null);else wrong[key].pop();
  assert.equal(raw(JSON.stringify(wrong)).kind,'error',key);
 }
 assert.equal(raw(JSON.stringify(encodeCommand(command,16))).kind,'error',key);
 assert.equal(execute({...command,extra:true}).kind,'error',key);
 assert.equal(native({...command,extra:true}).kind,'error',key);
}
console.log('All 31 named root tuples match exact native results; missing/extra root fields, old wire payloads and unknown keys rejected.');
// Campaign tuple order is checked against all 79 source variants above.
// Existing valid native campaign fixtures exercise the actual domain with
// both transports; keep every earlier nested corruption assertion.
assert.ok(campaignCases18.size>=30,campaignCases18.size);
for(const [operation,command] of campaignCases18){
 const wrapper=command.change.operation,wire=encodeCommand(command,18);
 const payload=w=>w.collection[1][wrapper].change[operation];
 assert.equal(payload(wire).length,CAMPAIGN_FIELDS18[operation].length,operation);
 for(const extra of [false,true]){
  const bad=structuredClone(wire),record=payload(bad);if(extra)record.push(null);else record.pop();
  assert.equal(raw(JSON.stringify(bad)).kind,'error',operation);
 }
 assert.equal(raw(JSON.stringify(encodeCommand(command,17))).kind,'error',operation);
 const bad=structuredClone(command);bad.change.change.extra=true;
 assert.equal(execute(bad).kind,'error',operation);assert.equal(native(bad).kind,'error',operation);
}
// Quantity's one native default is distinct from an explicit zero or null.
const defaultParticipant18={action:'collection',collection:tagged,change:{operation:'campaign',change:{operation:'add_participant',campaign:cid,encounter:encounterId,name:'Default quantity fixture',ac:10,max_hp:8,hp:8,initiative:0,source:'Manual'}}};
const d18=parity(defaultParticipant18);
assert.equal(d18.view.collection.campaigns.campaigns[0].encounters[0].participants.filter(p=>p.name==='Default quantity fixture').length,1);
for(const quantity of [0,null]){const bad=structuredClone(defaultParticipant18);bad.change.change.quantity=quantity;assert.equal(execute(bad).kind,'error');assert.equal(native(bad).kind,'error')}
console.log(campaignCases18.size+' valid campaign command tuple fixtures matched native, with strict outer malformed rejection; all 79 field orders checked.');
