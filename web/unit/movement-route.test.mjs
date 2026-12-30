import test from 'node:test';
import assert from 'node:assert/strict';
import {movementRoute} from '../src/lib/movement-route.mjs';
const blank=()=>({width:6,height:6,feet:5,terrain:Array(36).fill(0),overlays:[],tokens:[{id:1,x:0,y:0,size:1}]});
test('routes count diagonal as one step, never duplicate a shared endpoint, and count revisits',()=>{
 const m=blank();
 const result=movementRoute(m,1,[{x:2,y:2},{x:4,y:2},{x:2,y:2}]);
 assert.deepEqual(result.cells,[{x:0,y:0},{x:1,y:1},{x:2,y:2},{x:3,y:2},{x:4,y:2},{x:3,y:2},{x:2,y:2}]);
 assert.equal(result.distance,30);
 assert.deepEqual(movementRoute(m,1,[{x:0,y:0}]).cells,[{x:0,y:0}]);
 assert.equal(movementRoute(m,1,[]).distance,0);
});
test('steep and shallow legs step symmetrically in all directions',()=>{
 const m=blank();m.tokens[0].x=4;m.tokens[0].y=4;
 const a=movementRoute(m,1,[{x:2,y:0},{x:5,y:1},{x:1,y:4}]);
 assert.equal(a.distance,(4+3+4)*5);assert.deepEqual(a.cells.at(-1),{x:1,y:4});
 for(let i=1;i<a.cells.length;i++){assert.equal(Math.max(Math.abs(a.cells[i].x-a.cells[i-1].x),Math.abs(a.cells[i].y-a.cells[i-1].y)),1)}
});
test('full footprint reports descriptive wall, difficulty, obstacles, occupancy and elevation without editing',()=>{
 const m=blank();m.tokens[0].size=2;m.tokens.push({id:2,x:3,y:2,size:1});m.terrain[8]=3;m.terrain[9]=1;m.terrain[15]=2;m.overlays=[{cell:8,obstacle:true,elevation:15},{cell:14,obstacle:false,elevation:-5}];
 const saved=structuredClone(m),r=movementRoute(m,1,[{x:2,y:1}]);
 assert.equal(r.distance,10);assert.deepEqual(r.walls,1);assert.deepEqual(r.difficult,2);assert.deepEqual(r.water,1);assert.deepEqual(r.obstacles,2);assert.deepEqual(r.occupied,1);assert.deepEqual([r.minElevation,r.maxElevation],[-5,15]);assert.deepEqual(m,saved);
});
test('invalid routes, tokens, map dimensions and footprints are rejected',()=>{
 const m=blank();
 assert.throws(()=>movementRoute(m,8,[]),/token/);
 for(const p of [{x:-1,y:0},{x:6,y:0},{x:0,y:6},{x:0.5,y:1},{x:1,y:NaN}])assert.throws(()=>movementRoute(m,1,[p]),/footprint/);
 assert.throws(()=>movementRoute(m,1,Array(13).fill({x:0,y:0})),/waypoints/);
 m.tokens[0].size=2;assert.throws(()=>movementRoute(m,1,[{x:5,y:0}]),/footprint/);
});
test('legacy maps without overlays and invalid stored token bounds',()=>{
 const m=blank();delete m.overlays;assert.equal(movementRoute(m,1,[{x:1,y:0}]).minElevation,0);
 m.tokens[0].x=6;assert.throws(()=>movementRoute(m,1,[]),/footprint/);
});
