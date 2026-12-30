// Compact v2/v3 WASM tags commands; v4 additionally tags four data enums
// at their exact schema locations; v5–v18 additionally use typed positional records.
// Never change backup/response shapes or
// mutate the caller's object. Unknown or malformed fields reach validation.
function field(value,key,map){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(value,key))return value;
 return {...value,[key]:map(value[key])};
}
function many(value,map){return Array.isArray(value)?value.map(map):value}
function data(value){return tag(value,'kind','data',4)}
function character(value){return field(value,'feat_decisions',v=>many(v,d=>field(d,'choice',data)))}
function campaign(value){return field(value,'dm_pins',v=>many(v,data))}
function homebrew(value){return field(value,'data',data)}
function library(value,convert=homebrew){
 value=field(value,'bookmarks',v=>many(v,data));
 return field(value,'homebrew',v=>many(v,e=>convert(e)));
}
function collection(value){
 value=field(value,'characters',v=>many(v,c=>field(c,'character',character)));
 value=field(value,'campaigns',v=>field(v,'campaigns',cs=>many(cs,campaign)));
 return field(value,'library',library);
}
// V5 positional records are transient. Reject non-object records/unknown
// fields rather than silently dropping them; missing required fields become
// null and are rejected by the typed engine. Preserve native defaults.
function tuple(value,fields){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 if(Object.keys(value).some(key=>!fields.some(f=>f[0]===key)))return value;
 return fields.map(([k,d])=>Object.hasOwn(value,k)?value[k]:d);
}
function token5(v){return tuple(v,[['id'],['name'],['x'],['y'],['size'],['color'],['participant',null],['shared',false]])}
function map5(v){return tuple(field(v,'tokens',ts=>many(ts,token5)),[['id'],['name'],['width'],['height'],['feet'],['terrain'],['tokens'],['encounter',null],['fog',[]],['overlays',[]],['undo_cell',null]])}
function participant5(v,economyConvert=null,vitalityConvert=null,snapshotConvert=null){if(snapshotConvert)v=field(v,'homebrew_snapshot',snapshotConvert);if(economyConvert)v=field(v,'economy',economyConvert);if(vitalityConvert)v=field(v,'vitality',vitalityConvert);return tuple(v,[['id'],['name'],['ac'],['max_hp'],['hp'],['initiative'],['source'],['xp',null],['creature',null],['companion',null],['homebrew_snapshot',null],['resources',[]],['conditions',[]],['concentration',null],['vitality',vitalityConvert?vitalityConvert({}):{temporary_hp:0,successes:0,failures:0,stable:false,dead:false}],['death_saves',null],['economy',null]])}
function encounter5(v,undoConvert=null,participantConvert=participant5,effectConvert=null){if(undoConvert)v=field(field(v,'undo_edit',undoConvert),'redo_edit',undoConvert);if(effectConvert)v=field(v,'spell_effects',es=>many(es,e=>effectConvert(e)));return tuple(field(v,'participants',ps=>many(ps,p=>participantConvert(p))),[['id'],['name'],['round'],['turn',null],['participants'],['spell_effects',[]],['undo_edit',null],['redo_edit',null],['history',[]],['completion',null]])}
function campaign5(v,sessionConvert=null,encounterConvert=encounter5,mapConvert=map5){
 if(sessionConvert)v=field(v,'sessions',ss=>many(ss,sessionConvert));
 v=field(field(field(campaign(v),'encounters',es=>many(es,e=>encounterConvert(e))),'templates',es=>many(es,e=>encounterConvert(e))),'maps',ms=>many(ms,m=>mapConvert(m)));
 return tuple(v,[['id'],['archived',false],['dm_pins',[]],['name'],['notes'],['encounters'],['sessions',[]],['party',[]],['companions',[]],['prep',null],['npcs',[]],['world',[]],['quests',[]],['templates',[]],['rewards',[]],['maps',[]]]);
}
function collection5(v){
 v=field(v,'characters',cs=>many(cs,c=>field(c,'character',character)));
 v=field(v,'campaigns',c=>field(c,'campaigns',cs=>many(cs,c=>campaign5(c))));
 return field(v,'library',library);
}
function entry6(v){return tuple(field(v,'character',character),[['id'],['character']])}
function campaigns6(v,convert=campaign5){return tuple(field(v,'campaigns',cs=>many(cs,c=>convert(c))),[['next_id'],['campaigns']])}
function collection6(v){
 v=field(v,'characters',cs=>many(cs,entry6));
 v=field(v,'campaigns',campaigns6);
 v=field(v,'library',library);
 return tuple(v,[['version'],['next_id'],['active',null],['characters'],['library',{version:1,next_id:1,bookmarks:[],homebrew:[]}],['campaigns',[1,[]]]]);
}
function character7(v,combatDefault={},spellbookDefault={},progressionDefault={level:1,experience:0}){
 return tuple(character(v),[['version'],['biography',null],['progression',progressionDefault],['secondary_classes',[]],['subclasses',[]],['feat_decisions',[]],['origin',null],['class_training',[]],['combat',combatDefault],['spellbook',spellbookDefault],['name'],['class'],['ancestry'],['background'],['scores'],['proficient'],['armor'],['shield'],['hp'],['inventory'],['next_container_id',1]]);
}
function entry7(v,convert){return tuple(field(v,'character',convert),[['id'],['character']])}
function collection7(v,convert=character7,campaignConvert=campaigns6,libraryConvert=library,defaultLibrary={version:1,next_id:1,bookmarks:[],homebrew:[]}){
 v=field(v,'characters',cs=>many(cs,c=>entry7(c,convert)));
 v=field(v,'campaigns',campaignConvert);
 v=field(v,'library',libraryConvert);
 return tuple(v,[['version'],['next_id'],['active',null],['characters'],['library',defaultLibrary],['campaigns',[1,[]]]]);
}
function combat8(v){return tuple(v,[['temporary_hp',0],['hit_dice_spent',0],['successes',0],['failures',0],['stable',false],['dead',false],['exhaustion',0],['conditions',[]],['coins',[0,0,0,0,0]],['attacks',[]],['heroic_inspiration',false],['features',[]],['modifiers',[]]])}
function spellbook8(v){return tuple(v,[['entries',[]],['spent',[0,0,0,0,0,0,0,0,0]],['concentration',null]])}
function character8(v){return character7(field(field(v,'combat',combat8),'spellbook',spellbook8),combat8({}),spellbook8({}))}
function collection8(v){return collection7(v,character8)}
function session9(v){return tuple(v,[['id'],['date'],['title'],['notes'],['events',[]],['scenes',[]],['handouts',[]],['recap',null],['journals',[]]])}
function undo9(v,economyConvert=null,vitalityConvert=null){if(economyConvert)v=field(v,'economy',economyConvert);if(vitalityConvert)v=field(v,'vitality',vitalityConvert);return tuple(v,[['id'],['hp'],['initiative'],['vitality',vitalityConvert?vitalityConvert({}):{temporary_hp:0,successes:0,failures:0,stable:false,dead:false}],['death_saves',null],['economy',null]])}
function damageTarget9(v,convert=undo9){return tuple(field(v,'expected',convert),[['expected'],['amount'],['critical']])}
function encounter9(v){return encounter5(v,undo9)}
function campaign9(v){return campaign5(v,session9,encounter9)}
function campaigns9(v){return campaigns6(v,campaign9)}
function library9(v,convert=homebrew){return tuple(library(v,convert),[['version'],['next_id'],['bookmarks'],['homebrew']])}
function collection9(v){return collection7(v,character8,campaigns9,library9,[1,1,[],[]])}
function economy10(v){return tuple(v,[['action'],['bonus'],['reaction'],['movement_limit'],['movement_used']])}
function effectProfile10(v){return tuple(v,[['name'],['source',null],['targets'],['rounds'],['concentration'],['active']])}
function effect10(v){return tuple(field(v,'profile',effectProfile10),[['id'],['profile']])}
function homebrew10(v){return tuple(homebrew(v),[['id'],['name'],['description'],['data']])}
function bundle10(v){return tuple(field(v,'entries',es=>many(es,homebrew10)),[['format'],['version'],['entries'],['bookmarked']])}
function undo10(v){return undo9(v,economy10)}
function healthRestore10(v){return tuple(v,[['hp'],['vitality']])}
function damageTarget10(v){return tuple(field(field(v,'expected',undo10),'restore',healthRestore10),[['expected'],['amount'],['critical'],['restore',null]])}
function participant10(v){return participant5(v,economy10)}
function encounter10(v){return encounter5(v,undo10,participant10,effect10)}
function campaign10(v){return campaign5(v,session9,encounter10)}
function campaigns10(v){return campaigns6(v,campaign10)}
function library10(v){return library9(v,homebrew10)}
function collection10(v){return collection7(v,character8,campaigns10,library10,[1,1,[],[]])}
function npcProfile11(v){return tuple(v,[['name'],['role'],['location'],['attitude'],['notes'],['party_member',null],['location_id',null],['faction_id',null]])}
function worldProfile11(v){return tuple(v,[['kind'],['name'],['notes'],['related',null],['relationship']])}
function questProfile11(v){return tuple(v,[['name'],['notes'],['reward'],['status']])}
function companionProfile11(v){return tuple(v,[['name'],['owner',null],['summoned'],['ac'],['max_hp'],['initiative'],['creature',null],['notes']])}
function handoutProfile11(v){return tuple(v,[['title'],['body'],['private_notes'],['png',null]])}
function sceneProfile11(v){return tuple(v,[['title'],['minutes'],['notes'],['encounter',null]])}
function eventProfile11(v){return tuple(v,[['title'],['world_time'],['notes'],['quest',null],['encounter',null]])}
function npc11(v){return tuple(field(v,'profile',npcProfile11),[['id'],['profile']])}
function world11(v){return tuple(field(v,'profile',worldProfile11),[['id'],['profile']])}
function quest11(v){return tuple(field(v,'profile',questProfile11),[['id'],['profile'],['objectives']])}
function companion11(v){return tuple(field(v,'profile',companionProfile11),[['id'],['profile']])}
function handout11(v){return tuple(field(v,'profile',handoutProfile11),[['id'],['profile'],['shared']])}
function scene11(v){return tuple(field(v,'profile',sceneProfile11),[['id'],['profile'],['done']])}
function event11(v){return tuple(field(v,'profile',eventProfile11),[['id'],['profile']])}
function records11(v,key,convert){return field(v,key,entries=>many(entries,convert))}
function session11(v){
 v=records11(v,'events',event11);
 v=records11(v,'scenes',scene11);
 v=records11(v,'handouts',handout11);
 return session9(v);
}
function campaign11(v,sessionConvert=session11,encounterConvert=encounter10,questConvert=quest11,mapConvert=map5){
 v=records11(v,'npcs',npc11);
 v=records11(v,'world',world11);
 v=records11(v,'quests',questConvert);
 v=records11(v,'companions',companion11);
 return campaign5(v,sessionConvert,encounterConvert,mapConvert);
}
function campaigns11(v){return campaigns6(v,campaign11)}
function collection11(v){return collection7(v,character8,campaigns11,library10,[1,1,[],[]])}
const profiles11={set_npc:npcProfile11,set_world_entry:worldProfile11,set_quest:questProfile11,set_companion:companionProfile11,set_handout:handoutProfile11,set_scene:sceneProfile11,set_event:eventProfile11};
function task12(v){return tuple(v,[['id'],['title'],['done']])}
function prep12(v){return tuple(records11(v,'tasks',task12),[['agenda'],['brief'],['tasks']])}
function party12(v){return tuple(v,[['id'],['name'],['character_id',null]])}
function share12(v){return tuple(v,[['character_id'],['name'],['xp'],['coins']])}
function reward12(v){return tuple(records11(v,'shares',share12),[['id'],['title'],['loot'],['shares'],['reversed']])}
function recap12(v){return tuple(v,[['text'],['revision']])}
function journal12(v){return tuple(v,[['member'],['notes'],['acknowledged',null]])}
function completion12(v){return tuple(v,[['notes'],['timestamp_ms',null]])}
function session12(v){return session11(records11(field(v,'recap',recap12),'journals',journal12))}
function encounter12(v){return encounter10(field(v,'completion',completion12))}
function quest12(v){return quest11(records11(v,'objectives',task12))}
function campaign12(v,encounterConvert=encounter12,mapConvert=map5){
 v=records11(v,'party',party12);
 v=field(v,'prep',prep12);
 v=records11(v,'rewards',reward12);
 return campaign11(v,session12,encounterConvert,quest12,mapConvert);
}
function campaigns12(v){return campaigns6(v,campaign12)}
function collection12(v){return collection7(v,character8,campaigns12,library10,[1,1,[],[]])}
function vitality13(v){return tuple(v,[['temporary_hp',0],['successes',0],['failures',0],['stable',false],['dead',false]])}
function participant13(v){return participant5(v,economy10,vitality13)}
function undo13(v){return undo9(v,economy10,vitality13)}
function restore13(v){return healthRestore10(field(v,'vitality',vitality13))}
function damageTarget13(v){return tuple(field(field(v,'expected',undo13),'restore',restore13),[['expected'],['amount'],['critical'],['restore',null]])}
function event13(v){return tuple(v,[['round'],['text'],['timestamp_ms',null]])}
function overlay13(v){return tuple(v,[['cell'],['obstacle'],['elevation']])}
function cellUndo13(v){return tuple(field(v,'layer',overlay13),[['terrain'],['layer']])}
function map13(v){return map5(records11(field(v,'undo_cell',cellUndo13),'overlays',overlay13))}
function encounter13(v,participantConvert=participant13){
 v=records11(field(v,'completion',completion12),'history',event13);
 return encounter5(v,undo13,participantConvert,effect10);
}
function campaign13(v){return campaign12(v,encounter13,map13)}
function campaigns13(v){return campaigns6(v,campaign13)}
function collection13(v){return collection7(v,character8,campaigns13,library10,[1,1,[],[]])}
function progression14(v){return tuple(v,[['level'],['experience']])}
function feat14(v){return tuple(field(v,'choice',data),[['level'],['choice']])}
function classLevel14(v){return tuple(v,[['class'],['level']])}
function biography14(v){return tuple(v,[['personality'],['ideals'],['bonds'],['flaws'],['backstory'],['portrait_png',null]])}
function charges14(v){return tuple(v,[['maximum'],['remaining']])}
function item14(v){return tuple(field(v,'charges',charges14),[['name'],['quantity'],['weight_hundredths',null],['requires_attunement',false],['attuned',false],['container_id',null],['parent_container',null],['stored',false],['charges',null]])}
function origin14(v){return tuple(v,[['species'],['size'],['elf_lineage',null],['background'],['languages'],['base_scores'],['bonuses'],['feature_notes']])}
function attack14(v){return tuple(v,[['weapon'],['dexterity'],['versatile'],['training_override',null],['magic_bonus'],['resource',null]])}
function feature14(v){return tuple(v,[['name'],['maximum'],['remaining'],['recharge'],['preset',null]])}
function modifier14(v){return tuple(v,[['source'],['target'],['index',null],['bonus']])}
function spellChoice14(v){return tuple(v,[['name'],['prepared']])}
function combat14(v){return combat8(records11(records11(records11(v,'attacks',attack14),'features',feature14),'modifiers',modifier14))}
function spellbook14(v){return spellbook8(records11(v,'entries',spellChoice14))}
function character14(v){
 v=field(field(field(v,'biography',biography14),'progression',progression14),'origin',origin14);
 v=records11(records11(records11(v,'secondary_classes',classLevel14),'feat_decisions',feat14),'inventory',item14);
 return character7(field(field(v,'combat',combat14),'spellbook',spellbook14),combat14({}),spellbook14({}),[1,0]);
}
function collection14(v){return collection7(v,character14,campaigns13,library10,[1,1,[],[]])}
function spellDetails15(v){return tuple(v,[['casting_time'],['range'],['duration'],['components']])}
function itemDetails15(v){return tuple(v,[['category'],['requires_attunement']])}
function savePrompt15(v){return tuple(v,[['ability'],['dc']])}
function damagePrompt15(v){return tuple(v,[['sides'],['count'],['bonus']])}
function creatureAction15(v){return tuple(field(field(v,'save',savePrompt15),'damage',damagePrompt15),[['name'],['effect'],['attack_bonus',null],['save',null],['damage',null],['kind','action'],['recharge_min',null],['uses_per_day',null]])}
function creatureDetails15(v){return tuple(records11(v,'actions',creatureAction15),[['size'],['creature_type'],['speed'],['abilities'],['actions'],['legendary_uses',null],['lair_legendary_uses',null]])}
function snapshot15(v){return tuple(field(v,'details',creatureDetails15),[['name'],['description'],['details',null]])}
function data15(v){
 if(v?.kind==='spell')v=field(v,'details',spellDetails15);
 if(v?.kind==='item')v=field(v,'details',itemDetails15);
 if(v?.kind==='creature')v=field(v,'details',creatureDetails15);
 return data(v);
}
function homebrew15(v){return tuple(field(v,'data',data15),[['id'],['name'],['description'],['data']])}
function bundle15(v){return tuple(records11(v,'entries',homebrew15),[['format'],['version'],['entries'],['bookmarked']])}
function library15(v){return library9(v,homebrew15)}
function participant15(v){return participant5(v,economy10,vitality13,snapshot15)}
function encounter15(v){return encounter13(v,participant15)}
function campaign15(v){return campaign12(v,encounter15,map13)}
function campaigns15(v){return campaigns6(v,campaign15)}
function journey16(v){return tuple(v,[['pace'],['unit'],['amount'],['terrain'],['road'],['arctic_gear'],['slower_traveler'],['travelers']])}
function snapshotHp16(v){return tuple(v,[['campaign'],['encounter'],['participant'],['member'],['character'],['round'],['turn',null],['snapshot_hp'],['sheet_hp'],['maximum'],['restore_hp',null]])}
function grantReward16(v){return tuple(v,[['campaign'],['expected_id'],['title'],['loot'],['recipients'],['xp'],['coins']])}
function collection15(v){return collection7(v,character14,campaigns15,library15,[1,1,[],[]])}
export const ROOT_FIELDS17={"damage_preview":["damage_type","amount","resistant","vulnerable","immune"],"player_journal":["collection","campaign","session","character"],"player_handout":["collection","campaign","session","id","preview"],"player_map":["collection","campaign","map"],"player_snapshot":["collection","campaign","character_id"],"homebrew_export":["collection"],"travel":["journey"],"spellbook":["character","change"],"combat":["character","change"],"attack_roll":["character","index","mode","entropy"],"damage_roll":["character","index","critical","entropy"],"class_training":["character","skills"],"origin":["character","origin"],"clear_origin":["character"],"progression":["character","progression"],"subclass":["character","change"],"multiclass":["character","progression","secondary"],"advancement":["character","change"],"encounter_budget":["levels","xp"],"ability_budget":["mode","scores"],"collection":["collection","change"],"create":["name","class","ancestry","background","scores"],"update":["character","name","class","ancestry","background","scores"],"inspect":["character"],"hp":["character","delta"],"equipment":["character","armor","shield"],"skill":["character","index","enabled"],"add_item":["character","item"],"edit_item":["character","index","item"],"remove_item":["character","index"],"roll":["sides","count","bonus","mode","entropy"]};
export const CAMPAIGN_FIELDS18={"add_campaign":["name"],"edit_campaign":["id","name","notes"],"set_dm_pins":["campaign","pins"],"set_campaign_archived":["id","archived"],"delete_campaign":["id"],"add_map":["campaign","name","width","height","feet","layout"],"delete_map":["campaign","id"],"paint_map":["campaign","map","x","y","tile"],"set_map_overlay":["campaign","map","x","y","obstacle","elevation"],"undo_map_cell":["campaign","map"],"add_map_token":["campaign","map","name","x","y","size","color"],"move_map_token":["campaign","map","id","x","y"],"set_tracked_map_position":["campaign","map","id","encounter","participant","from","to","expected","movement_used","round","turn"],"remove_map_token":["campaign","map","id"],"link_map_encounter":["campaign","map","encounter"],"link_map_token":["campaign","map","id","participant"],"share_map_token":["campaign","map","id","shared"],"set_map_fog":["campaign","map","cell","hidden"],"set_quest":["campaign","id","profile"],"delete_quest":["campaign","id"],"set_objective":["campaign","quest","id","title","done"],"delete_objective":["campaign","quest","id"],"set_world_entry":["campaign","id","profile"],"delete_world_entry":["campaign","id"],"set_npc":["campaign","id","profile"],"delete_npc":["campaign","id"],"set_prep":["campaign","agenda","brief"],"add_prep_task":["campaign","title"],"toggle_prep_task":["campaign","id","done"],"remove_prep_task":["campaign","id"],"add_party_member":["campaign","name","character_id"],"remove_party_member":["campaign","id"],"set_companion":["campaign","id","profile"],"delete_companion":["campaign","id"],"set_player_recap":["campaign","session","text"],"set_player_journal":["campaign","session","character","notes"],"acknowledge_player_recap":["campaign","session","character","revision"],"set_handout":["campaign","session","id","profile"],"set_handout_shared":["campaign","session","id","shared"],"delete_handout":["campaign","session","id"],"set_scene":["campaign","session","id","profile"],"set_scene_done":["campaign","session","id","done"],"move_scene":["campaign","session","id","earlier"],"delete_scene":["campaign","session","id"],"set_event":["campaign","session","id","profile"],"delete_event":["campaign","session","id"],"add_session":["campaign","date","title","notes"],"edit_session":["campaign","id","date","title","notes"],"delete_session":["campaign","id"],"copy_encounter":["campaign","source","from_template","to_template","name"],"delete_template":["campaign","id"],"reset_encounter":["campaign","encounter"],"add_encounter":["campaign","name"],"delete_encounter":["campaign","id"],"add_participant":["campaign","encounter","name","ac","max_hp","hp","initiative","source","xp","creature","homebrew_snapshot","quantity"],"add_companion_participant":["campaign","encounter","companion"],"set_spell_effect":["campaign","encounter","id","profile"],"delete_spell_effect":["campaign","encounter","id"],"tick_spell_effects":["campaign","encounter"],"set_action_economy":["campaign","encounter","id","economy"],"set_resource":["campaign","encounter","id","name","remaining"],"set_condition":["campaign","encounter","id","condition","rounds"],"set_group_condition":["campaign","encounter","ids","condition","rounds"],"tick_conditions":["campaign","encounter","id"],"set_concentration":["campaign","encounter","id","concentration"],"set_xp":["campaign","encounter","id","xp"],"initiative":["campaign","encounter","id","initiative"],"group_initiative":["campaign","encounter","ids","initiative"],"health":["campaign","encounter","id","delta"],"vitality":["campaign","encounter","id","change"],"apply_group_damage":["campaign","encounter","round","turn","targets"],"remove_participant":["campaign","encounter","id"],"start":["campaign","encounter"],"previous":["campaign","encounter"],"undo_combat_edit":["campaign","encounter"],"redo_combat_edit":["campaign","encounter"],"finish_encounter":["campaign","encounter","notes"],"reopen_encounter":["campaign","encounter"],"next":["campaign","encounter"]};
// Root character IDs (e.g. player_journal) are not Character records.
export const CHARACTER_ACTIONS=['spellbook','combat','attack_roll','damage_roll','class_training','origin','clear_origin','progression','subclass','multiclass','advancement','update','inspect','hp','equipment','skill','add_item','edit_item','remove_item'];
function adapt(fields,domain,name,version){
 const characterWire=version>=14?character14:version===13||version===12||version===11||version===10||version===9||version===8?character8:version===7?character7:character;
 const collectionWire=version>=15?collection15:version===14?collection14:version===13?collection13:version===12?collection12:version===11?collection11:version===10?collection10:version===9?collection9:version===8?collection8:version===7?collection7:version===6?collection6:version===5?collection5:collection;
 if(domain==='root'){
  if(version>=16&&name==='travel')fields=field(fields,'journey',journey16);
  if(version>=14){
   if(name==='progression'||name==='multiclass')fields=field(fields,'progression',progression14);
   if(name==='multiclass')fields=records11(fields,'secondary',classLevel14);
   if(name==='origin')fields=field(fields,'origin',origin14);
   if(name==='add_item'||name==='edit_item')fields=field(fields,'item',item14);
  }
  return field(version<7||CHARACTER_ACTIONS.includes(name)?field(fields,'character',characterWire):fields,'collection',collectionWire);
 }
 if(domain==='collection'){
  if(version>=16&&name==='grant_reward')return field(fields,'grant',grantReward16);
  if(version>=16&&name==='reconcile_snapshot_hp')return field(fields,'review',snapshotHp16);
  if(name==='import_campaign')return field(fields,'bundle',collectionWire);
  if(name==='add'||name==='replace')return field(fields,'character',characterWire);
 }else if(domain==='combat'&&version>=14){
  if(name==='add_attack'||name==='edit_attack')return field(fields,'attack',attack14);
  if(name==='add_feature')return field(fields,'resource',feature14);
  if(name==='add_modifier')return field(fields,'modifier',modifier14);
 }else if(domain==='library'){
  if(name==='bookmark')return field(fields,'key',data);
  if(name==='add'||name==='edit')return field(fields,'data',version>=15?data15:data);
  if(name==='import')return field(fields,'bundle',version>=15?bundle15:version>=10?bundle10:v=>field(v,'entries',es=>many(es,homebrew)));
 }else if(domain==='campaign'&&version>=15&&name==='add_participant'){
  return field(fields,'homebrew_snapshot',snapshot15);
 }else if(domain==='campaign'&&version>=11&&Object.hasOwn(profiles11,name)){
  return field(fields,'profile',profiles11[name]);
 }else if(domain==='campaign'&&version>=10&&name==='set_action_economy'){
  return field(fields,'economy',economy10);
 }else if(domain==='campaign'&&version>=10&&name==='set_tracked_map_position'){
  return field(fields,'expected',economy10);
 }else if(domain==='campaign'&&version>=10&&name==='set_spell_effect'){
  return field(fields,'profile',effectProfile10);
 }else if(domain==='campaign'&&name==='apply_group_damage'&&(version===9||version>=10)){
  return field(fields,'targets',ts=>many(ts,t=>version>=13?damageTarget13(t):version>=10?damageTarget10(t):damageTarget9(t)));
 }else if(domain==='campaign'&&name==='set_dm_pins'){
  return field(fields,'pins',v=>many(v,data));
 }else if(domain==='advancement'&&name==='select'){
  return field(fields,'choice',data);
 }
 return fields;
}
function tag(value,key,domain,version){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(value,key)||typeof value[key]!=='string')throw Error('Invalid '+domain+' command');
 const {[key]:name,...raw}=value;
 const fields=version===4||version===5||version===6||version===7||version===8||version===9||version===10||version===11||version===12||version===13||version===14||version===15||version===16||version===17||version===18?adapt(raw,domain,name,version):raw;
 // Transform only actual nested command fields, never arbitrary user data.
 if(domain==='root'&&['collection','combat','spellbook','subclass','advancement'].includes(name)&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation',name,version);
 }else if(domain==='collection'&&['campaign','campaign_timed','library'].includes(name)&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation',name==='library'?'library':'campaign',version);
 }else if(domain==='campaign'&&name==='vitality'&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation','vitality',version);
 }
 if(domain==='root'&&(version===17||version===18)&&Object.hasOwn(ROOT_FIELDS17,name)){const keys=ROOT_FIELDS17[name];return {[name]:Object.keys(fields).some(key=>!keys.includes(key))?fields:keys.map(key=>fields[key])}}
 if(domain==='campaign'&&version===18&&Object.hasOwn(CAMPAIGN_FIELDS18,name)){const keys=CAMPAIGN_FIELDS18[name];return {[name]:Object.keys(fields).some(key=>!keys.includes(key))?fields:keys.map(key=>name==='add_participant'&&key==='quantity'&&fields[key]===undefined?1:fields[key])}}
 return Object.keys(fields).length?{[name]:fields}:name;
}
export function encodeCommand(value,version=3){return tag(value,'action','root',version)}
