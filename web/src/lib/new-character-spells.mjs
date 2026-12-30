// Native eligibility, preparation and slots are authoritative.
const signature=(candidate,names)=>JSON.stringify([candidate,names]);
export function previewDraftSpells(candidate,names,request){
 if(!candidate?.derived.spellcasting)throw Error('Review a character with base spellcasting first.');
 const profile=candidate.derived.spellcasting;
 if(!Array.isArray(names)||names.length>profile.cantrip_limit+profile.prepared_limit||new Set(names).size!==names.length)throw Error('Choose distinct spells within the native preparation limits.');
 let sheet=candidate;
 for(const name of names){
  const result=request({action:'spellbook',character:sheet.character,change:{operation:'add',name}});
  if(result.kind!=='sheet')throw Error('Unable to review spell');
  sheet=result.sheet;
 }
 const result=request({action:'spellbook',character:sheet.character,change:{operation:'set_prepared',names}});
 if(result.kind!=='sheet')throw Error('Unable to review spell preparation');
 return {signature:signature(candidate,names),sheet:result.sheet};
}
export function reviewedDraftSpells(review,candidate,names){
 return review&&candidate&&review.signature===signature(candidate,names)?review.sheet:null;
}
