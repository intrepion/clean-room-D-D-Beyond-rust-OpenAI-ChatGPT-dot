// Explicit transient level/XP candidate. Bind the exact active saved entry and
// collection, not a display name or a previous preview's final sheet.
function scopeSignature(sheet,scope,progression){
 if(!sheet||scope?.active==null||!Array.isArray(scope.characters))return null;
 const entry=scope.characters.find(e=>e.id===scope.active);
 if(!entry||JSON.stringify(entry.character)!==JSON.stringify(sheet.character))return null;
 return JSON.stringify([scope,progression]);
}
export function previewAdvancementDraft(sheet,scope,progression,request){
 const signature=scopeSignature(sheet,scope,progression);
 if(!signature)throw Error('Choose a current saved character.');
 const result=request({action:'progression',character:sheet.character,progression});
 if(result.kind!=='sheet')throw Error('Unable to review advancement');
 if(JSON.stringify(result.sheet.character.progression)!==JSON.stringify(progression))throw Error('Unexpected reviewed advancement');
 return {signature,sheet:result.sheet};
}
export function reviewedAdvancementDraft(review,sheet,scope,progression){
 const signature=scopeSignature(sheet,scope,progression);
 return signature&&review&&review.signature===signature?review.sheet:null;
}
