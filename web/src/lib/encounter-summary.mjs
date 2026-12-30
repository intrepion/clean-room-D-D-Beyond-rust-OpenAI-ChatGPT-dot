
// Private, current encounter status only. Not a player projection or backup.
const duration=n=>n===0?'until removed':n+' rounds';
const label=s=>s.replaceAll('_',' ');
export function encounterStatusReview(campaign,e){
 if(!e)return null;
 const turn=e.participants.find(p=>p.id===e.turn);
 const lines=['PRIVATE GM · current encounter status',e.name,e.completion?'Completed: '+e.completion.notes:'Open encounter','Round '+e.round+' · '+(turn?(e.completion?'Last turn: ':'Turn: ')+turn.name+' (#'+turn.id+')':e.completion?'No turn recorded':'Not started'),'','Initiative and health'];
 for(const p of e.participants){
  const v=p.vitality??{},death=p.death_saves===true?' · death saves '+(v.successes??0)+' success / '+(v.failures??0)+' failure':' · death saves not tracked';
  lines.push((p.id===e.turn&&!e.completion?'▶ ':'• ')+p.name+' (#'+p.id+') · Initiative '+p.initiative+' · AC '+p.ac+' · '+p.hp+'/'+p.max_hp+' HP · '+(v.temporary_hp??0)+' temporary'+(v.dead?' · dead':v.stable?' · stable':'')+death);
  if(p.conditions?.length)lines.push('  Conditions: '+p.conditions.map(([kind,n])=>label(kind)+' ('+duration(n)+')').join(', '));
  if(p.concentration)lines.push('  Concentration: '+p.concentration);
  if(p.resources?.length)lines.push('  Resources: '+p.resources.map(([name,n])=>name+' '+n).join(', '));
  const a=p.economy;if(a)lines.push('  Action '+(a.action?'available':'spent')+' · Bonus '+(a.bonus?'available':'spent')+' · Reaction '+(a.reaction?'available':'spent')+' · Movement '+a.movement_used+'/'+a.movement_limit+' ft');
 }
 const effects=(e.spell_effects??[]).filter(x=>x.profile.active);
 if(effects.length){
  lines.push('','Active effect reminders');
  for(const {profile:p} of effects)lines.push('• '+p.name+' · '+duration(p.rounds)+(p.source==null?'':' · source #'+p.source)+' · targets '+p.targets.map(id=>'#'+id).join(', ')+(p.concentration?' · concentration':''));
 }
 return {signature:JSON.stringify([campaign,e]),text:lines.join('\n')};
}
export function encounterStatusExport(review,campaign,e){
 return review&&e&&review.signature===JSON.stringify([campaign,e])?review.text:null;
}
