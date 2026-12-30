// Draft options come from native derived values, not a separate rules table.
const sig=(candidate,skills)=>JSON.stringify([candidate,skills]);
export function previewDraftTraining(candidate,skills,request){
 if(!candidate)throw Error('Review a new character first.');
 const d=candidate.derived;
 if(!Array.isArray(skills)||skills.length!==d.class_skill_count||new Set(skills).size!==skills.length||!skills.every(i=>d.class_skill_options.includes(i)))throw Error('Choose exactly the listed number of distinct class skills.');
 const result=request({action:'class_training',character:candidate.character,skills});
 if(result.kind!=='sheet')throw Error('Unable to review class skills');
 return {signature:sig(candidate,skills),sheet:result.sheet,skills:[...skills]};
}
export function reviewedDraftTraining(review,candidate,skills){
 return review&&candidate&&review.signature===sig(candidate,skills)?review.sheet:null;
}
