// Only bounded local PNG files; decode pixels in the browser, then strip
// ancillary chunks from its newly encoded canvas PNG before persistence.
export const MAX_PNG_BYTES=192*1024;
const bytesText=bytes=>String.fromCharCode(...bytes);
export function pngDimensions(bytes){
 if(bytes.length<33||bytes.length>MAX_PNG_BYTES||bytesText(bytes.subarray(0,8))!=='\x89PNG\r\n\x1a\n'||bytesText(bytes.subarray(8,16))!=='\0\0\0\rIHDR')throw Error('Choose a PNG up to 192 KiB');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),width=v.getUint32(16),height=v.getUint32(20);
 if(width<1||width>1024||height<1||height>1024)throw Error('PNG dimensions must be 1–1024 pixels');
 return {width,height};
}
export function stripCanvasMetadata(bytes){
 pngDimensions(bytes);
 const parts=[bytes.subarray(0,33)],v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let at=33,hasData=false;
 while(bytes.length-at>=12){
  const size=v.getUint32(at),end=at+size+12;
  if(end>bytes.length)throw Error('Invalid PNG chunk');
  const kind=bytesText(bytes.subarray(at+4,at+8));
  if(kind==='IDAT'){hasData||=size>0;parts.push(bytes.subarray(at,end));}
  else if(kind==='IEND'){
   if(!hasData||size!==0||end!==bytes.length)throw Error('Invalid PNG ending');
   parts.push(bytes.subarray(at,end));
   const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;
   for(const part of parts){out.set(part,offset);offset+=part.length;}
   return out;
  }
  at=end;
 }
 throw Error('Incomplete PNG');
}
