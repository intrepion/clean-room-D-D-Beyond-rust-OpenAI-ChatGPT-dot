import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,readdir,readFile,unlink,writeFile} from 'node:fs/promises';
// Build-only Binaryen optimizer, lockfile pinned. Pass only the WebAssembly
// features already enabled by the stable Rust wasm32 target. No runtime JS.
const raw='../target/wasm32-unknown-unknown/web-release/wayfarer_wasm.wasm';
const optimized='../target/wasm32-unknown-unknown/web-release/wayfarer_wasm.optimized.wasm';
execFileSync(process.execPath,['node_modules/binaryen/bin/wasm-opt',raw,'-Oz','--enable-bulk-memory','--enable-multivalue','--enable-mutable-globals','--enable-nontrapping-float-to-int','--enable-reference-types','--enable-sign-ext','-o',optimized],{stdio:'inherit'});
const file=await readFile(optimized);
if(!WebAssembly.validate(file))throw Error('Optimized WASM validation failed');
console.log('Optimized WASM: '+(await readFile(raw)).length+' → '+file.length+' bytes');

const name='engine-'+createHash('sha256').update(file).digest('hex').slice(0,20)+'.wasm';
await mkdir('public/generated',{recursive:true});
for(const entry of await readdir('public/generated'))if(/^engine-[a-f0-9]{20}\.wasm$/.test(entry)&&entry!==name)await unlink('public/generated/'+entry);
await writeFile('public/generated/'+name,file);
await mkdir('src/generated',{recursive:true});
await writeFile('src/generated/engine.ts','export const enginePath='+JSON.stringify('generated/'+name)+';\n');
