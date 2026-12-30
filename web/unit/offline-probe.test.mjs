import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOfflineProbe} from '../src/lib/offline-probe.mjs';
const expected=['/engine-new.wasm','/catalog-new.gz'];
const expectedVersion="0.127.0";
const ready={assets:expected,complete:true,version:expectedVersion};
const pause=()=>Promise.resolve();
test('retries missing, rejected and incomplete replies; only exact assets signal readiness',async()=>{
 const worker={},states=[],replies=[null,new Error('closed port'),{assets:[expected[0]],complete:true,version:expectedVersion},{assets:'old',complete:true,version:expectedVersion},ready];let calls=0;
 const check=createOfflineProbe({getController:()=>worker,query:async()=>{const reply=replies[calls++];if(reply instanceof Error)throw reply;return reply},expected,expectedVersion,report:s=>states.push(s),wait:pause});
 await check();assert.equal(calls,5);assert.deepEqual(states,['checking','ready']);
});
test('bounded failure for absent or wrong controller; later event may succeed',async()=>{
 let current=null,calls=0;const next={},states=[];
 const check=createOfflineProbe({getController:()=>current,query:async()=>{calls++;return {assets:[]}},expected,expectedVersion,report:s=>states.push(s),wait:pause});
 await check();assert.equal(calls,0);assert.deepEqual(states,['checking','unavailable']);
 current=next;await check();assert.equal(calls,6);assert.deepEqual(states,['checking','unavailable','checking','unavailable']);
});
test('response from superseded controller cannot publish readiness',async()=>{
 const old={},next={},states=[],calls=[];let current=old,resolveOld;
 const check=createOfflineProbe({getController:()=>current,query:worker=>{calls.push(worker);return worker===old?new Promise(r=>resolveOld=r):Promise.resolve(ready)},expected,expectedVersion,report:s=>states.push(s),wait:pause});
 const first=check();current=next;resolveOld(ready);await first;assert.deepEqual(states,['checking','ready']);assert.deepEqual(calls,[old,next]);
});
test('new generation cancels prior late replies and pending retries',async()=>{
 const worker={},states=[];let finishQuery,finishWait,first=true;
 const check=createOfflineProbe({getController:()=>worker,query:()=>first?(first=false,new Promise(r=>finishQuery=r)):Promise.resolve(ready),expected,expectedVersion,report:s=>states.push(s),wait:pause});
 const orig=check();await check();finishQuery({assets:[]});await orig;assert.deepEqual(states,['checking','checking','ready']);
 let current=null;const states2=[];
 const delayed=createOfflineProbe({getController:()=>current,query:async()=>ready,expected,expectedVersion,report:s=>states2.push(s),wait:()=>new Promise(r=>finishWait=r)});
 const retry=delayed();current=worker;await delayed();finishWait();await retry;assert.deepEqual(states2,['checking','checking','ready']);
});

test('manifest alone cannot declare readiness and exact package version is required',async()=>{
 const worker={},states=[],checkOne=reply=>createOfflineProbe({getController:()=>worker,query:async()=>reply,expected,expectedVersion,report:s=>states.push(s),wait:pause})();
 for(const reply of [{assets:expected,version:expectedVersion},{assets:expected,complete:false,version:expectedVersion},{assets:expected,complete:true,version:'old'}]){
  states.length=0;await checkOne(reply);assert.deepEqual(states,['checking','unavailable']);
 }
 states.length=0;await checkOne(ready);assert.deepEqual(states,['checking','ready']);
});
