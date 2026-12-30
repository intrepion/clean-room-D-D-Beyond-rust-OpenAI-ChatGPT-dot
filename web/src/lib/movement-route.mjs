// A GM-authored path, not pathfinding or movement adjudication. Each leg uses
// integer grid steps and diagonal movement counts as one square, as in the
// existing distance tool. Count each visited footprint once per step.
export function movementRoute(map,id,waypoints){
 const token=map.tokens.find(t=>t.id===id);
 if(!token)throw Error('Select a token before planning a route.');
 if(waypoints.length>12)throw Error('At most 12 waypoints.');
 const fits=p=>Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.y>=0&&p.x+token.size<=map.width&&p.y+token.size<=map.height;
 if(!fits(token)||waypoints.some(p=>!fits(p)))throw Error('Route footprint must fit inside the map.');
 const cells=[{x:token.x,y:token.y}];
 for(const target of waypoints){
  let {x,y}=cells.at(-1);
  const dx=Math.abs(target.x-x),dy=-Math.abs(target.y-y),sx=x<target.x?1:-1,sy=y<target.y?1:-1;
  let error=dx+dy;
  while(x!==target.x||y!==target.y){
   const twice=2*error;
   if(twice>=dy){error+=dy;x+=sx}
   if(twice<=dx){error+=dx;y+=sy}
   cells.push({x,y});
  }
 }
 const layer=new Map((map.overlays??[]).map(o=>[o.cell,o]));
 let walls=0,difficult=0,water=0,obstacles=0,occupied=0,minElevation=null,maxElevation=null;
 for(const p of cells.slice(1)){
  const terrain=new Set();let obstacle=false;
  for(let y=p.y;y<p.y+token.size;y++)for(let x=p.x;x<p.x+token.size;x++){
   const i=y*map.width+x,o=layer.get(i),elevation=o?.elevation??0;
   terrain.add(map.terrain[i]);obstacle ||= Boolean(o?.obstacle);
   minElevation=Math.min(minElevation??elevation,elevation);maxElevation=Math.max(maxElevation??elevation,elevation);
  }
  walls+=Number(terrain.has(1));water+=Number(terrain.has(2));difficult+=Number(terrain.has(3));obstacles+=Number(obstacle);
  occupied+=Number(map.tokens.some(t=>t.id!==id&&p.x<t.x+t.size&&p.x+token.size>t.x&&p.y<t.y+t.size&&p.y+token.size>t.y));
 }
 return {cells,distance:(cells.length-1)*map.feet,walls,difficult,water,obstacles,occupied,minElevation,maxElevation};
}
