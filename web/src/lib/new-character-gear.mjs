// Starting gear is explicitly GM-approved manual selection, never purchase.
const signature=(candidate,selection)=>JSON.stringify([candidate,selection]);
export function previewDraftGear(candidate,selection,request){
 if(!candidate)throw Error('Review a new character first.');
 if(!Array.isArray(selection.items)||selection.items.length>3)throw Error('Choose up to three starting gear entries.');
 let result=request({action:'equipment',character:candidate.character,armor:selection.armor,shield:selection.shield});
 if(result.kind!=='sheet')throw Error('Unable to review armor');
 for(const item of selection.items){
  result=request({action:'add_item',character:result.sheet.character,item});
  if(result.kind!=='sheet')throw Error('Unable to review gear');
 }
 return {signature:signature(candidate,selection),sheet:result.sheet};
}
export function reviewedDraftGear(review,candidate,selection){
 return review&&candidate&&review.signature===signature(candidate,selection)?review.sheet:null;
}
