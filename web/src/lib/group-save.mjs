// Ordinary saving throws, not death saves. Outcomes use the native roll
// total and explicitly chosen GM DC/modifiers rather than inferred stats.
export const saveAbilities=['strength','dexterity','constitution','intelligence','wisdom','charisma'];
export function groupSaveReview(campaign,e,targets,ability,dcText,roll){
 if(!e||e.completion||targets.length===0||targets.length>10||!saveAbilities.includes(ability)||dcText==='')throw Error('Choose an active encounter, ability, DC and 1–10 targets.');
 const dc=Number(dcText);
 if(!Number.isInteger(dc)||dc<1||dc>40)throw Error('Choose a whole DC from 1 to 40.');
 if(new Set(targets.map(t=>t.id)).size!==targets.length)throw Error('Targets must be distinct.');
 const plans=targets.map(t=>{
  const p=e.participants.find(p=>p.id===t.id),bonus=Number(t.bonus);
  if(!p||t.bonus===''||!Number.isInteger(bonus)||bonus< -100||bonus>100||!['normal','advantage','disadvantage'].includes(t.mode))throw Error('Choose each existing target, whole modifier from -100 to 100 and roll mode.');
  return {id:p.id,name:p.name,bonus,mode:t.mode};
 });
 const rows=plans.map(p=>{
  const samples=p.mode==='normal'?1:2,result=roll({action:'roll',sides:20,count:1,bonus:p.bonus,mode:p.mode},samples);
  if(!result||!Number.isInteger(result.total)||!Array.isArray(result.dice)||result.dice.length!==samples||result.dice.some(d=>!Number.isInteger(d)||d<1||d>20))throw Error('Native saving throw roll unavailable.');
  return {...p,dice:result.dice,total:result.total,succeeded:result.total>=dc};
 });
 return {signature:JSON.stringify([campaign,e,targets,ability,dc]),ability,dc,rows};
}

// Both downstream drafts require precisely the same current review.
function currentGroupSaveReview(review,campaign,e,targets,ability,dcText){
 if(!review||!e||e.completion||
 review.signature!==JSON.stringify([campaign,e,targets,ability,Number(dcText)]))return null;
 return review;
}
// Explicit handoff only; damage type, amount and defenses remain GM decisions.
export function groupSaveDamagePlan(review,campaign,e,targets,ability,dcText,successOutcome){
 if(!['half','none'].includes(successOutcome)||!currentGroupSaveReview(review,campaign,e,targets,ability,dcText))return null;
 return review.rows.map(row=>({id:row.id,outcome:row.succeeded?successOutcome:'full'}));
}
// Copy failures only; the specific condition and duration are new GM choices.
export function groupSaveConditionPlan(review,campaign,e,targets,ability,dcText){
 if(!currentGroupSaveReview(review,campaign,e,targets,ability,dcText))return null;
 const ids=review.rows.filter(row=>!row.succeeded).map(row=>row.id);
 return ids.length?ids:null;
}


// Explicit private timeline entry; no automatic action or condition effects.
export function groupSaveJournalPlan(review,campaign,e,targets,ability,dcText,session){
 if(!currentGroupSaveReview(review,campaign,e,targets,ability,dcText)||!session||(session.events??[]).length>=20)return null;
 const notes=review.rows.map(row=>row.name+' (#'+row.id+') · '+row.mode+' ['+row.dice.join(', ')+'] '+(row.bonus>=0?'+':'')+row.bonus+' = '+row.total+' · '+(row.succeeded?'success':'failure')).join('\n');
 if(new TextEncoder().encode(notes).length>2048)return null;
 return {operation:'set_event',campaign,session:session.id,id:null,profile:{title:'Group '+review.ability+' saves (DC '+review.dc+')',world_time:'Round '+e.round,notes,quest:null,encounter:e.id}};
}
