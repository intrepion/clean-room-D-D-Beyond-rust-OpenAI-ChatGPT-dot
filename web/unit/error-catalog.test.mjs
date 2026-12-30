import {test} from 'node:test';
import assert from 'node:assert/strict';
import {errorId,catalogFromSources,decodeResponse} from '../src/lib/error-catalog.mjs';
test('diagnostic IDs are stable, duplicate literals are allowed and collisions fail',()=>{
 assert.equal(errorId('diagnostic-27c2b53c4b7a6998'),'2120934366');
 assert.equal(errorId('diagnostic-1773e8f50279d500'),'2120934366');
 const messages=catalogFromSources(['invalid!("A")','invalid!(\n "A",\n) invalid!("🧭")']);
 assert.equal(messages[errorId('A')],'A');assert.equal(messages[errorId('🧭')],'🧭');
 assert.throws(()=>catalogFromSources(['invalid!("diagnostic-27c2b53c4b7a6998") invalid!("diagnostic-1773e8f50279d500")']),/collision/);
 assert.throws(()=>catalogFromSources(['invalid!(variable)']),/Unsupported/);
 assert.throws(()=>catalogFromSources(['fn ordinary(){}']),/Missing/);
});
test('only compact error IDs are decoded; unknown IDs fail closed',()=>{
 const messages=catalogFromSources(['invalid!("A")']);
 const original={kind:'roll',roll:{total:8}};assert.strictEqual(decodeResponse(original,messages),original);
 const entropy={kind:'error',error:'One or more dice require fresh entropy'};assert.strictEqual(decodeResponse(entropy,messages),entropy);
 assert.deepEqual(decodeResponse({kind:'error',error:'WL:'+errorId('A')},messages),{kind:'error',error:'A'});
 assert.deepEqual(decodeResponse({kind:'error',error:'WL:missing'},messages),{kind:'error',error:'Rules diagnostic unavailable. Reload the app.'});
 const invalid={kind:'error',error:null};assert.strictEqual(decodeResponse(invalid,messages),invalid);
});
