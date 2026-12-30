// Stable FNV-1a identifier for a diagnostic literal, not a security hash.
export function errorId(message){
 let id=2166136261;
 for(const byte of new TextEncoder().encode(message))id=Math.imul(id^byte,16777619)>>>0;
 return String(id);
}
// Source messages are restricted to ordinary JSON-compatible Rust string
// literals inside invalid!(...). Fail the build for unsupported syntax/collisions.
export function catalogFromSources(sources){
 const messages=Object.create(null);
 for(const source of sources){
  const all=[...source.matchAll(/\binvalid!\s*\(/g)];
  const literals=[...source.matchAll(/\binvalid!\s*\(\s*("(?:\\.|[^"\\])*")\s*,?\s*\)/g)];
  if(all.length!==literals.length)throw Error('Unsupported rules diagnostic literal');
  for(const [,literal] of literals){
   const message=JSON.parse(literal),id=errorId(message);
   if(Object.hasOwn(messages,id)&&messages[id]!==message)throw Error('Rules diagnostic identifier collision');
   messages[id]=message;
  }
 }
 if(!Object.keys(messages).length)throw Error('Missing rules diagnostics');
 return messages;
}
export function decodeResponse(result,messages){
 if(result.kind!=='error'||typeof result.error!=='string'||!result.error.startsWith('WL:'))return result;
 const id=result.error.slice(3);
 return {...result,error:Object.hasOwn(messages,id)?messages[id]:'Rules diagnostic unavailable. Reload the app.'};
}
