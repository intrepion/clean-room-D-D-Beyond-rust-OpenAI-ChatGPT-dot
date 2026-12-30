import {reviewedPlayerPacket} from './player-packet.mjs';
const limit=2*1024*1024;
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const paragraph=value=>'<p>'+esc(value)+'</p>';
const terrain=['.','#','~','+','?'];
export function exportReviewedPacket(review,collection,selection){
 const p=reviewedPlayerPacket(review,collection,selection);
 if(!p)throw Error('Review the current player packet again before exporting.');
 const c=p.character;
 let html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><title>'+esc(p.campaign)+' · Player packet</title><style>body{font:1rem/1.55 system-ui,sans-serif;max-width:48rem;margin:2rem auto;padding:1rem}p{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{overflow:auto}article{break-inside:avoid}h2{margin-top:1.5rem}@media print{body{max-width:none;margin:0}}</style></head><body><main><h1>'+esc(p.campaign)+'</h1><h2>Adventurer</h2>'+paragraph(c.name+' · '+c.class+' · Level '+c.level+' · HP '+c.hp+'/'+c.max_hp+' · AC '+c.ac)+'<h2>Public brief</h2>'+paragraph(p.brief||'No public brief.')+'<h2>Public recap</h2>'+paragraph(p.recap||'No public recap.')+'<h2>Shared handouts</h2>';
 if(!p.handouts.length)html+=paragraph('No shared handouts.');
 for(const h of p.handouts){
  html+='<article><h3>'+esc(h.title)+'</h3>'+paragraph(h.body);
  if(h.png){
   if(!/^[A-Za-z0-9+/]+={0,2}$/.test(h.png))throw Error('Invalid reviewed image.');
   html+='<img alt="'+esc(h.title)+'" src="data:image/png;base64,'+h.png+'">';
  }
  html+='</article>';
 }
 if(p.map){
  const m=p.map;
  html+='<h2>Visible map</h2>'+paragraph(m.width+' × '+m.height+' · '+m.feet+' ft per square')+'<pre aria-label="Visible terrain">';
  for(let y=0;y<m.height;y++)html+=esc(m.terrain.slice(y*m.width,(y+1)*m.width).map(v=>terrain[v]??'?').join(' '))+'\n';
  html+='</pre>'+paragraph('. floor · # wall · ~ water · + difficult · ? concealed')+'<h3>Visible tokens</h3>';
  if(!m.tokens.length)html+=paragraph('No visible tokens.');
  for(const t of m.tokens)html+=paragraph(t.name+' · ('+(t.x+1)+', '+(t.y+1)+') · '+t.size+' × '+t.size+' · '+t.color);
  html+='<h3>Visible overlays</h3>';
  if(!m.overlays.length)html+=paragraph('No visible overlays.');
  for(const o of m.overlays)html+=paragraph('('+(o.cell%m.width+1)+', '+(Math.floor(o.cell/m.width)+1)+') · '+(o.obstacle?'Obstacle':'No obstacle')+' · Elevation '+o.elevation+' ft');
 }
 html+='<footer><p>Rules material adapted from the System Reference Document 5.2.1 (SRD 5.2.1) by Wizards of the Coast LLC, https://www.dndbeyond.com/srd, licensed under Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/legalcode. Wayfarer Ledger is independently authored.</p></footer></main></body></html>';
 if(new TextEncoder().encode(html).length>limit)throw Error('Export is too large. Review with fewer optional records.');
 return html;
}
