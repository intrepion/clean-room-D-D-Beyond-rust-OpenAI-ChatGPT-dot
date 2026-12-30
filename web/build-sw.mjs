import {createHash} from 'node:crypto';
import {readdir,readFile,writeFile} from 'node:fs/promises';
const base=(process.env.WAYFARER_BASE||'/').replace(/\/?$/,'/');
const paths=(await readdir('dist',{recursive:true,withFileTypes:true})).filter(x=>x.isFile()&&x.name!=='sw.js').map(x=>x.parentPath.slice(4).replace(/^\//,'')+(x.parentPath==='dist'?'':'/')+x.name).sort();
const hash=createHash('sha256');
for(const p of paths)hash.update(p).update(await readFile('dist/'+p));
const version='wayfarer-'+hash.digest('hex').slice(0,20);
const appVersion=JSON.parse(await readFile('package.json','utf8')).version;
await writeFile('dist/sw.js',`const CACHE=${JSON.stringify(version)},BASE=${JSON.stringify(base)},ASSETS=${JSON.stringify(paths.map(p=>base+p))},APP_VERSION=${JSON.stringify(appVersion)};
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([BASE,...ASSETS])).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('wayfarer-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
async function actualCache(){const cache=await caches.open(CACHE);const entries=await Promise.all([BASE,...ASSETS].map(path=>cache.match(path)));return entries.every(response=>response?.ok===true);}
self.addEventListener('message',event=>{
 const query=event.data==='wayfarer-version',repair=event.data?.action==='wayfarer-repair'&&event.data.version===APP_VERSION,port=event.ports[0];
 if(!port||(!query&&!repair))return;
 event.waitUntil((async()=>{
  let complete=false;
  try{
   complete=await actualCache();
   if(repair&&!complete){const cache=await caches.open(CACHE);await cache.addAll([BASE,...ASSETS].map(path=>new Request(new URL(path,self.location.origin),{cache:'reload'})));complete=await actualCache();}
  }catch{complete=false;}
  port.postMessage({cache:CACHE,version:APP_VERSION,assets:ASSETS,complete});
 })());
});
self.addEventListener('fetch',event=>{const u=new URL(event.request.url);if(event.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(BASE))return; if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.open(CACHE).then(c=>c.match(BASE))));return;}if(ASSETS.includes(u.pathname))event.respondWith(caches.open(CACHE).then(c=>c.match(event.request)).then(r=>r||fetch(event.request)));});`);
