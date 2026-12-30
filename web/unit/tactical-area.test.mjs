import test from 'node:test';
import assert from 'node:assert/strict';
import {areaCells,areaTokens} from '../src/lib/tactical-area.mjs';
const base={width:7,height:7,feet:5,origin:{x:3,y:3},aim:{x:6,y:3},shape:'radius',length:10,lineWidth:10};
const at=(x,y)=>y*7+x;
const cells=(o)=>areaCells({...base,...o});
test('radius center-of-square includes origin, clips edges and uses map feet',()=>{
 assert.deepEqual(cells({}),[at(3,1),at(2,2),at(3,2),at(4,2),at(1,3),at(2,3),at(3,3),at(4,3),at(5,3),at(2,4),at(3,4),at(4,4),at(3,5)]);
 assert.deepEqual(cells({length:5,origin:{x:0,y:0}}),[at(0,0),at(1,0),at(0,1)]);
 assert.deepEqual(cells({feet:10,length:5}),[at(3,3)]);
});
test('cone and line exclude origin, follow direction and bound width and length',()=>{
 assert.deepEqual(cells({shape:'cone',length:15}),[at(5,2),at(6,2),at(4,3),at(5,3),at(6,3),at(5,4),at(6,4)]);
 assert.deepEqual(cells({shape:'line',length:15}),[at(4,2),at(5,2),at(6,2),at(4,3),at(5,3),at(6,3),at(4,4),at(5,4),at(6,4)]);
 assert.deepEqual(cells({shape:'line',length:10,lineWidth:1,aim:{x:4,y:4}}),[at(4,4)]);
 assert.deepEqual(cells({shape:'cone',length:5,aim:{x:2,y:3}}),[at(2,3)]);
});
test('input bounds and zero direction are rejected',()=>{
 for(const o of [{width:3},{width:41},{height:0},{feet:0},{feet:101},{origin:null},{origin:{x:-1,y:0}},{origin:{x:1,y:7}},{length:0},{length:1001},{length:1.5},{shape:'unknown'},{shape:'line',lineWidth:0},{shape:'line',lineWidth:1001},{shape:'cone',aim:null},{shape:'line',aim:{x:9,y:3}},{shape:'cone',aim:base.origin}])assert.throws(()=>cells(o));
});
test('one intersecting square is sufficient; footprints remain distinct and invalid ones reject',()=>{
 const a={id:1,x:1,y:1,size:2},b={id:2,x:3,y:3,size:1},c={id:3,x:0,y:5,size:2};
 assert.deepEqual(areaTokens(7,7,[a,b,c],[at(2,2),at(1,2),at(3,3)]),[a,b]);
 assert.deepEqual(areaTokens(7,7,[a,b,c],[]),[]);
 for(const [w,h,t] of [[3,7,[a]],[7,41,[a]],[7,7,Array(31).fill(a)],[7,7,[{...a,x:-1}]],[7,7,[{...a,size:0}]],[7,7,[{...a,x:6}]],[7,7,[{...a,y:6}]]])assert.throws(()=>areaTokens(w,h,t,[]));
});
