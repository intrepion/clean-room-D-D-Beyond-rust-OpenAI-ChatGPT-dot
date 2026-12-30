import {effectTotal} from './spell-resolution.mjs';
// Typed mitigation comes from the native damage_preview command, not a
// second JS rules engine. The caller explicitly selects the outcome and defenses.
export const damageTypes=['acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder'];
export function groupDamagePreview(campaign,e,targets,type,baseText,mitigate){
 if(!e||e.completion||targets.length===0||targets.length>10||!damageTypes.includes(type)||baseText==='')throw Error('Choose an active encounter, damage type and 1–10 targets.');
 const base=Number(baseText);
 if(!Number.isInteger(base)||base<0||base>10000)throw Error('Enter whole base damage from 0 to 10000.');
 if(new Set(targets.map(t=>t.id)).size!==targets.length)throw Error('Targets must be distinct.');
 const rows=[];
 for(const t of targets){
  const p=e.participants.find(p=>p.id===t.id);
  if(!p||!['full','half','none'].includes(t.outcome))throw Error('Choose an existing target and explicit outcome.');
  const adjusted=effectTotal(base,t.outcome);
  const amount=mitigate({action:'damage_preview',damage_type:type,amount:adjusted,resistant:t.resistant,vulnerable:t.vulnerable,immune:t.immune});
  if(!Number.isInteger(amount)||amount<0||amount>20000)throw Error('Damage preview unavailable.');
  rows.push({id:p.id,name:p.name,base,adjusted,amount,manual:amount>10000||Boolean(p.vitality?.dead)});
 }
 return {signature:JSON.stringify([campaign,e,targets,type,base]),rows};
}
