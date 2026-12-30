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
