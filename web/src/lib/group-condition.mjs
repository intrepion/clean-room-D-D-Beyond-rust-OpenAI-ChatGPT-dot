// An explicit bookkeeping preview only. Native command validation remains
// authoritative, including supported condition names and atomic edits.
export function groupConditionPreview(campaign,e,ids,condition,remove,roundsText){
 if(!e||e.completion||!condition||ids.length===0||ids.length>30||new Set(ids).size!==ids.length)return null;
 const rounds=remove?null:Number(roundsText);
 if(!remove&&(roundsText===''||!Number.isInteger(rounds)||rounds<0||rounds>99))return null;
 const changes=[];
 for(const id of ids){
  const p=e.participants.find(p=>p.id===id);
  if(!p)return null;
  const old=(p.conditions??[]).find(([name])=>name===condition);
  changes.push({id,name:p.name,before:old?.[1]??null,after:rounds});
 }
 return {signature:JSON.stringify([campaign,e,ids,condition,rounds]),ids:[...ids],condition,rounds,changes};
}
