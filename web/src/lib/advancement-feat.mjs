// Native feat review starts from the exact current staged candidate, not the
// saved character or an earlier already-applied feat result.
function signature(candidate,level,choice){return JSON.stringify([candidate,level,choice])}
export function previewAdvancementFeat(candidate,level,choice,request){
 if(!candidate)throw Error('Review advancement first.');
 if(!candidate.derived.unclaimed_feat_levels.includes(level))throw Error('Choose an unclaimed feat level.');
 const result=request({action:'advancement',character:candidate.character,change:{operation:'select',level,choice}});
 if(result.kind!=='sheet')throw Error('Unable to review feat');
 if(!result.sheet.character.feat_decisions?.some(d=>d.level===level&&JSON.stringify(d.choice)===JSON.stringify(choice)))throw Error('Unexpected reviewed feat');
 return {signature:signature(candidate,level,choice),sheet:result.sheet};
}
export function reviewedAdvancementFeat(review,candidate,level,choice){
 return review&&candidate&&review.signature===signature(candidate,level,choice)?review.sheet:null;
}
