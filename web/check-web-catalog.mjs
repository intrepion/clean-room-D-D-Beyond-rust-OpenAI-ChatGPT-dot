import {resolutionHints} from './src/lib/spell-resolution.mjs';
import {decodeResponse,errorId} from './src/lib/error-catalog.mjs';
import {loadErrorCatalog} from './error-catalog-build.mjs';
// Fail CI on missing, stale, incomplete or modified generated catalog data.
import assert from 'node:assert/strict';
import {encodeCommand} from './src/lib/command-transport.mjs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
const names=await readdir('dist/generated');
const catalogNames=names.filter(x=>/^catalog-[a-f0-9]{20}\.json\.gz$/.test(x));
assert.equal(catalogNames.length,1);
const packed=await readFile('dist/generated/'+catalogNames[0]);
assert.equal(catalogNames[0],'catalog-'+createHash('sha256').update(packed).digest('hex').slice(0,20)+'.json.gz');
const catalog=JSON.parse(gunzipSync(packed));
const engineNames=names.filter(x=>/^engine-[a-f0-9]{20}\.wasm$/.test(x));assert.equal(engineNames.length,1);
const {instance:{exports:ex}}=await WebAssembly.instantiate(await readFile('dist/generated/'+engineNames[0]));
assert.equal(ex.wl_transport_version(),3);
assert.deepEqual(catalog.errors,{...await loadErrorCatalog()});
function execute(cmd){
 const bytes=Buffer.from(JSON.stringify(encodeCommand(cmd))),ptr=ex.wl_input(bytes.length);assert.notEqual(ptr,0);
 new Uint8Array(ex.memory.buffer,ptr,bytes.length).set(bytes);
 const out=ex.wl_execute();
 return decodeResponse(JSON.parse(Buffer.from(new Uint8Array(ex.memory.buffer,out,ex.wl_output_len())).toString()),catalog.errors);
}
for(const [action,field] of [['subclass_catalog','subclasses'],['rule_catalog','rules'],['spell_catalog','spells'],['weapon_catalog','weapons']]){
 const ordinary=JSON.parse(execFileSync('cargo',['run','--quiet','--locked','--manifest-path','../Cargo.toml','-p','wayfarer-cli'],{input:JSON.stringify({action}),maxBuffer:4*1024*1024}));
 assert.equal(ordinary.kind,action);
 assert.deepEqual(catalog[field],ordinary[field],field);
 assert.deepEqual(execute({action}),{kind:'error',error:'Use the bundled web reference catalog'});
}
assert.deepEqual(execute({action:'roll',sides:20,count:1,bonus:2,mode:'normal',entropy:[19]}),{kind:'roll',roll:{dice:[20],total:22}});
for(const cmd of [
 {action:'roll',sides:1,count:1,bonus:0,mode:'normal',entropy:[0]},
 {action:'roll',sides:20,count:0,bonus:0,mode:'normal',entropy:[]},
 {action:'create',name:'',class:'fighter',ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]},
 {action:'collection',collection:{version:9,next_id:1,active:null,characters:[]},change:{operation:'inspect'}}
]){
 const ordinary=JSON.parse(execFileSync('cargo',['run','--quiet','--locked','--manifest-path','../Cargo.toml','-p','wayfarer-cli'],{input:JSON.stringify(cmd)}));
 assert.equal(ordinary.kind,'error');assert.deepEqual(execute(cmd),ordinary);
}

