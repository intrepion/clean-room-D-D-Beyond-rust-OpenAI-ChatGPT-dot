// Compact v2/v3 WASM tags commands; v4 additionally tags four data enums
// at their exact schema locations. Never change backup/response shapes or
// mutate the caller's object. Unknown or malformed fields reach validation.
function field(value,key,map){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(value,key))return value;
 return {...value,[key]:map(value[key])};
}
function many(value,map){return Array.isArray(value)?value.map(map):value}
function data(value){return tag(value,'kind','data',4)}
function character(value){return field(value,'feat_decisions',v=>many(v,d=>field(d,'choice',data)))}
function campaign(value){return field(value,'dm_pins',v=>many(v,data))}
function homebrew(value){return field(value,'data',data)}
function library(value){
 value=field(value,'bookmarks',v=>many(v,data));
 return field(value,'homebrew',v=>many(v,homebrew));
}
function collection(value){
 value=field(value,'characters',v=>many(v,c=>field(c,'character',character)));
 value=field(value,'campaigns',v=>field(v,'campaigns',cs=>many(cs,campaign)));
 return field(value,'library',library);
}
function adapt(fields,domain,name){
 if(domain==='root'){
  return field(field(fields,'character',character),'collection',collection);
 }
 if(domain==='collection'){
  if(name==='import_campaign')return field(fields,'bundle',collection);
  if(name==='add'||name==='replace')return field(fields,'character',character);
 }else if(domain==='library'){
  if(name==='bookmark')return field(fields,'key',data);
  if(name==='add'||name==='edit')return field(fields,'data',data);
  if(name==='import')return field(fields,'bundle',v=>field(v,'entries',es=>many(es,homebrew)));
 }else if(domain==='campaign'&&name==='set_dm_pins'){
  return field(fields,'pins',v=>many(v,data));
 }else if(domain==='advancement'&&name==='select'){
  return field(fields,'choice',data);
 }
 return fields;
}
function tag(value,key,domain,version){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(value,key)||typeof value[key]!=='string')throw Error('Invalid '+domain+' command');
 const {[key]:name,...raw}=value;
 const fields=version===4?adapt(raw,domain,name):raw;
 // Transform only actual nested command fields, never arbitrary user data.
 if(domain==='root'&&['collection','combat','spellbook','subclass','advancement'].includes(name)&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation',name,version);
 }else if(domain==='collection'&&['campaign','campaign_timed','library'].includes(name)&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation',name==='library'?'library':'campaign',version);
 }else if(domain==='campaign'&&name==='vitality'&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation','vitality',version);
 }
 return Object.keys(fields).length?{[name]:fields}:name;
}
export function encodeCommand(value,version=3){return tag(value,'action','root',version)}
