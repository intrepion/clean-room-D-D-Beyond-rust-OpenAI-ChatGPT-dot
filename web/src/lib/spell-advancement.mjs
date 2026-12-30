// Compare only authoritative native derived values, never invent a cast or slot.
function pool(values){return values.flatMap((n,i)=>n?['L'+(i+1)+' × '+n]:[]).join(', ')||'none'}
function tracked(value){return value?(value.casting.pact?'Pact Magic':'Ordinary'):'none'}
export function spellAdvancementLines(before,after){
 const lines=[];
 const old=before.spellcasting,next=after.spellcasting;
 const delta=(label,a,b)=>{if(a!==b)lines.push(label+' '+a+' → '+b)};
 delta('Tracked spell pool',tracked(old),tracked(next));
 if(old&&next){
  delta('Spell attack bonus',old.casting.attack,next.casting.attack);
  delta('Spell save DC',old.casting.dc,next.casting.dc);
  delta('Prepared spells',old.prepared+'/'+old.prepared_limit,next.prepared+'/'+next.prepared_limit);
  delta('Cantrips',old.cantrips+'/'+old.cantrip_limit,next.cantrips+'/'+next.cantrip_limit);
  delta('Highest tracked slot',old.highest_slot,next.highest_slot);
 }
 delta('Tracked slot capacity',pool(old?.casting.slots??[]),pool(next?.casting.slots??[]));
 delta('Tracked slots remaining',pool(old?.remaining??[]),pool(next?.remaining??[]));
 const oldPlan=before.multiclass_slots,nextPlan=after.multiclass_slots;
 if(oldPlan||nextPlan){
  delta('Combined ordinary capacity',pool(oldPlan?.regular??[]),pool(nextPlan?.regular??[]));
  delta('Combined Pact Magic capacity',pool(oldPlan?.pact??[]),pool(nextPlan?.pact??[]));
  if(lines.length)lines.push('Secondary spell selection and untracked pool spending remain manual.');
 }
 return lines;
}
