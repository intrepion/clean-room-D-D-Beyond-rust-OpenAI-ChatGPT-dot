// Read-only selected campaign readiness. Never infer identity by name, or
// treat an intentional noncombat session or unlinked guest as a failure.
export function tableReadiness(collection,campaignId,sessionId,encounterId){
 const c=collection?.campaigns?.campaigns?.find(item=>item.id===campaignId);
 if(!c)return null;
 const party=c.party??[],linked=party.filter(p=>p.character_id!=null),guests=party.length-linked.length;
 const missingRows=linked.filter(p=>!collection.characters.some(entry=>entry.id===p.character_id)),missing=missingRows.length;
 const roster=missing?'review':party.length?'ready':'optional';
 const sessions=c.sessions??[],s=sessions.find(entry=>entry.id===sessionId);
 const session=s?'ready':sessions.length?'review':'optional';
 const tasks=c.prep?.tasks??[],open=tasks.filter(t=>!t.done).length;
 const prep=open?'review':tasks.length?'ready':'optional';
 const encounters=c.encounters??[],e=encounters.find(entry=>entry.id===encounterId);
 const encounter=e?(e.participants.length?'ready':'review'):encounters.length?'review':'optional';
 const shared=(s?.handouts??[]).filter(h=>h.shared).length,brief=Boolean(c.prep?.brief?.trim()),recap=Boolean(s?.recap?.text?.trim());
 return {id:c.id,name:c.name,archived:Boolean(c.archived),sessionId:s?.id??null,encounterId:e?.id??null,missingPartyId:missingRows[0]?.id??null,openTaskId:tasks.find(t=>!t.done)?.id??null,rows:[
  {step:'party',state:roster,detail:(linked.length-missing)+' linked sheets · '+missing+' missing · '+guests+' guests/NPCs'},
  {step:'session',state:session,detail:s?s.title+' (#'+s.id+')':sessions.length?'Choose an existing session':'No session yet; create when useful'},
  {step:'prep',state:prep,detail:open+' open / '+tasks.length+' prep tasks'},
  {step:'encounter',state:encounter,detail:e?e.name+' (#'+e.id+') · '+(e.completion?'Finished':e.participants.length+' participants') :encounters.length?'Choose an encounter if needed':'No encounter; noncombat play is valid'},
  {step:'handoff',state:brief||recap||shared?'ready':'optional',detail:(brief?'Public brief ready':'No public brief')+' · '+(recap?'Recap ready':'No public recap')+' · '+shared+' shared handouts'}
 ]};
}

// Resolve only the existing live scope; guidance never changes selection
// or writes a record. IDs identify the exact row even with duplicate names.
export function tableReadinessTarget(review,live,step){
 if(!review||!live||JSON.stringify(review)!==JSON.stringify(live))return null;
 switch(step){
 case 'party':return live.missingPartyId!=null?{id:'party-list',memberId:live.missingPartyId}:{id:'party-character',fallback:'party-custom-name'};
 case 'prep':return live.openTaskId!=null?{id:'prep-tasks',taskId:live.openTaskId}:{id:'prep-task-title'};
 case 'session':return {id:live.sessionId!=null?'planner-session':'session-title'};
 case 'encounter':return {id:live.encounterId!=null?'encounter-select':'encounter-name'};
 case 'handoff':return live.sessionId!=null?{id:'handout-session',sessionId:live.sessionId}:{id:'prep-brief'};
 default:return null;
 }
}
