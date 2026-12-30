import {reviewedNewCharacter} from './new-character-review.mjs';
// Exact origin review uses the unadjusted base draft and the explicitly
// selected origin base scores; it never applies bonuses to final scores.
export function previewDraftOrigin(base,data,mode,scope,origin,request){
 const initial=reviewedNewCharacter(base,data,mode,scope);
 if(!initial)throw Error('Review the new character again first.');
 if(JSON.stringify(origin.base_scores)!==JSON.stringify(data.scores))throw Error('Copy the reviewed builder scores as origin base before reviewing.');
 const result=request({action:'origin',character:initial.character,origin});
 if(result.kind!=='sheet')throw Error('Unable to review character origin');
 const {character:c,derived:d}=result.sheet;
 return {baseSignature:base.signature,originSignature:JSON.stringify(origin),sheet:result.sheet,
 text:[c.name+' · '+c.class+' · '+c.ancestry+' · '+c.background,
 'Base: '+origin.base_scores.join(' / ')+' · Final: '+c.scores.join(' / '),
 'HP '+c.hp+'/'+d.max_hp+' · AC '+d.ac+' · Initiative '+d.initiative,
 'Speed '+d.origin.speed+' ft · Origin feat: '+d.origin.feat,
 'Origin review only; no character has been added.'].join('\n')};
}
export function reviewedDraftOrigin(review,base,data,mode,scope,origin){
 return review&&base&&review.baseSignature===base.signature&&reviewedNewCharacter(base,data,mode,scope)&&review.originSignature===JSON.stringify(origin)?review.sheet:null;
}
