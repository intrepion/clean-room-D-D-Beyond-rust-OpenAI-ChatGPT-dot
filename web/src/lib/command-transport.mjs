// Compact WASM uses externally-tagged *commands* to avoid staging their
// large enum payloads in Serde Content. Persisted documents and responses
// deliberately retain their original wire schema.
function tag(value,key,domain){
 if(!value||typeof value!=='object'||Array.isArray(value)||!Object.hasOwn(value,key)||typeof value[key]!=='string')throw Error('Invalid '+domain+' command');
 const {[key]:name,...fields}=value;
 // Transform only actual nested command fields, never arbitrary user data.
 if(domain==='root'&&['collection','combat','spellbook','subclass','advancement'].includes(name)&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation',name);
 }else if(domain==='collection'&&['campaign','campaign_timed','library'].includes(name)&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation',name==='library'?'library':'campaign');
 }else if(domain==='campaign'&&name==='vitality'&&Object.hasOwn(fields,'change')){
  fields.change=tag(fields.change,'operation','vitality');
 }
 return Object.keys(fields).length?{[name]:fields}:name;
}
export function encodeCommand(value){return tag(value,'action','root')}
