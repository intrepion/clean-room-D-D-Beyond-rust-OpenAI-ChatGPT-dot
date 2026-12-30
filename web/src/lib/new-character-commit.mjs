// Prepare an atomic native add without writing. Verify exact scope before
// asking the user to confirm the complete sheet.
export function prepareDraftCommit(candidate,collection,request){
 if(!candidate)throw Error('Review the new character again.');
 const view=request({operation:'add',character:candidate.character});
 const old=collection,next=view?.collection,id=old.next_id;
 if(!next||!view.sheet||next.active!==id||next.next_id!==id+1||next.version!==old.version||next.characters.length!==old.characters.length+1)throw Error('Native draft add returned an unexpected collection.');
 if(JSON.stringify(next.characters.slice(0,-1))!==JSON.stringify(old.characters)||JSON.stringify(next.campaigns)!==JSON.stringify(old.campaigns)||JSON.stringify(next.library)!==JSON.stringify(old.library))throw Error('Native draft add would change unrelated records.');
 const added=next.characters.at(-1);
 if(added.id!==id||JSON.stringify(added.character)!==JSON.stringify(candidate.character)||JSON.stringify(view.sheet.character)!==JSON.stringify(added.character))throw Error('Native draft add did not retain the exact reviewed character.');
 const c=added.character,d=view.sheet.derived;
 const text=[c.name+' · '+c.class+' · level '+c.progression.level,'Final scores: '+c.scores.join(' / '),
  'HP '+c.hp+'/'+d.max_hp+' · AC '+d.ac,
  'Origin: '+(c.origin?'Guided':'Manual')+' · '+(c.class_training?.length??0)+' guided class skills',
  'Gear entries: '+c.inventory.length,
  'Prepared spells: '+(c.spellbook.entries.filter(e=>e.prepared).map(e=>e.name).join(', ')||'None'),
  'Add one new character without changing the existing ledger?'].join('\n');
 return {view,id,name:c.name,text};
}
export function draftCommitReceipt(plan,saved){
 return 'Created '+plan.name+' (#'+plan.id+') · '+(saved?'Saved on this device.':'Not yet saved to device storage; export backup or retry.');
}
