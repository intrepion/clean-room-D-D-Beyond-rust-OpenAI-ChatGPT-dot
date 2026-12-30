import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exportReviewedPacket} from '../src/lib/player-packet-export.mjs';
const scope={private:'PRIVATE'},selection={characterId:2},base={campaign:'North & South',brief:'<b>Public</b>',character:{name:'A "B" & \'C\'',class:'fighter',level:2,hp:9,max_hp:12,ac:14},recap:'',handouts:[],map:null};
const review=packet=>({signature:JSON.stringify([scope,selection]),packet});
test('exports only current reviewed data as self-contained escaped printable HTML',()=>{
 const html=exportReviewedPacket(review(base),scope,selection);
 assert.match(html,/<!doctype html>/);assert.match(html,/default-src 'none'; img-src data:/);assert.match(html,/North &amp; South/);assert.match(html,/&lt;b&gt;Public&lt;\/b&gt;/);assert.match(html,/A &quot;B&quot; &amp; &#39;C&#39;/);assert.match(html,/No public recap/);assert.match(html,/No shared handouts/);assert.ok(!html.includes('PRIVATE'));assert.ok(!html.includes('<script'));assert.match(html,/System Reference Document 5.2.1/);assert.match(html,/Creative Commons Attribution 4.0/);
 for(const [r,s,sel] of [[null,scope,selection],[review(base),{},selection],[review(base),scope,{characterId:3}]])assert.throws(()=>exportReviewedPacket(r,s,sel),/Review/);
});
test('exports explicit handouts and visible map with escaped text and only PNG data URI',()=>{
 const packet={...base,brief:'',recap:'Public recap',handouts:[{title:'He said "<x>"',body:'<unsafe>',png:'iVBORw0KGgo='},{title:'Text only',body:'Map'}],map:{width:3,height:2,feet:5,terrain:[0,1,2,3,4,9],tokens:[{name:'Visible <name>',x:0,y:1,size:1,color:'ally'}],overlays:[{cell:0,obstacle:true,elevation:10},{cell:1,obstacle:false,elevation:0}]}};
 const html=exportReviewedPacket(review(packet),scope,selection);
 assert.match(html,/No public brief/);assert.match(html,/Public recap/);assert.match(html,/He said &quot;&lt;x&gt;&quot;/);assert.match(html,/src="data:image\/png;base64,iVBORw0KGgo="/);assert.match(html,/&lt;unsafe&gt;/);assert.match(html,/\. # ~/);assert.match(html,/\+ \? \?/);assert.match(html,/Visible &lt;name&gt; · \(1, 2\)/);assert.match(html,/Obstacle · Elevation 10 ft/);assert.match(html,/No obstacle · Elevation 0 ft/);
 const empty=exportReviewedPacket(review({...packet,map:{...packet.map,tokens:[],overlays:[]}}),scope,selection);
 assert.match(empty,/No visible tokens/);assert.match(empty,/No visible overlays/);
 assert.throws(()=>exportReviewedPacket(review({...packet,handouts:[{title:'Bad',body:'',png:'https://invalid.example/'}]}),scope,selection),/Invalid reviewed image/);
 assert.throws(()=>exportReviewedPacket(review({...base,brief:'&'.repeat(500000)}),scope,selection),/too large/);
});
