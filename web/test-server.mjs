import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve('dist'),base=(process.env.WAYFARER_BASE||'/').replace(/\/?$/,'/');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.wasm':'application/wasm','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
createServer(async(req,res)=>{
 try {
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(!path.startsWith(base))throw Error('outside base');
  const relative=decodeURIComponent(path.slice(base.length))||'index.html',file=resolve(root,relative);
  if(!file.startsWith(root+sep))throw Error('outside root');
  const bytes=await readFile(file);res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'}).end(bytes);
 }catch{res.writeHead(404).end('Not found');}
}).listen(4197,'127.0.0.1');
