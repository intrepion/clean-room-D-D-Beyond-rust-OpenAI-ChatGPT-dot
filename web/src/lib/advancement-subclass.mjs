// Subclass selection is the native operation on a reviewed level candidate,
// never on the currently saved sheet. Repeating review restarts from the
// unchanged prerequisite, without adding the choice twice.
function signature(candidate,choice){return JSON.stringify([candidate,choice])}
export function previewAdvancementSubclass(candidate,choice,request){
 if(!candidate)throw Error('Review advancement first.');
 if(!candidate.derived.available_subclasses.includes(choice))throw Error('Choose an available subclass.');
 const result=request({action:'subclass',character:candidate.character,change:{operation:'choose',subclass:choice}});
 if(result.kind!=='sheet')throw Error('Unable to review subclass');
 if(!result.sheet.character.subclasses?.includes(choice))throw Error('Unexpected subclass review');
 return {signature:signature(candidate,choice),sheet:result.sheet};
}
export function reviewedAdvancementSubclass(review,candidate,choice){
 return review&&candidate&&review.signature===signature(candidate,choice)?review.sheet:null;
}
