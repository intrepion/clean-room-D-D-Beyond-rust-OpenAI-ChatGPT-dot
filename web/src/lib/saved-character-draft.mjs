import {previewNewCharacter} from './new-character-review.mjs';
import {previewDraftOrigin} from './new-character-origin.mjs';
import {previewDraftTraining} from './new-character-training.mjs';
import {previewDraftGear} from './new-character-gear.mjs';
import {previewDraftSpells} from './new-character-spells.mjs';
export const DRAFT_KEY='wayfarer:character-draft:v1';
const bad=()=>{throw Error('Invalid saved character draft; discard or repair the draft before resuming.')};
const obj=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const str=v=>typeof v==='string'&&v.length<=1200;
const int=v=>Number.isSafeInteger(v)&&Math.abs(v)<=2147483647;
const list=(v,fn,max)=>Array.isArray(v)&&v.length<=max&&v.every(fn);
const six=v=>list(v,int,6)&&v.length===6;
const bool=v=>typeof v==='boolean';
const nullable=(v,fn)=>v===null||fn(v);
function identity(v){
 if(!obj(v,['name','class','ancestry','background','scores'])||![v.name,v.class,v.ancestry,v.background].every(str)||!six(v.scores))bad();
 return {name:v.name,class:v.class,ancestry:v.ancestry,background:v.background,scores:[...v.scores]};
}
function origin(v){
 if(v===null)return null;
 if(!obj(v,['species','size','elf_lineage','background','languages','base_scores','bonuses','feature_notes'])||![v.species,v.size,v.background].every(str)||!nullable(v.elf_lineage,str)||!list(v.languages,str,2)||v.languages.length!==2||!six(v.base_scores)||!six(v.bonuses)||!list(v.feature_notes,str,30))bad();
 return {species:v.species,size:v.size,elf_lineage:v.elf_lineage,background:v.background,languages:[...v.languages],base_scores:[...v.base_scores],bonuses:[...v.bonuses],feature_notes:[...v.feature_notes]};
}
function gear(v){
 if(v===null)return null;
 if(!obj(v,['armor','shield','items'])||!str(v.armor)||!bool(v.shield)||!list(v.items,i=>obj(i,['name','quantity','weight_hundredths'])&&str(i.name)&&int(i.quantity)&&nullable(i.weight_hundredths,int),3))bad();
 return {armor:v.armor,shield:v.shield,items:v.items.map(i=>({name:i.name,quantity:i.quantity,weight_hundredths:i.weight_hundredths}))};
}
export function draftDocument(data,mode,o,training,g,spells){
 if(!['manual','standard_array','point_buy'].includes(mode)||!nullable(training,v=>list(v,int,18))||!nullable(spells,v=>list(v,str,100)))bad();
 const document={format:'wayfarer-character-draft',version:1,identity:identity(data),mode,origin:origin(o),training:training===null?null:[...training],gear:gear(g),spells:spells===null?null:[...spells]};
 if(new TextEncoder().encode(JSON.stringify(document)).length>32768)bad();
 return document;
}
export function parseDraftDocument(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>32768)bad();
 let v;try{v=JSON.parse(raw)}catch{bad()}
 if(!obj(v,['format','version','identity','mode','origin','training','gear','spells'])||v.format!=='wayfarer-character-draft'||v.version!==1)bad();
 return draftDocument(v.identity,v.mode,v.origin,v.training,v.gear,v.spells);
}
export function resumeDraft(document,scope,request){
 const d=parseDraftDocument(JSON.stringify(document));
 const base=previewNewCharacter(d.identity,d.mode,scope,request);
 const o=d.origin===null?null:previewDraftOrigin(base,d.identity,d.mode,scope,d.origin,request);
 const t=d.training===null?null:previewDraftTraining(o?.sheet??base.sheet,d.training,request);
 const g=d.gear===null?null:previewDraftGear(t?.sheet??o?.sheet??base.sheet,d.gear,request);
 const s=d.spells===null?null:previewDraftSpells(g?.sheet??t?.sheet??o?.sheet??base.sheet,d.spells,request);
 return {document:d,base,origin:o,training:t,gear:g,spells:s,sheet:s?.sheet??g?.sheet??t?.sheet??o?.sheet??base.sheet};
}
