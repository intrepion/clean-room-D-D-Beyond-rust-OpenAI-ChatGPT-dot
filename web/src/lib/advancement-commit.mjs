// Final reviewed replacement is a read-only native collection operation
// until confirmed. Campaign snapshots and unrelated sheets stay identical.
export function prepareAdvancementCommit(candidate,collection,request){
 if(!candidate||collection?.active==null)throw Error('Review a current advancement draft.');
 const id=collection.active,index=collection.characters.findIndex(entry=>entry.id===id);
 if(index<0)throw Error('Review a current saved character.');
 const view=request({operation:'replace',id,character:candidate.character}),next=view?.collection;
 if(!next||!view.sheet||next.active!==id||next.version!==collection.version||next.next_id!==collection.next_id||next.characters.length!==collection.characters.length)throw Error('Unexpected native advancement collection.');
 if(JSON.stringify(next.campaigns)!==JSON.stringify(collection.campaigns)||JSON.stringify(next.library)!==JSON.stringify(collection.library))throw Error('Advancement would change unrelated records.');
 for(const [i,entry] of next.characters.entries()){
  const before=collection.characters[i];
  if(entry.id!==before.id||i!==index&&JSON.stringify(entry)!==JSON.stringify(before))throw Error('Advancement would change another character.');
 }
 const updated=next.characters[index].character,before=collection.characters[index].character;
 if(JSON.stringify(updated)!==JSON.stringify(candidate.character)||JSON.stringify(view.sheet.character)!==JSON.stringify(updated))throw Error('Native replacement did not retain the exact reviewed character.');
 const text=['Update '+updated.name+' (#'+id+')',
  'Level '+before.progression.level+' → '+updated.progression.level+' · XP '+before.progression.experience+' → '+updated.progression.experience,
  'Current HP '+before.hp+' → '+updated.hp+' · AC '+view.sheet.derived.ac,
  'Subclasses: '+(updated.subclasses?.join(', ')||'None')+' · Recorded feat decisions: '+(updated.feat_decisions?.length??0),
  'Prepared spells: '+(updated.spellbook.entries.filter(e=>e.prepared).map(e=>e.name).join(', ')||'None'),
  'Replace this saved character only? Linked campaign snapshots remain unchanged.'].join('\n');
 return {view,id,name:updated.name,text};
}
export function advancementCommitReceipt(plan,saved){
 return 'Updated '+plan.name+' (#'+plan.id+') · '+(saved?'Saved on this device.':'Not yet saved to device storage; export backup or retry.');
}
