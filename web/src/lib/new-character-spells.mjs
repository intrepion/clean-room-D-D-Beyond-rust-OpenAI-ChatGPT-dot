// Native eligibility, preparation and slots are authoritative.
const signature=(candidate,names)=>JSON.stringify([candidate,names]);
export function previewDraftSpells(candidate,names,request){
 if(!candidate?.derived.spellcasting)throw Error('Review a character with base spellcasting first.');
 const profile=candidate.derived.spellcasting;
 if(!Array.isArray(names)||names.length>profile.cantrip_limit+profile.prepared_limit||new Set(names).size!==names.length)throw Error('Choose distinct spells within the native preparation limits.');
 let sheet=candidate;
 for(const name of names){
  if(sheet.character.spellbook.entries.some(entry=>entry.name===name))continue;
  const result=request({action:'spellbook',character:sheet.character,change:{operation:'add',name}});
  if(result.kind!=='sheet')throw Error('Unable to review spell');
  sheet=result.sheet;
 }
 const result=request({action:'spellbook',character:sheet.character,change:{operation:'set_prepared',names}});
 if(result.kind!=='sheet')throw Error('Unable to review spell preparation');
 const before=candidate.character.spellbook,after=result.sheet.character.spellbook;
 if(JSON.stringify(before.spent)!==JSON.stringify(after.spent)||before.concentration!==after.concentration)throw Error('Unexpected spell resource change');
 if(!before.entries.every(entry=>after.entries.some(e=>e.name===entry.name)))throw Error('Unexpected spell removal');
 const prepared=after.entries.filter(e=>e.prepared).map(e=>e.name);
 if(prepared.length!==names.length||!names.every(name=>prepared.includes(name)))throw Error('Unexpected spell preparation');
 return {signature:signature(candidate,names),sheet:result.sheet};
}
export function reviewedDraftSpells(review,candidate,names){
 return review&&candidate&&review.signature===signature(candidate,names)?review.sheet:null;
}
