import {effectTotal} from './spell-resolution.mjs';
// Typed mitigation comes from the native damage_preview command, not a
// second JS rules engine. The caller explicitly selects the outcome and defenses.
export const damageTypes=['acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder'];
export function groupDamagePreview(campaign,e,targets,type,baseText,mitigate){
 if(!e||e.completion||targets.length===0||targets.length>10||!damageTypes.includes(type)||(baseText===''&&targets.some(t=>t.rolled===undefined||t.rolled==='')))throw Error('Choose an active encounter, damage type and 1–10 targets.');
 const base=baseText===''?null:Number(baseText);
 if(base!==null&&(!Number.isInteger(base)||base<0||base>10000))throw Error('Enter whole base damage from 0 to 10000.');
 if(new Set(targets.map(t=>t.id)).size!==targets.length)throw Error('Targets must be distinct.');
 const plans=targets.map(t=>{
  const p=e.participants.find(p=>p.id===t.id);
  if(!p||!['full','half','none'].includes(t.outcome))throw Error('Choose an existing target and explicit outcome.');
  let rolled=base;
  if(t.rolled!==undefined&&t.rolled!==''){
   rolled=Number(t.rolled);
   if(typeof t.rolled!=='string'||!t.rolled.trim()||!Number.isInteger(rolled)||rolled<0||rolled>10000)throw Error('Enter whole per-target rolled damage from 0 to 10000 or leave blank.');
  }
  return {p,t,base:rolled};
 });
 const rows=[];
 for(const {p,t,base} of plans){
  const adjusted=effectTotal(base,t.outcome);
  const amount=mitigate({action:'damage_preview',damage_type:type,amount:adjusted,resistant:t.resistant,vulnerable:t.vulnerable,immune:t.immune});
  if(!Number.isInteger(amount)||amount<0||amount>20000)throw Error('Damage preview unavailable.');
  rows.push({id:p.id,name:p.name,base,adjusted,amount,critical:t.critical===true,manual:amount>10000||Boolean(p.vitality?.dead)});
 }
 return {signature:JSON.stringify([campaign,e,targets,type,base]),rows};
}

// Exact native CombatUndo-shaped before/after snapshots. Health reversal
// changes HP and vitality only; no other participant property is restored.
function healthSnapshot(p){
 return {id:p.id,hp:p.hp,initiative:p.initiative,vitality:{temporary_hp:0,successes:0,failures:0,stable:false,dead:false,...p.vitality},death_saves:p.death_saves??null,economy:p.economy??null};
}
export function groupDamageCommand(preview,campaign,e,targets,type,baseText){
 if(!preview||!e||e.completion||(baseText===''&&targets.some(t=>t.rolled===undefined||t.rolled===''))||preview.rows.some(row=>row.manual)||preview.signature!==JSON.stringify([campaign,e,targets,type,baseText===''?null:Number(baseText)]))return null;
 const reviewed=[];
 for(const row of preview.rows){
  const p=e.participants.find(p=>p.id===row.id);if(!p)return null;
  reviewed.push({expected:healthSnapshot(p),amount:row.amount,critical:row.critical});
 }
 return {operation:'apply_group_damage',campaign,encounter:e.id,round:e.round,turn:e.turn,targets:reviewed};
}
export function groupDamageUndo(command,e){
 if(!e||e.id!==command.encounter||e.round!==command.round||e.turn!==command.turn)return null;
 const targets=[];let changed=false;
 for(const t of command.targets){
  const p=e.participants.find(p=>p.id===t.expected.id);if(!p)return null;
  const expected=healthSnapshot(p);
  changed ||= JSON.stringify(expected)!==JSON.stringify(t.expected);
  targets.push({expected,amount:0,critical:false,restore:{hp:t.expected.hp,vitality:t.expected.vitality}});
 }
 return changed?{operation:'apply_group_damage',campaign:command.campaign,encounter:command.encounter,round:command.round,turn:command.turn,targets}:null;
}
export function matchesGroupDamageUndo(receipt,campaign,e){
 return Boolean(receipt&&e&&!e.completion&&receipt.campaign===campaign&&receipt.encounter===e.id&&receipt.round===e.round&&receipt.turn===e.turn&&
  receipt.targets.every(t=>{const p=e.participants.find(p=>p.id===t.expected.id);return Boolean(p&&JSON.stringify(healthSnapshot(p))===JSON.stringify(t.expected))}));
}
