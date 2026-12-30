import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenAt,visibleScroll} from '../src/lib/map-navigation.mjs';
test('hit testing covers the full footprint, with exclusive far edges',()=>{
 const a={id:9,name:'Scout',x:1,y:2,size:2},b={id:10,name:'Scout',x:3,y:2,size:1},tokens=[a,b];
 assert.equal(tokenAt(tokens,1,2),a);
 assert.equal(tokenAt(tokens,2,3),a);
 assert.equal(tokenAt(tokens,3,2),b);
 assert.equal(tokenAt(tokens,0,2),undefined);
 assert.equal(tokenAt(tokens,1,1),undefined);
 assert.equal(tokenAt(tokens,2,4),undefined);
 assert.equal(tokenAt(tokens,3,3),undefined);
 assert.equal(tokenAt([],1,2),undefined);
});
test('scroll only enough to expose the cursor cell, without disrupting a visible cell',()=>{
 assert.equal(visibleScroll(32,64,64,96),32);
 assert.equal(visibleScroll(0,32,16,96),0);
 assert.equal(visibleScroll(128,160,32,96),64);
 assert.equal(visibleScroll(48,80,32,96),32);
 assert.equal(visibleScroll(32,128,32,96),32);
 assert.equal(visibleScroll(32,64,0,16),32); // oversized cell: align start
});
