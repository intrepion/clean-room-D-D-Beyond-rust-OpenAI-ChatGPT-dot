import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchCampaigns} from '../src/lib/campaign-search.mjs';

const base={
 id:1,name:'Reedwater',npcs:[{id:11,profile:{name:'Béra',role:'Keeper',location:'Hill',attitude:'friendly',notes:'A hidden lantern'}}],
 quests:[{id:12,profile:{name:'Gate',notes:'Secret bridge',reward:'Gold',status:'open'},objectives:[{title:'Read the marker'}]}],
 sessions:[{id:13,date:'2027-01-01',title:'First night',notes:'Rescue the keeper',events:[{profile:{title:'Bell rings',notes:'Tide falling'}}]}],
 encounters:[{id:14,name:'Gate',participants:[{name:'Wolf'}],history:[{text:'A loud howl'}],completion:{notes:'Resolved peacefully'}}],
 world:[{id:15,profile:{name:'Bell house',kind:'location',notes:'An old tower',relationship:'Hidden road'}}]
};
const other={id:2,name:'Old road',archived:true,npcs:[{id:21,profile:{name:'Béra',role:'Guide',location:'Trail',attitude:'neutral',notes:'Quiet'}}],encounters:[]};
const find=(q,cs=[base,other])=>searchCampaigns(cs,q).results;
test('search normalizes composed Unicode and case, and keeps campaign and record identities',()=>{
 const hits=find('  BE\u0301RA  ');
 assert.deepEqual(hits.map(r=>[r.campaign,r.id,r.kind,r.title,r.archived]),[[1,11,'npc','Béra',false],[2,21,'npc','Béra',true]]);
 assert.equal(find('Béra',[base]).length,1);
 assert.deepEqual(find('Gate').map(r=>[r.kind,r.id]),[['quest',12],['encounter',14]]);
 assert.equal(hits[0].campaignName,'Reedwater');assert.equal(hits[1].campaignName,'Old road');
});
test('finds all record categories and nested notes without returning private text',()=>{
 for(const [q,kind,id] of [['HIDDEN LANTERN','npc',11],['read the marker','quest',12],['tide falling','session',13],['loud howl','encounter',14],['peacefully','encounter',14],['old tower','world',15],['gold','quest',12],['2027-01-01','session',13],['wolf','encounter',14]]){
  const hits=find(q);assert.equal(hits.length,1,q);assert.equal(hits[0].kind,kind);assert.equal(hits[0].id,id);
  assert.deepEqual(Object.keys(hits[0]).sort(),['archived','campaign','campaignName','id','kind','title']);
 }
 assert.deepEqual(find('no match'),[]);assert.deepEqual(searchCampaigns([base],'  '),{total:0,results:[]});
});
test('bounds result list but reports exact matches, supports sparse old documents and leaves source unchanged',()=>{
 const c={id:3,name:'Sparse',encounters:[{id:4,name:'Gate',participants:[]}]};
 assert.equal(find('gate',[c]).length,1);
 const s={id:4,name:'Old',encounters:[{id:10,name:'x',participants:[],history:[]}],sessions:[{id:11,date:'2027-01-01',title:'x',notes:'x'}],quests:[{id:12,profile:{name:'x',notes:'',reward:'',status:'open'},objectives:[]}]};
 assert.equal(find('x',[s]).length,3);
 const many={...base,npcs:Array.from({length:50},(_,i)=>({id:100+i,profile:{name:'Common',role:'Common',location:'',notes:'',attitude:'neutral'}}))};
 const saved=JSON.stringify(many),r=searchCampaigns([many,{...many,id:5}],'common');
 assert.equal(r.total,100);assert.equal(r.results.length,50);assert.equal(r.results[49].id,149);assert.equal(r.results.every(h=>h.campaign===1),true);assert.equal(JSON.stringify(many),saved);
 assert.deepEqual(searchCampaigns([], 'gate'),{total:0,results:[]});
});

test('resolves linked locations, factions, quests and encounters without changing links',()=>{
 const c=structuredClone(base);
 c.world.push({id:16,profile:{name:'Elder Council',kind:'faction',notes:'',relationship:'',related:15}});
 c.npcs[0].profile.location_id=15;c.npcs[0].profile.faction_id=16;
 c.sessions[0].events[0].profile.quest=12;c.sessions[0].events[0].profile.encounter=14;
 c.sessions[0].events[0].profile.world_time='Dusk';
 c.quests[0].profile.name='Signal flare';c.encounters[0].name='Night guard';
 assert.deepEqual(find('elder council',[c]).map(r=>[r.kind,r.id]),[['npc',11],['world',16]]);
 assert.deepEqual(find('bell house',[c]).map(r=>[r.kind,r.id]),[['npc',11],['world',15],['world',16]]);
 assert.deepEqual(find('signal flare',[c]).map(r=>[r.kind,r.id]),[['quest',12],['session',13]]);
 assert.deepEqual(find('night guard',[c]).map(r=>[r.kind,r.id]),[['session',13],['encounter',14]]);
 assert.equal(find('DUSK',[c])[0].id,13);
});

test('finds a planned scene by saved notes and encounter link in its session',()=>{
 const c=structuredClone(base);c.sessions[0].scenes=[{id:32,profile:{title:'Harbor parley',minutes:20,notes:'Ask about the old ferry',encounter:14}}];
 assert.deepEqual(find('harbor parley',[c]).map(r=>r.id),[13]);assert.equal(find('old ferry',[c])[0].kind,'session');
 assert.equal(find('gate',[c]).some(r=>r.kind==='session'),true);
});
