// This is an explicit center-of-square planar preview, not a rule adjudicator.
const bounded=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
const point=(p,w,h)=>p!=null&&bounded(p.x,0,w-1)&&bounded(p.y,0,h-1);
export function areaCells({width,height,feet,origin,aim,shape,length,lineWidth}){
 if(!bounded(width,4,40)||!bounded(height,4,40)||!bounded(feet,1,100)||!point(origin,width,height)||!bounded(length,1,1000))throw Error('Invalid area or map bounds');
 if(!['radius','cone','line'].includes(shape))throw Error('Invalid area shape');
 if(shape==='line'&&!bounded(lineWidth,1,1000))throw Error('Choose a line width from 1–1000 ft');
 let dx=0,dy=0,norm=0;
 if(shape!=='radius'){
  if(!point(aim,width,height))throw Error('Choose a direction on the map');
  dx=aim.x-origin.x;dy=aim.y-origin.y;norm=Math.hypot(dx,dy);
  if(norm===0)throw Error('Choose a direction away from the origin');
 }
 const cells=[];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const u=x-origin.x,v=y-origin.y;
  if(shape==='radius'){
   if((u*u+v*v)*feet*feet<=length*length)cells.push(y*width+x);
  }else{
   const dot=u*dx+v*dy,cross=Math.abs(u*dy-v*dx);
   if(dot<=0||dot*feet>length*norm)continue;
   if(shape==='cone'?2*cross<=dot:2*cross*feet<=lineWidth*norm)cells.push(y*width+x);
  }
 }
 return cells;
}
// Token positions are validated by the shared engine; still bound footprint
// loops so stale/malformed client data cannot create excessive work.
export function areaTokens(width,height,tokens,cells){
 if(!bounded(width,4,40)||!bounded(height,4,40)||tokens.length>30)throw Error('Invalid token area bounds');
 const highlighted=new Set(cells);
 return tokens.filter(token=>{
  if(!point(token,width,height)||!bounded(token.size,1,4)||token.x+token.size>width||token.y+token.size>height)throw Error('Invalid token footprint');
  for(let y=token.y;y<token.y+token.size;y++)for(let x=token.x;x<token.x+token.size;x++)if(highlighted.has(y*width+x))return true;
  return false;
 });
}
