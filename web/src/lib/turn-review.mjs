// Advisory only; native next-turn remains the sole initiative mutation.
// The complete encounter signature conservatively invalidates a review on
// any edit, including edits to the next participant or delayed effects.
export function turnReview(campaign,e){
 if(!e||e.completion||e.turn===null)return null;
 const index=e.participants.findIndex(p=>p.id===e.turn);
 if(index<0)return null;
 const current=e.participants[index],wrap=index===e.participants.length-1,next=e.participants[wrap?0:index+1];
 const economy=current.economy;
 const effects=(e.spell_effects??[]).map(effect=>effect.profile).filter(p=>p.active&&(p.source===current.id||p.targets.includes(current.id))).map(p=>({
  name:p.name,source:p.source===current.id,target:p.targets.includes(current.id),rounds:p.rounds,concentration:p.concentration
 }));
 return {signature:JSON.stringify([campaign,e]),round:e.round,nextRound:wrap?Math.min(4294967295,e.round+1):e.round,current:{id:current.id,name:current.name,hp:current.hp,maxHp:current.max_hp,tempHp:current.vitality?.temporary_hp??0},next:{id:next.id,name:next.name},
  economy:economy?{action:economy.action,bonus:economy.bonus,reaction:economy.reaction,remaining:economy.movement_limit-economy.movement_used}:null,
  conditions:current.conditions??[],resources:current.resources??[],concentration:current.concentration??null,effects};
}
export function matchesTurnReview(saved,campaign,e){
 const actual=turnReview(campaign,e);
 return Boolean(saved&&actual&&saved.signature===actual.signature);
}
