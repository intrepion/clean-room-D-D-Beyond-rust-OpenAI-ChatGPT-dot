// A readiness review is guidance, not a legality claim. It uses saved
// identity and native-derived limits, never guesses how scores were generated.
export function characterReadiness(sheet){
 if(!sheet)return [];
 const {character:c,derived:d}=sheet;
 const training=c.class_training?.length??0,manual=c.proficient?.filter(Boolean).length??0;
 const equipment=c.inventory?.length??0,spells=d.spellcasting;
 return [
  {id:'identity',status:'recorded',text:c.name+' · '+c.class+' · level '+c.progression.level},
  {id:'abilities',status:'recorded',text:'Final scores: '+c.scores.join(' / ')+'; generation method is not recorded'},
  {id:'origin',status:d.origin?'recorded':'manual',text:d.origin?'Guided SRD origin applied':'Manual ancestry/background; review with your GM if needed'},
  {id:'training',status:training===d.class_skill_count?'recorded':manual?'manual':'review',text:training+' / '+d.class_skill_count+' guided class skills; '+manual+' manually marked skills'},
  {id:'equipment',status:equipment?'recorded':'review',text:equipment+' inventory '+(equipment===1?'entry':'entries')+' · AC '+d.ac+'; confirm starting gear at your table'},
  {id:'spells',status:!spells?'not-applicable':spells.prepared||spells.cantrips?'recorded':'review',text:!spells?'No base spellcasting profile':spells.prepared+' / '+spells.prepared_limit+' prepared; '+spells.cantrips+' / '+spells.cantrip_limit+' cantrips; other sources may be manual'},
 ];
}
