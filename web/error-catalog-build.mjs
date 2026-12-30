import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {catalogFromSources} from './src/lib/error-catalog.mjs';
async function sources(dir){
 const files=[];
 for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
  const path=join(dir,entry.name);
  if(entry.isDirectory())files.push(...await sources(path));
  else if(entry.name.endsWith('.rs'))files.push(await readFile(path,'utf8'));
 }
 return files;
}
export async function loadErrorCatalog(){return catalogFromSources(await sources('../crates/rules/src'))}
