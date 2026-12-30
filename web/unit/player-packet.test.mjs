import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewPlayerPacket,reviewedPlayerPacket} from '../src/lib/player-packet.mjs';
const c={id:1,name:'Campaign',party:[{character_id:2}],notes:'PRIVATE CAMPAIGN',sessions:[{id:3,title:'PRIVATE SESSION',notes:'PRIVATE NOTES',handouts:[{id:4,shared:true},{id:5,shared:false},{id:6,shared:true}]}],maps:[{id:7,name:'PRIVATE MAP',terrain:[1,2]}]};
const collection={characters:[{id:1,character:{name:'Twin'}},{id:2,character:{name:'Twin'}}],campaigns:{campaigns:[c,{...c,id:9}]},library:{private:'PRIVATE LIBRARY'}};
const selection={campaignId:1,characterId:2,sessionId:3,mapId:7,includeHandouts:true};
const snapshot={campaign:'Campaign',brief:'Public brief',character:{name:'Twin',class:'fighter',level:2,hp:10,max_hp:20,ac:15,id:2,secret:'PRIVATE SHEET'}};
const png='iVBORw0KGgo=';
const responses={
 player_snapshot:{kind:'player_snapshot',snapshot},
 player_journal:{kind:'player_journal',journal:{recap:'Public recap',notes:'PRIVATE JOURNAL'}},
 player_handout:{kind:'player_handout',handout:{title:'Public card',body:'Clue <north>',private_notes:'PRIVATE HANDOUT',png}},
 player_map:{kind:'player_map',map:{width:2,height:1,feet:5,terrain:[0,4],tokens:[{name:'Visible',x:0,y:0,size:1,color:'ally',id:8,secret:'PRIVATE TOKEN'}],overlays:[{cell:0,obstacle:true,elevation:0,private:'PRIVATE OVERLAY'}],name:'PRIVATE MAP'}},
};
test('player packet exclusively composes exact native player projections and no private fields',()=>{
 const calls=[],before=structuredClone(collection);
 const request=cmd=>{calls.push(cmd);const base=structuredClone(responses[cmd.action]);if(cmd.action==='player_handout'&&cmd.id===6)delete base.handout.png;return base};
 const review=previewPlayerPacket(collection,selection,request),packet=review.packet;
 assert.deepEqual(calls.map(({collection, ...other})=>other),[
  {action:'player_snapshot',campaign:1,character_id:2},{action:'player_journal',campaign:1,session:3,character:2},{action:'player_handout',campaign:1,session:3,id:4,preview:false},{action:'player_handout',campaign:1,session:3,id:6,preview:false},{action:'player_map',campaign:1,map:7}
 ]);
 assert.deepEqual(packet,{format:'wayfarer-player-packet',version:1,campaign:'Campaign',brief:'Public brief',character:{name:'Twin',class:'fighter',level:2,hp:10,max_hp:20,ac:15},recap:'Public recap',handouts:[{title:'Public card',body:'Clue <north>',png},{title:'Public card',body:'Clue <north>'}],map:{width:2,height:1,feet:5,terrain:[0,4],tokens:[{name:'Visible',x:0,y:0,size:1,color:'ally'}],overlays:[{cell:0,obstacle:true,elevation:0}]}});
 assert.ok(!JSON.stringify(packet).includes('PRIVATE'));assert.deepEqual(collection,before);assert.equal(reviewedPlayerPacket(review,collection,selection),packet);
 for(const next of [{...selection,characterId:1},{...selection,sessionId:null},{...selection,mapId:null},{...selection,includeHandouts:false}])assert.equal(reviewedPlayerPacket(review,collection,next),null);
 assert.equal(reviewedPlayerPacket(review,{...collection,library:{}},selection),null);assert.equal(reviewedPlayerPacket(null,collection,selection),null);
});
test('optional session/map/handouts remain absent without fetching private records',()=>{
 const calls=[],request=cmd=>{calls.push(cmd.action);const result=structuredClone(responses[cmd.action]);if(cmd.action==='player_map')delete result.map.overlays;return result};
 const empty=previewPlayerPacket(collection,{...selection,sessionId:null,mapId:null},request).packet;
 assert.deepEqual(calls,['player_snapshot']);assert.equal(empty.recap,'');assert.deepEqual(empty.handouts,[]);assert.equal(empty.map,null);
 calls.length=0;const recap=previewPlayerPacket(collection,{...selection,includeHandouts:false},request).packet;
 assert.deepEqual(calls,['player_snapshot','player_journal','player_map']);assert.deepEqual(recap.handouts,[]);assert.deepEqual(recap.map.overlays,[]);
 const without={...collection,campaigns:{campaigns:[{...c,sessions:[{id:3}]}]}};assert.deepEqual(previewPlayerPacket(without,selection,request).packet.handouts,[]);
});
test('wrong selected identifiers and malformed or oversized native output fail closed',()=>{
 const never=()=>assert.fail('must not call request');
 for(const invalid of [{...selection,campaignId:99},{...selection,characterId:1},{...selection,characterId:99},{...selection,sessionId:9},{...selection,mapId:9}])assert.throws(()=>previewPlayerPacket(collection,invalid,never),/Choose/);
 const missing={...collection,characters:[collection.characters[0]]};assert.throws(()=>previewPlayerPacket(missing,selection,never),/Choose/);
 const noParty={...collection,campaigns:{campaigns:[{...c,party:undefined}]}};assert.throws(()=>previewPlayerPacket(noParty,selection,never),/Choose/);
 const noRecords={...collection,campaigns:{campaigns:[{...c,sessions:undefined,maps:undefined}]}};assert.throws(()=>previewPlayerPacket(noRecords,selection,never),/Choose/);
 for(const badKey of Object.keys(responses))for(const bad of [null,{kind:'wrong'},{kind:badKey}])assert.throws(()=>previewPlayerPacket(collection,selection,cmd=>cmd.action===badKey?bad:responses[cmd.action]),/unavailable/);
 for(const badPng of [12,'https://example.invalid/x','"><img src=x>'])assert.throws(()=>previewPlayerPacket(collection,selection,cmd=>cmd.action==='player_handout'?{kind:'player_handout',handout:{title:'Card',body:'',png:badPng}}:responses[cmd.action]),/Invalid player handout image/);
 assert.throws(()=>previewPlayerPacket(collection,selection,cmd=>cmd.action==='player_handout'?{kind:'player_handout',handout:{title:'Card',body:'a'.repeat(1200000)}}:responses[cmd.action]),/too large/);
});

test('projection whitelist accepts only primitive values, never injected nested private objects',()=>{
 for(const [key,mutate] of [
 ['player_snapshot',r=>{r.snapshot.character.name={private:'secret'}}],
 ['player_map',r=>{r.map.terrain[0]={private:'secret'}}],
 ['player_map',r=>{r.map.overlays[0].obstacle={private:'secret'}}]
 ]){
  assert.throws(()=>previewPlayerPacket(collection,selection,cmd=>{const r=structuredClone(responses[cmd.action]);if(cmd.action===key)mutate(r);return r}),/Malformed player projection/);
 }
});
