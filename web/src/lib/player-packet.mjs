// Local private DM review, safe player projections only. No IDs, private
// campaign/session titles or raw ledger documents in the packet.
const limit=2*1024*1024;
function text(value){if(typeof value!=='string')throw Error('Malformed player projection.');return value}
function number(value){if(!Number.isInteger(value))throw Error('Malformed player projection.');return value}
function bool(value){if(typeof value!=='boolean')throw Error('Malformed player projection.');return value}

const signature=(collection,selection)=>JSON.stringify([collection,selection]);
function expectProjection(request,command,kind,key){
 const result=request(command);
 if(result?.kind!==kind||!result[key])throw Error('Player '+key+' unavailable.');
 return result[key];
}
export function previewPlayerPacket(collection,selection,request){
 const {campaignId,characterId,sessionId,mapId,includeHandouts}=selection;
 const campaign=collection.campaigns.campaigns.find(c=>c.id===campaignId);
 if(!campaign||!campaign.party?.some(m=>m.character_id===characterId)||!collection.characters.some(e=>e.id===characterId))throw Error('Choose an existing linked adventurer.');
 const session=(campaign.sessions??[]).find(s=>s.id===sessionId),map=(campaign.maps??[]).find(m=>m.id===mapId);
 if(sessionId!=null&&!session||mapId!=null&&!map)throw Error('Choose current campaign records.');
 const snapshot=expectProjection(request,{action:'player_snapshot',collection,campaign:campaignId,character_id:characterId},'player_snapshot','snapshot');
 const {name,class:klass,level,hp,max_hp,ac}=snapshot.character;
 const packet={format:'wayfarer-player-packet',version:1,campaign:text(snapshot.campaign),brief:text(snapshot.brief),character:{name:text(name),class:text(klass),level:number(level),hp:number(hp),max_hp:number(max_hp),ac:number(ac)},recap:'',handouts:[],map:null};
 if(session){
  const journal=expectProjection(request,{action:'player_journal',collection,campaign:campaignId,session:session.id,character:characterId},'player_journal','journal');
  packet.recap=text(journal.recap);
  if(includeHandouts)for(const h of session.handouts??[]){
   if(!h.shared)continue;
   const publicHandout=expectProjection(request,{action:'player_handout',collection,campaign:campaignId,session:session.id,id:h.id,preview:false},'player_handout','handout');
   const item={title:text(publicHandout.title),body:text(publicHandout.body)};
   if(publicHandout.png){
    if(typeof publicHandout.png!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(publicHandout.png))throw Error('Invalid player handout image.');
    item.png=publicHandout.png;
   }
   packet.handouts.push(item);
  }
 }
 if(map){
  const publicMap=expectProjection(request,{action:'player_map',collection,campaign:campaignId,map:map.id},'player_map','map');
  packet.map={width:number(publicMap.width),height:number(publicMap.height),feet:number(publicMap.feet),terrain:publicMap.terrain.map(number),tokens:publicMap.tokens.map(({name,x,y,size,color})=>({name:text(name),x:number(x),y:number(y),size:number(size),color:text(color)})),overlays:(publicMap.overlays??[]).map(({cell,obstacle,elevation})=>({cell:number(cell),obstacle:bool(obstacle),elevation:number(elevation)}))};
 }
 if(new TextEncoder().encode(JSON.stringify(packet)).length>limit)throw Error('Player packet too large. Omit shared handouts or the optional map.');
 return {signature:signature(collection,selection),packet};
}
export function reviewedPlayerPacket(review,collection,selection){
 return review&&review.signature===signature(collection,selection)?review.packet:null;
}
