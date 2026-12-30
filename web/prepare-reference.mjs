// The canonical JSON remains readable in the repository. The web payload
// stores compressed reference data locally and decodes with native browser APIs.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
await mkdir('public/generated',{recursive:true});
for(const name of ['srd-creatures','srd-spells']){
 const plain=await readFile('reference/'+name+'.json');
 const compressed=gzipSync(plain,{level:9});
 if(!gunzipSync(compressed).equals(plain))throw Error('Reference round-trip failed');
 await writeFile('public/generated/'+name+'.json.gz',compressed);
}

// The compact browser engine retains every mechanical rule, but omits
// catalogue-only response serializers and reference prose. Generate the
// complete catalogue from the ordinary native Rust API, not a second table.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readdir,unlink} from 'node:fs/promises';
import {loadErrorCatalog} from './error-catalog-build.mjs';
const catalog={errors:await loadErrorCatalog()};
for(const [action,field] of [['subclass_catalog','subclasses'],['rule_catalog','rules'],['spell_catalog','spells'],['weapon_catalog','weapons']]){
 const result=JSON.parse(execFileSync('cargo',['run','--quiet','--locked','--manifest-path','../Cargo.toml','-p','wayfarer-cli'],{input:JSON.stringify({action}),maxBuffer:4*1024*1024}));
 if(result.kind!==action||!Array.isArray(result[field])||!result[field].length)throw Error('Incomplete native catalog: '+action);
 catalog[field]=result[field];
}
const plain=Buffer.from(JSON.stringify(catalog)),compressed=gzipSync(plain,{level:9});
if(!gunzipSync(compressed).equals(plain))throw Error('Catalog round-trip failed');
const name='catalog-'+createHash('sha256').update(compressed).digest('hex').slice(0,20)+'.json.gz';
for(const entry of await readdir('public/generated'))if(/^catalog-[a-f0-9]{20}\.json\.gz$/.test(entry)&&entry!==name)await unlink('public/generated/'+entry);
await writeFile('public/generated/'+name,compressed);
await mkdir('src/generated',{recursive:true});
await writeFile('src/generated/catalog.ts','export const catalogPath='+JSON.stringify('generated/'+name)+';\n');
console.log('Native reference catalog: '+plain.length+' → '+compressed.length+' bytes');
