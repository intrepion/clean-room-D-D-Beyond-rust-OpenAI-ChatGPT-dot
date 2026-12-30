import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pngDimensions,stripCanvasMetadata,MAX_PNG_BYTES} from '../src/lib/handout-image.mjs';
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==','base64'));
const join=(...parts)=>Uint8Array.from(parts.flatMap(p=>[...p]));
test('bounds input before any pixel decoding',()=>{
 assert.deepEqual(pngDimensions(png),{width:1,height:1});
 assert.throws(()=>pngDimensions(png.slice(0,20)));
 assert.throws(()=>pngDimensions(new Uint8Array(MAX_PNG_BYTES+1)));
 for(const [i,v] of [[0,0],[11,1],[16,1],[18,4],[19,0],[20,1],[22,4],[23,0]]){const bad=png.slice();bad[i]=v;assert.throws(()=>pngDimensions(bad));}
});
test('strips ancillary bytes from normalized output; rejects malformed frames',()=>{
 const metadata=Uint8Array.from([0,0,0,3,116,69,88,116,65,66,67,0,0,0,0]);
 const source=join(png.slice(0,33),metadata,png.slice(33));assert.deepEqual(stripCanvasMetadata(source),png);
 assert.deepEqual(stripCanvasMetadata(png),png);
 const bad=png.slice();bad[33]=255;assert.throws(()=>stripCanvasMetadata(bad));
 assert.throws(()=>stripCanvasMetadata(png.slice(0,-12)));
 assert.throws(()=>stripCanvasMetadata(join(png,Uint8Array.of(0))));
 assert.throws(()=>stripCanvasMetadata(join(png.slice(0,33),png.slice(-12))));
 const len=png.slice();len[len.length-9]=1;assert.throws(()=>stripCanvasMetadata(join(len,Uint8Array.of(0))));
 const zero=Uint8Array.from([0,0,0,0,73,68,65,84,0,0,0,0]);
 assert.throws(()=>stripCanvasMetadata(join(png.slice(0,33),zero,png.slice(-12))));
});
