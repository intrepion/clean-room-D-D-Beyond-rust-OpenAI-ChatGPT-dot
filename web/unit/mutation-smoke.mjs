// Small bounded mutation check for client-side effect arithmetic.
import {mkdtemp, mkdir, readFile, writeFile, copyFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=await readFile(new URL('../src/lib/spell-resolution.mjs',import.meta.url),'utf8');
const cases=[
 ['cantrip threshold','level>=5','level>=6'],
 ['critical dice multiplier',"outcome==='critical'?2:1","outcome==='critical'?1:1"],
 ['half damage rounds down','Math.floor(safe/2)','Math.ceil(safe/2)'],
];
const dir=await mkdtemp(join(tmpdir(),'wayfarer-spell-mutants-'));
try{
 await mkdir(join(dir,'src/lib'),{recursive:true});await mkdir(join(dir,'unit'));
 await copyFile(new URL('./spell-resolution.test.mjs',import.meta.url),join(dir,'unit/spell-resolution.test.mjs'));
 for(const [name,old,replacement] of cases){
  assert.equal(source.split(old).length,2,'Stale mutation target: '+name);
  await writeFile(join(dir,'src/lib/spell-resolution.mjs'),source.replace(old,replacement));
  const run=spawnSync(process.execPath,['--test',join(dir,'unit/spell-resolution.test.mjs')],{encoding:'utf8',timeout:15000});
  assert.equal(run.status,1,'Mutation survived or test execution failed: '+name);
  assert.match(run.stdout,/AssertionError/,'Mutation did not fail a rule assertion: '+name);
  console.log('Killed:',name);
 }
}finally{await rm(dir,{recursive:true,force:true})}
