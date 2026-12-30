// Separate every roll, with no implicit damage, spent counters, or shared targets.
export function rollSelectedTargets(sourceId,targets,roll){
 if(targets.length>10)throw Error('Invalid monster roll targets');
 const seen=new Set();
 for(const target of targets){
  if(!Number.isSafeInteger(target.id)||target.id<=0||target.id===sourceId||seen.has(target.id)||!target.name)throw Error('Invalid monster roll targets');
  seen.add(target.id);
 }
 return (targets.length?targets:[null]).map(target=>({target,roll:roll()}));
}
// The printed stat text is already source-verified; match the explicit variant
// and the existing indexed base, without assuming a lair or a generic bonus.
export function legendaryLairLimit(stats,base){
 const match=/^Legendary Action Uses: (\d+) \((\d+) in Lair\)\./m.exec(stats);
 if(!match||Number(match[1])!==base)return null;
 const lair=Number(match[2]);return lair>base&&lair<=99?lair:null;
}
