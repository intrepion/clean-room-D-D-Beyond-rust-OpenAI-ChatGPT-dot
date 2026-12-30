import {prepareAdvancementCommit} from './advancement-commit.mjs';
// One in-memory receipt for an exact durable advancement commit. Any later
// collection change, selection change or reload invalidates it.
export function createAdvancementUndo(before,plan,saved){
 if(!saved)return null;
 const entry=before.characters.find(e=>e.id===plan.id);
 if(!entry||before.active!==plan.id||plan.view.collection.active!==plan.id)return null;
 return {id:plan.id,prior:structuredClone(entry.character),expected:JSON.stringify(plan.view.collection)};
}
export function prepareAdvancementUndo(receipt,current,request){
 if(!receipt||current?.active!==receipt.id||JSON.stringify(current)!==receipt.expected)throw Error('The reviewed advancement is no longer current.');
 return prepareAdvancementCommit({character:receipt.prior},current,request);
}
export function advancementUndoReceipt(plan,saved){
 return 'Restored '+plan.name+' (#'+plan.id+') · '+(saved?'Saved on this device.':'Not yet saved to device storage; export backup or retry.');
}
