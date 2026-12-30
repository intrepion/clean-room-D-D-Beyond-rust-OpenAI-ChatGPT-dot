import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(resolve('web/package.json')),{chromium,expect}=require('@playwright/test');
if(process.argv.length!==5)throw Error('Usage: node scripts/check-upgrade.mjs OLD_ARTIFACT NEW_ARTIFACT NEW_VERSION');
let root=resolve(process.argv[2]);
const next=resolve(process.argv[3]),version=process.argv[4],base='/clean-room-D-D-Beyond-rust-OpenAI-ChatGPT-dot/';
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.wasm':'application/wasm','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://127.0.0.1').pathname;if(!path.startsWith(base))throw Error('outside');
 const file=resolve(root,decodeURIComponent(path.slice(base.length))||'index.html');if(!file.startsWith(root+sep))throw Error('outside');
 const bytes=await readFile(file);res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream','cache-control':'no-store'}).end(bytes);
}catch{res.writeHead(404).end('Not found')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 const context=await browser.newContext(),page=await context.newPage();
 await page.goto(origin+base);
 await expect(page.locator('.version')).toContainText('v0.10');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.getByRole('button',{name:'Create character'}).click();await page.getByRole('button',{name:'Take one damage'}).click();
 await page.getByText('Create or edit a homebrew record',{exact:true}).click();await page.locator('#homebrew-kind').selectOption('creature');await page.locator('#homebrew-name').fill('Legacy wisp');await page.locator('#homebrew-description').fill('Old private creature note');await page.locator('#homebrew-ac').fill('12');await page.locator('#homebrew-hp').fill('9');await page.locator('#homebrew-initiative').fill('1');await page.getByRole('button',{name:'Save homebrew'}).click();await page.getByRole('button',{name:'Bookmark',exact:true}).click();
 await page.locator('#campaign-name').fill('Legacy campaign');await page.getByRole('button',{name:'Create campaign'}).click();
 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('.version')).toContainText('v0.10');await context.setOffline(false);
 root=next;
 await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update()});
 await page.reload();await expect(page.locator('.version')).toContainText('v'+version);await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:30000});
 await page.locator('#reference-kind').selectOption('homebrew');await page.locator('#reference-search').fill('Legacy wisp');await page.getByRole('button',{name:'Open reference Legacy wisp',exact:true}).click();await expect(page.locator('#reference-body')).toContainText('Old private creature note');await expect(page.getByRole('button',{name:'Remove bookmark'})).toBeVisible();
 await page.getByRole('button',{name:'Edit homebrew'}).click();await page.locator('#homebrew-creature-detailed').check();await page.locator('#homebrew-creature-type').fill('Elemental');await page.getByRole('button',{name:'Update homebrew'}).click();
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));assert.equal(after.characters[0].id,before.characters[0].id);assert.equal(after.characters[0].character.hp,before.characters[0].character.hp);assert.equal(after.campaigns.campaigns[0].id,before.campaigns.campaigns[0].id);assert.equal(after.campaigns.campaigns[0].name,'Legacy campaign');assert.equal(after.library.homebrew[0].id,before.library.homebrew[0].id);assert.equal(after.library.homebrew[0].data.details.creature_type,'Elemental');
 await context.setOffline(true);await page.reload();await expect(page.locator('.version')).toContainText('v'+version);await expect(page.locator('#status')).toHaveText('Saved ledger restored');await page.locator('#reference-kind').selectOption('homebrew');await page.locator('#reference-search').fill('Legacy wisp');await page.getByRole('button',{name:'Open reference Legacy wisp',exact:true}).click();await expect(page.locator('#reference-body')).toContainText('Medium Elemental');await expect(page.getByRole('button',{name:'Remove bookmark'})).toBeVisible();
 console.log('PASS: exact v0.10 artifact online/offline → v'+version+' update, retained character HP/ID, campaign ID/name, homebrew ID/bookmark and editable structured details, new offline reload.');
}finally{await browser?.close();server.close()}
