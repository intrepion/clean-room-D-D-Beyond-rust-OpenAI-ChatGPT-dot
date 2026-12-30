// Deterministic local browser workload; uninstrumented built artifacts only.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(resolve('web/package.json')),{chromium,expect}=require('@playwright/test');
if(process.argv.length!==4)throw Error('Usage: node scripts/benchmark-group-panels.mjs BASELINE_PAGES CANDIDATE_PAGES');
const base='/clean-room-D-D-Beyond-rust-OpenAI-ChatGPT-dot/';
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.wasm':'application/wasm','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
async function measure(path){
 const root=resolve(path),server=createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://127.0.0.1').pathname;if(!url.startsWith(base))throw Error('outside');
  const file=resolve(root,decodeURIComponent(url.slice(base.length))||'index.html');if(!file.startsWith(root+sep))throw Error('outside');
  res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream','cache-control':'no-store'}).end(await readFile(file));
 }catch{res.writeHead(404).end('Not found')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port+base);await expect(page.locator('#status')).toHaveText('Ready · create your character');await page.getByRole('button',{name:'Create character'}).click();
  await page.locator('#campaign-name').fill('DOM benchmark');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
  await page.locator('#participant-name').fill('Guard');await page.locator('#participant-quantity').fill('30');await page.getByRole('button',{name:'Add participant'}).click();await page.locator('#encounter-start').click();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0].encounters[0].participants.length)).toBe(30);
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
  const result=await page.evaluate(()=>{
   const count=()=>({save:document.querySelectorAll('#group-save-targets *').length,attack:document.querySelectorAll('#group-attack-targets *').length,document:document.querySelectorAll('*').length});
   const read=()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0].encounters[0];
   const closed=count(),before=read(),button=document.getElementById('encounter-next');
   for(let i=0;i<5;i++)button.click();
   const ms=[];for(let sample=0;sample<3;sample++){const t=performance.now();for(let i=0;i<30;i++)button.click();ms.push(+(performance.now()-t).toFixed(2))}
   const after=read();return {closed,ms,turn:after.turn,round:after.round,participants:after.participants.map(p=>[p.id,p.hp,p.initiative]),beforeRound:before.round,beforeParticipants:before.participants.map(p=>[p.id,p.hp,p.initiative])};
  });
  assert.deepEqual(result.participants,result.beforeParticipants);assert.equal(result.participants.length,30);assert.equal(result.round,result.beforeRound+3);
  await page.locator('#group-save-panel summary').click();await expect(page.locator('[data-save-target]')).toHaveCount(30);await page.locator('#group-attack-panel summary').click();await expect(page.locator('[data-attack-target]')).toHaveCount(30);
  const open=await page.evaluate(()=>({save:document.querySelectorAll('#group-save-targets *').length,attack:document.querySelectorAll('#group-attack-targets *').length}));
  delete result.beforeParticipants;delete result.beforeRound;const {participants,...summary}=result;console.log(JSON.stringify({path,...summary,open}));return {participants,round:result.round,turn:result.turn,open,closed:result.closed};
 }finally{await browser?.close();server.close()}
}
const baseline=await measure(process.argv[2]),candidate=await measure(process.argv[3]);
assert.ok(baseline.closed.save>0&&baseline.closed.attack>0);assert.equal(candidate.closed.save,0);assert.equal(candidate.closed.attack,0);delete baseline.closed;delete candidate.closed;assert.deepEqual(candidate,baseline,'Same final turn, HP and hydrated controls on identical workloads');
