// A draft is transient and read-only until the explicit collection add.
// The scope is the complete current saved collection, not just a name/id.
const signature=(data,mode,scope)=>JSON.stringify([data,mode,scope]);
export function previewNewCharacter(data,mode,scope,request){
 if(mode!=='manual'){
  const budget=request({action:'ability_budget',mode,scores:data.scores});
  if(budget.kind!=='budget')throw Error('Unable to review ability scores');
 }
 const result=request({action:'create',...data});
 if(result.kind!=='sheet')throw Error('Unable to review character');
 const {character:c,derived:d}=result.sheet;
 return {signature:signature(data,mode,scope),sheet:result.sheet,
  text:[c.name+' · '+c.class+' · level '+c.progression.level,
   'Scores: '+c.scores.join(' / ')+' · '+(mode==='manual'?'Manual final scores':mode==='standard_array'?'Standard array':'Point buy'),
   'HP '+c.hp+'/'+d.max_hp+' · AC '+d.ac+' · Initiative '+d.initiative+' · Proficiency '+d.proficiency,
   'Review only; no character has been added.'].join('\n')};
}
export function reviewedNewCharacter(review,data,mode,scope){
 return review&&review.signature===signature(data,mode,scope)?review.sheet:null;
}
