import {createHash} from 'node:crypto';
import {mkdir,readdir,readFile,unlink,writeFile} from 'node:fs/promises';
const file=await readFile('../target/wasm32-unknown-unknown/web-release/wayfarer_wasm.wasm');
const name='engine-'+createHash('sha256').update(file).digest('hex').slice(0,20)+'.wasm';
await mkdir('public/generated',{recursive:true});
for(const entry of await readdir('public/generated'))if(/^engine-[a-f0-9]{20}\.wasm$/.test(entry)&&entry!==name)await unlink('public/generated/'+entry);
await writeFile('public/generated/'+name,file);
await mkdir('src/generated',{recursive:true});
await writeFile('src/generated/engine.ts','export const enginePath='+JSON.stringify('generated/'+name)+';\n');
