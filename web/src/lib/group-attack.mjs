// Ordinary attacks only: no inferred features, cover, damage or conditions.
export function groupAttackReview(campaign,e,targets,roll){
 if(!e||e.completion||targets.length===0||targets.length>10)throw Error('Choose an active encounter and 1–10 targets.');
 if(new Set(targets.map(t=>t.id)).size!==targets.length)throw Error('Targets must be distinct.');
 const plans=targets.map(t=>{
  const p=e.participants.find(p=>p.id===t.id),bonus=Number(t.bonus),ac=Number(t.ac);
  if(!p||t.bonus===''||t.ac===''||!Number.isInteger(bonus)||bonus< -100||bonus>100||!Number.isInteger(ac)||ac<1||ac>40||!['normal','advantage','disadvantage'].includes(t.mode))throw Error('Choose each existing target, whole modifier -100 to 100, AC 1–40 and roll mode.');
  return {id:p.id,name:p.name,bonus,ac,mode:t.mode};
 });
 const rows=plans.map(p=>{
  const samples=p.mode==='normal'?1:2,result=roll({action:'roll',sides:20,count:1,bonus:p.bonus,mode:p.mode},samples);
  if(!result||!Array.isArray(result.dice)||result.dice.length!==samples||result.dice.some(d=>!Number.isInteger(d)||d<1||d>20))throw Error('Native attack roll unavailable.');
  const natural=p.mode==='advantage'?Math.max(...result.dice):Math.min(...result.dice);
  if(result.total!==natural+p.bonus)throw Error('Native attack roll unavailable.');
  const outcome=natural===1?'miss':natural===20?'critical':result.total>=p.ac?'hit':'miss';
  return {...p,dice:result.dice,natural,total:result.total,outcome};
 });
 return {signature:JSON.stringify([campaign,e,targets]),rows};
}


// Transfer adjudicated hits, never damage amounts. Critical only selects the
// existing native death-save treatment; the GM rolls actual damage separately.
function currentGroupAttackReview(review,campaign,e,targets){
 if(!review||!e||e.completion||review.signature!==JSON.stringify([campaign,e,targets]))return null;
 return review;
}
export function groupAttackDamagePlan(review,campaign,e,targets){
 if(!currentGroupAttackReview(review,campaign,e,targets))return null;
 const rows=review.rows.filter(r=>r.outcome==='hit'||r.outcome==='critical').map(r=>({id:r.id,outcome:'full',critical:r.outcome==='critical'}));
 return rows.length?rows:null;
}


// Only an explicitly selected private session, never an automatic combat log.
export function groupAttackJournalPlan(review,campaign,e,targets,session){
 if(!currentGroupAttackReview(review,campaign,e,targets)||!session||(session.events??[]).length>=20)return null;
 const notes=review.rows.map(row=>row.name+' (#'+row.id+') · '+row.mode+' ['+row.dice.join(', ')+'] kept '+row.natural+' '+(row.bonus>=0?'+':'')+row.bonus+' = '+row.total+' · '+row.outcome+' vs AC '+row.ac).join('\n');
 if(new TextEncoder().encode(notes).length>2048)return null;
 return {operation:'set_event',campaign,session:session.id,id:null,profile:{title:'Group attack review',world_time:'Round '+e.round,notes,quest:null,encounter:e.id}};
}
