// A snapshot is the already projected player map, never the DM canvas.
// Encoding may be asynchronous, so verify identity again before delivery.
export async function captureMapImage(snapshot,draw,encode,current){
 if(!snapshot)throw Error('No visible map to export.');
 const image=await encode(draw(snapshot));
 if(!image||image.type!=='image/png'||image.size===0)throw Error('PNG encoding failed.');
 if(current()!==snapshot)throw Error('Map changed while encoding. Review the new preview and retry.');
 return image;
}
