function damageText(a){return (a.count?a.count+'d'+a.sides:a.flat)+(a.damage_bonus>=0?' + '+a.damage_bonus:' - '+Math.abs(a.damage_bonus))+' '+a.damage_type}
// Only compare native before/after values. Attack positions refer to the
// unchanged configured attack list, not ambiguous weapon display names.
export function combatAdvancementLines(before,after,abilities,skills){
 const lines=[],old=before.derived,next=after.derived;
 const delta=(label,a,b)=>{if(a!==b)lines.push(label+' '+a+' → '+b)};
 delta('Armor Class',old.ac,next.ac);
 delta('Passive Perception',old.passive_perception,next.passive_perception);
 for(const [i,name] of abilities.entries())delta(name+' saving throw',old.saves[i],next.saves[i]);
 for(const [i,name] of skills.entries())delta(name+' check',old.skills[i],next.skills[i]);
 if(JSON.stringify(before.character.combat.attacks)!==JSON.stringify(after.character.combat.attacks)||old.attacks.length!==next.attacks.length){
  lines.push('Configured attacks changed; review individual attacks separately.');
 }else{
  for(const [i,a] of old.attacks.entries()){
   const b=next.attacks[i],label='Attack '+(i+1)+' · '+a.name;
   delta(label+' attack bonus',a.attack_bonus,b.attack_bonus);
   delta(label+' damage',damageText(a),damageText(b));
   delta(label+' critical threshold',a.critical_threshold,b.critical_threshold);
   delta(label+' training',a.trained?'trained':'untrained',b.trained?'trained':'untrained');
  }
 }
 return lines;
}