const spellText=JSON.parse(await readFile('reference/srd-spells.json','utf8')).spells;
assert.equal(Object.keys(resolutionHints).length,25);
for(const [name,hint] of Object.entries(resolutionHints)){
 const spell=catalog.spells.find(s=>s.name===name);
 assert.ok(spell,name);assert.equal(spell.level,hint.level,name);
 assert.ok(spellText[name].includes(hint.count+'d'+hint.sides),name);
 assert.ok(Number.isInteger(hint.page)&&hint.page>=107&&hint.page<=171,name);
}
console.log('All four compressed catalogs exactly match the native Rust API; compact WASM uses bundled data.');
// Exhaustive mechanical eligibility parity for compact class masks (the
// native catalog is the independent source). Level 20 exposes all base slots.
let checked=0;
for(const cls of ['barbarian','bard','cleric','druid','fighter','monk','paladin','ranger','rogue','sorcerer','warlock','wizard']){
 const initial=execute({action:'create',name:'Catalog verifier',class:cls,ancestry:'Human',background:'Sage',scores:[14,14,14,14,14,14]});
 assert.equal(initial.kind,'sheet');
 const raised=execute({action:'progression',character:initial.sheet.character,progression:{level:20,experience:355000}});
 assert.equal(raised.kind,'sheet');
 const {character,derived}=raised.sheet;
 for(const spell of catalog.spells){
  const result=execute({action:'spellbook',character,change:{operation:'add',name:spell.name}});
  const expected=!!derived.spellcasting&&spell.classes.includes(cls)&&spell.level<=derived.spellcasting.highest_slot;
  assert.equal(result.kind==='sheet',expected,cls+' · '+spell.name);
  checked++;
 }
}
const creatures=JSON.parse(await readFile('reference/srd-creatures.json','utf8'));
for(const {name} of creatures){
 const result=execute({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'library',change:{operation:'bookmark',key:{kind:'creature',name},enabled:true}}});
 assert.equal(result.kind,'collection',name);
}
const absent=execute({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'library',change:{operation:'bookmark',key:{kind:'creature',name:'Aboleth '},enabled:true}}});
assert.equal(absent.kind,'error');
const glossary=JSON.parse(await readFile('reference/srd-glossary-index.json','utf8'));
assert.equal(glossary.length,155);
assert.deepEqual(catalog.rules.map(({key,term,page,end_page,category})=>({key,term,page,end_page,category})),glossary);
const ruleKeys=new Set(glossary.map(r=>r.key));
for(const rule of catalog.rules){
 assert.ok(rule.text&&rule.related.every(key=>ruleKeys.has(key)&&key!==rule.key));
 const result=execute({action:'collection',collection:{version:1,next_id:1,active:null,characters:[]},change:{operation:'library',change:{operation:'bookmark',key:{kind:'rule',key:rule.key},enabled:true}}});
 assert.equal(result.kind,'collection',rule.key);
}
function raw(json){const bytes=Buffer.from(json),ptr=ex.wl_input(bytes.length);new Uint8Array(ex.memory.buffer,ptr,bytes.length).set(bytes);const out=ex.wl_execute();return JSON.parse(Buffer.from(new Uint8Array(ex.memory.buffer,out,ex.wl_output_len())).toString())}
for(const input of [
 '{"roll":{"sides":20,"sides":4,"count":1,"bonus":0,"mode":"normal","entropy":[0]}}',
 '{"roll":{"sides":20,"count":1,"bonus":0,"mode":"normal","entropy":[0],"extra":true}}',
 '{"roll":{"sides":20,"count":1,"bonus":0,"mode":"normal","entropy":[0]},"rule_catalog":null}',
 '{"collection":{"collection":{"version":1,"next_id":1,"active":null,"characters":[]},"change":{"inspect":{"extra":true}}}}',
 '{"action":"roll","sides":20,"count":1,"bonus":0,"mode":"normal","entropy":[0]}'
])assert.equal(raw(input).kind,'error',input);
assert.equal(raw('{}').error,'WL:'+errorId('Invalid command or character document'));
assert.equal(decodeResponse(raw('{}'),catalog.errors).error,'Invalid command or character document');
console.log('155 glossary keys and exact provenance; malformed external commands rejected; compact error catalog matches all literals.');
console.log(checked+' spell/class eligibility checks and '+creatures.length+' compact creature identities passed.');
