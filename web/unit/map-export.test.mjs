import test from 'node:test';
import assert from 'node:assert/strict';
import {captureMapImage} from '../src/lib/map-export.mjs';
test('visible snapshot is drawn once and encoded without touching a DM map',async()=>{
 const snapshot={terrain:[4],tokens:[]},drawn=[],png=new Blob(['image'],{type:'image/png'});
 const result=await captureMapImage(snapshot,s=>{drawn.push(s);return 'public canvas'},async canvas=>{assert.equal(canvas,'public canvas');return png},()=>snapshot);
 assert.equal(result,png);assert.deepEqual(drawn,[snapshot]);
});
test('reject missing, stale, invalid or failed encodings',async()=>{
 const snapshot={terrain:[4]},draw=()=>null,png=new Blob(['image'],{type:'image/png'});
 await assert.rejects(captureMapImage(null,()=>assert.fail('must not draw'),async()=>png,()=>null),/No visible map/);
 await assert.rejects(captureMapImage(snapshot,draw,async()=>null,()=>snapshot),/PNG encoding failed/);
 await assert.rejects(captureMapImage(snapshot,draw,async()=>new Blob(['x'],{type:'image/jpeg'}),()=>snapshot),/PNG encoding failed/);
 await assert.rejects(captureMapImage(snapshot,draw,async()=>new Blob([],{type:'image/png'}),()=>snapshot),/PNG encoding failed/);
 await assert.rejects(captureMapImage(snapshot,draw,async()=>png,()=>({terrain:[4]})),/Map changed/);
 await assert.rejects(captureMapImage(snapshot,draw,async()=>{throw Error('encoder unavailable')},()=>snapshot),/encoder unavailable/);
});
