// Search only validated local campaign documents in the caller's selected library.
// Results carry identities and titles, not copies of private notes or extra data.
const normal=text=>text.normalize('NFC').toLowerCase();
export function searchCampaigns(campaigns,text){
 const query=normal(text.trim()),results=[];
 let total=0;
 if(!query)return {total,results};
 for(const c of campaigns){
  const worldNames=new Map((c.world??[]).map(w=>[w.id,w.profile.name]));
  const questNames=new Map((c.quests??[]).map(q=>[q.id,q.profile.name]));
  const encounterNames=new Map(c.encounters.map(e=>[e.id,e.name]));
  const add=(kind,id,title,fields)=>{
   if(!normal([title,...fields].join(' ')).includes(query))return;
   total++;
   if(results.length<50)results.push({campaign:c.id,campaignName:c.name,archived:Boolean(c.archived),kind,id,title});
  };
  for(const n of c.npcs??[]){const p=n.profile;add('npc',n.id,p.name,[p.role,p.location,p.attitude,p.notes,worldNames.get(p.location_id),worldNames.get(p.faction_id)]);}
  for(const q of c.quests??[]){const p=q.profile;add('quest',q.id,p.name,[p.notes,p.reward,p.status,...q.objectives.map(t=>t.title)]);}
  for(const s of c.sessions??[])add('session',s.id,s.title,[s.date,s.notes,...(s.events??[]).flatMap(e=>[e.profile.title,e.profile.notes,e.profile.world_time,questNames.get(e.profile.quest),encounterNames.get(e.profile.encounter)]),...(s.scenes??[]).flatMap(scene=>[scene.profile.title,scene.profile.notes,encounterNames.get(scene.profile.encounter)])]);
  for(const e of c.encounters)add('encounter',e.id,e.name,[...e.participants.map(p=>p.name),...(e.history??[]).map(h=>h.text),e.completion?.notes]);
  for(const w of c.world??[]){const p=w.profile;add('world',w.id,p.name,[p.kind,p.notes,p.relationship,worldNames.get(p.related)]);}
 }
 return {total,results};
}
