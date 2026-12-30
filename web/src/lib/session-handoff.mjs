// Private, read-only context for ending one exact session. Campaign-wide
// records are explicitly identified as such; they aren't session outcomes.
export function sessionHandoff(collection,campaignId,sessionId,encounterId){
 const c=collection?.campaigns?.campaigns?.find(c=>c.id===campaignId);
 if(!c)return null;
 const s=(c.sessions??[]).find(s=>s.id===sessionId);
 if(!s)return {campaign:c.name,id:c.id,archived:Boolean(c.archived),session:null,rows:[],encounters:[]};
 const scenes=s.scenes??[],open=scenes.filter(scene=>!scene.done).length;
 const ids=new Set(scenes.map(scene=>scene.profile.encounter).filter(id=>id!=null));
 if(encounterId!=null)ids.add(encounterId);
 const encounters=[...ids].map(id=>{
  const e=(c.encounters??[]).find(e=>e.id===id);
  if(!e)return {id,name:'Missing encounter',scope:'Unavailable',detail:'Review the stale link or selection.'};
  const participants=e.participants??[],conditions=participants.reduce((n,p)=>n+(p.conditions??[]).length,0),concentrating=participants.filter(p=>Boolean(p.concentration)).length,effects=(e.spell_effects??[]).filter(x=>x.profile.active).length;
  const scope=scenes.some(scene=>scene.profile.encounter===id)?'Session scene link':'Current selected encounter (not session-linked)';
  return {id,name:e.name,scope,detail:(e.completion?'Finished':'Not marked finished')+' · '+participants.length+' participants · '+conditions+' conditions · '+concentrating+' concentration · '+effects+' active spell effects'};
 });
 const tasks=c.prep?.tasks??[],pending=tasks.filter(t=>!t.done).length,recap=Boolean(s.recap?.text?.trim()),handouts=(s.handouts??[]).filter(h=>h.shared).length;
 const rewards=c.rewards??[],active=rewards.filter(r=>!r.reversed).length;
 return {campaign:c.name,id:c.id,archived:Boolean(c.archived),session:{id:s.id,date:s.date,title:s.title},encounters,rows:[
  {label:'Session scenes',detail:open+' unfinished / '+scenes.length+' planned; optional if not used.'},
  {label:'Public handoff',detail:(recap?'Recap published':'No recap published')+' · '+handouts+' shared handouts'},
  {label:'Campaign preparation',detail:pending+' open / '+tasks.length+' tasks; campaign-wide.'},
  {label:'Campaign rewards',detail:active+' recorded · '+(rewards.length-active)+' reversed; campaign-wide, not a session balance. Review any unrecorded rewards manually.'},
  {label:'Table decision',detail:'Confirm conditions, rests, advancement and rewards with the table. Nothing is automatically cleared, granted, or finished.'},
 ]};
}
