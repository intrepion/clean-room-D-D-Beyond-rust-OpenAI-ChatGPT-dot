// Fail CI on missing, stale, incomplete or modified generated catalog data.
import assert from 'node:assert/strict';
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
function execute(cmd){
 const bytes=Buffer.from(JSON.stringify(cmd)),ptr=ex.wl_input(bytes.length);assert.notEqual(ptr,0);
 new Uint8Array(ex.memory.buffer,ptr,bytes.length).set(bytes);
 const out=ex.wl_execute();
 return JSON.parse(Buffer.from(new Uint8Array(ex.memory.buffer,out,ex.wl_output_len())).toString());
}
for(const [action,field] of [['subclass_catalog','subclasses'],['rule_catalog','rules'],['spell_catalog','spells'],['weapon_catalog','weapons']]){
 const ordinary=JSON.parse(execFileSync('cargo',['run','--quiet','--locked','--manifest-path','../Cargo.toml','-p','wayfarer-cli'],{input:JSON.stringify({action}),maxBuffer:4*1024*1024}));
 assert.equal(ordinary.kind,action);
 assert.deepEqual(catalog[field],ordinary[field],field);
 assert.deepEqual(execute({action}),{kind:'error',error:'Use the bundled web reference catalog'});
}
assert.deepEqual(execute({action:'roll',sides:20,count:1,bonus:2,mode:'normal',entropy:[19]}),{kind:'roll',roll:{dice:[20],total:22}});
console.log('All four compressed catalogs exactly match the native Rust API; compact WASM uses bundled data.');
