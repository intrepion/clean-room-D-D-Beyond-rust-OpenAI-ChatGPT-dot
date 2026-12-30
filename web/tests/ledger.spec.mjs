import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const milestone=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version.replace(/\.0$/,'');
async function create(page){
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');await page.getByRole('button',{name:'Create character'}).click();await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn');await expect(page.locator('#hp')).toHaveText('11 / 11');await expect(page.locator('#status')).toHaveText('Saved on this device');
}
test('create, calculated class and ability stats, equipment and skill',async({page})=>{
 await create(page);await expect(page.locator('.version')).toContainText('v'+milestone);await expect(page.locator('#mod-0')).toHaveText('+2');await expect(page.locator('#save-0')).toHaveText('+4');
 await page.locator('#armor').selectOption('chain_mail');await page.locator('#shield').check();await expect(page.locator('#ac')).toHaveText('18');
 await page.locator('.skill[data-index="11"]').check();await expect(page.locator('#passive')).toHaveText('12');
 await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Update character'}).click();await expect(page.locator('#hp')).toHaveText('7 / 7');await expect(page.locator('#save-3')).toHaveText('+3');
});
test('health inventory and reload',async({page})=>{
 await create(page);await page.getByRole('button',{name:'Take one damage'}).click();await expect(page.locator('#hp')).toHaveText('10 / 11');await page.locator('#item').fill('Rope');await page.locator('#quantity').fill('3');await page.getByRole('button',{name:'Add',exact:true}).click();await expect(page.locator('#inventory')).toContainText('Rope × 3');
 await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#hp')).toHaveText('10 / 11');await expect(page.locator('#inventory')).toContainText('Rope × 3');await page.getByRole('button',{name:'Remove Rope'}).click();await expect(page.locator('#inventory')).toBeEmpty();await page.getByRole('button',{name:'Rest',exact:true}).click();await expect(page.locator('#hp')).toHaveText('11 / 11');
});
test('dice uses valid result, mode validation',async({page})=>{
 await create(page);await page.locator('#mode').selectOption('advantage');await page.locator('#bonus').fill('3');await page.getByRole('button',{name:'Roll dice'}).click();
 const message=await page.locator('#roll').textContent();const match=message.match(/^(\d+), (\d+) \+ 3 = (\d+)$/);expect(match).not.toBeNull();expect(Number(match[3])).toBe(Math.max(Number(match[1]),Number(match[2]))+3);
 await page.locator('#sides').selectOption('6');await page.getByRole('button',{name:'Roll dice'}).click();await expect(page.locator('#roll')).toContainText('requires one d20');
});
test('JSON backup import is atomic and text safe',async({page})=>{
 await create(page);const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export character'}).click();const download=await downloadPromise;
 const stream=await download.createReadStream();const parts=[];for await(const part of stream)parts.push(part);const doc=JSON.parse(Buffer.concat(parts));expect(doc.name).toBe('Mira Thorn');doc.name='<b>New</b>';
 await page.locator('#import').setInputFiles({name:'character.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await expect(page.locator('#sheet-name')).toHaveText('<b>New</b>');await expect(page.locator('#sheet-name b')).toHaveCount(0);
 doc.hp=999;await page.locator('#import').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('HP outside');await expect(page.locator('#sheet-name')).toHaveText('<b>New</b>');
});
test('offline reload preserves character',async({page,context})=>{
 await create(page);await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await page.getByRole('button',{name:'Take one damage'}).click();await expect(page.locator('#hp')).toHaveText('10 / 11');}finally{await context.setOffline(false)}
});
test('mobile layout no horizontal overflow and keyboard form',async({page})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.locator('#name').fill('New Wanderer');await page.locator('#name').press('Enter');await expect(page.locator('#sheet-name')).toHaveText('New Wanderer');
});
test('character collection switches independently, duplicates and deletes',async({page})=>{
 await create(page);await page.getByRole('button',{name:'Take one damage'}).click();
 await page.locator('#name').fill('Second');await page.getByRole('button',{name:'Save as new'}).click();await expect(page.locator('#sheet-name')).toHaveText('Second');await expect(page.locator('#hp')).toHaveText('11 / 11');
 await page.locator('#roster').selectOption('1');await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn');await expect(page.locator('#hp')).toHaveText('10 / 11');
 await page.getByRole('button',{name:'Duplicate character'}).click();await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn (copy)');await expect(page.locator('#roster option')).toHaveCount(3);await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn (copy)');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete character'}).click();await expect(page.locator('#roster option')).toHaveCount(2);await expect(page.locator('#sheet-name')).toHaveText('Second');await page.locator('#roster').selectOption('1');await expect(page.locator('#hp')).toHaveText('10 / 11');
});
test('legacy single-character migration, empty collection does not resurrect',async({page})=>{
 const old={version:1,name:'Old adventurer',class:'rogue',ancestry:'Human',background:'Wanderer',scores:[15,14,13,12,10,8],proficient:Array(18).fill(false),armor:'leather',shield:false,hp:3,inventory:[{name:'Rope',quantity:2}]};
 await page.addInitScript(doc=>{if(localStorage.getItem('wayfarer:character:v1')===null)localStorage.setItem('wayfarer:character:v1',JSON.stringify(doc))},old);
 await page.goto('./');await expect(page.locator('#sheet-name')).toHaveText('Old adventurer');await expect(page.locator('#hp')).toHaveText('3 / 9');await expect(page.locator('#inventory')).toContainText('Rope × 2');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete character'}).click();await expect(page.locator('#sheet-name')).toHaveText('Your adventurer');await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Your adventurer');await expect(page.locator('#roster')).toBeDisabled();expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters)).toEqual([]);
});
test('collection backup restore and invalid backup is atomic',async({page})=>{
 await create(page);await page.getByRole('button',{name:'Duplicate character'}).click();await expect(page.locator('#roster option')).toHaveCount(2);
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export collection'}).click();const download=await pending;const stream=await download.createReadStream();const parts=[];for await(const part of stream)parts.push(part);const backup=JSON.parse(Buffer.concat(parts));expect(backup.characters.length).toBe(2);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete character'}).click();await expect(page.locator('#roster option')).toHaveCount(1);
 page.once('dialog',d=>d.accept());await page.locator('#import-collection').setInputFiles({name:'collection.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});await expect(page.locator('#roster option')).toHaveCount(2);await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn (copy)');
 backup.characters[1].id=backup.characters[0].id;
 await page.locator('#import-collection').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});await expect(page.locator('#status')).toContainText('duplicate');await expect(page.locator('#roster option')).toHaveCount(2);
});
test('all twelve classes, level and XP progression, max HP rest and reload',async({page})=>{
 await create(page);await expect(page.locator('#class option')).toHaveCount(12);await page.locator('#class').selectOption('barbarian');await page.getByRole('button',{name:'Update character'}).click();
 await page.locator('#level').fill('20');await page.locator('#xp').fill('355000');await page.getByRole('button',{name:'Update advancement'}).click();
 await expect(page.locator('#proficiency')).toHaveText('+6');await expect(page.locator('#save-0')).toHaveText('+8');await expect(page.locator('#xp-next')).toHaveText('Maximum level reached');
 await page.getByRole('button',{name:'Rest',exact:true}).click();await expect(page.locator('#hp')).toHaveText('165 / 165');
 await page.reload();await expect(page.locator('#sheet-subtitle')).toContainText('Level 20');await expect(page.locator('#hp')).toHaveText('165 / 165');await expect(page.locator('#xp')).toHaveValue('355000');
 await page.locator('#level').fill('1');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.locator('#hp')).toHaveText('13 / 13');
});
test('generation mode validates standard array and point buy before saving',async({page})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.getByRole('button',{name:'Fill standard array'}).click();await expect(page.locator('#ability-budget')).toHaveText('Valid standard array');
 await page.locator('.ability').nth(0).fill('16');await expect(page.locator('#ability-budget')).toContainText('exactly once');await page.getByRole('button',{name:'Create character'}).click();await expect(page.locator('#sheet-name')).toHaveText('Your adventurer');
 await page.getByRole('button',{name:'Start point buy'}).click();await expect(page.locator('#ability-budget')).toHaveText('27 points remaining (of 27)');
 for(let i=0;i<3;i++)await page.locator('.ability').nth(i).fill('15');await expect(page.locator('#ability-budget')).toHaveText('0 points remaining (of 27)');await page.locator('.ability').nth(3).fill('15');await expect(page.locator('#ability-budget')).toContainText('exceeds 27 points');
 await page.locator('.ability').nth(3).fill('8');await page.getByRole('button',{name:'Create character'}).click();await expect(page.locator('#hp')).toHaveText('12 / 12');
});
test('v0.2 collection migrates optional level without altering IDs or HP',async({page})=>{
 const old={version:1,name:'V2 hero',class:'fighter',ancestry:'Human',background:'Wanderer',scores:[15,14,13,12,10,8],proficient:Array(18).fill(false),armor:'none',shield:false,hp:4,inventory:[]};
 const collection={version:1,next_id:9,active:8,characters:[{id:8,character:old}]};
 await page.addInitScript(doc=>{if(!localStorage.getItem('wayfarer:collection:v1'))localStorage.setItem('wayfarer:collection:v1',JSON.stringify(doc))},collection);
 await page.goto('./');await expect(page.locator('#sheet-name')).toHaveText('V2 hero');await expect(page.locator('#hp')).toHaveText('4 / 11');await expect(page.locator('#level')).toHaveValue('1');await expect(page.locator('#roster')).toHaveValue('8');
});
test('guided origin validates and derives species and background effects',async({page})=>{
 await create(page);await page.locator('#species').selectOption('elf');await page.locator('#lineage').selectOption('wood');await page.locator('#origin-background').selectOption('sage');
 await page.locator('.origin-bonus').nth(2).selectOption('1');await page.locator('.origin-bonus').nth(3).selectOption('2');await page.locator('#feature-notes').fill('My extra feat');
 await page.getByRole('button',{name:'Apply guided origin'}).click();await expect(page.locator('#origin-movement')).toContainText('35 ft');await expect(page.locator('#origin-feat')).toContainText('Magic Initiate (Wizard)');await expect(page.locator('#origin-languages')).toContainText('Common, Dwarvish, Elvish');await expect(page.locator('#origin-notes')).toContainText('My extra feat');
 await expect(page.locator('.ability').nth(2)).toHaveValue('14');await expect(page.locator('.ability').nth(3)).toHaveValue('14');await expect(page.locator('.skill').nth(2)).toBeChecked();await expect(page.locator('.skill').nth(2)).toBeDisabled();await expect(page.locator('#skill-2')).toHaveText('+4');
 await page.getByRole('button',{name:'Apply guided origin'}).click();await expect(page.locator('.ability').nth(3)).toHaveValue('14');await page.reload();await expect(page.locator('#origin-movement')).toContainText('35 ft');
 await page.locator('#language2').selectOption('dwarvish');await page.getByRole('button',{name:'Apply guided origin'}).click();await expect(page.locator('#status')).toContainText('different additional languages');await expect(page.locator('#origin-languages')).toContainText('Elvish');
 await page.getByRole('button',{name:'Clear guided origin'}).click();await expect(page.locator('#origin-summary')).toBeHidden();await expect(page.locator('.skill').nth(2)).not.toBeChecked();await expect(page.locator('.ability').nth(3)).toHaveValue('14');
});
test('class skill options and union with background skills remain accurate',async({page})=>{
 await create(page);await expect(page.locator('#training-hint')).toContainText('Choose 2');
 await page.locator('#class-training input[value="0"]').check();await page.getByRole('button',{name:'Apply class skills'}).click();await expect(page.locator('#status')).toContainText('required number');
 await page.locator('#class-training input[value="3"]').check();await page.getByRole('button',{name:'Apply class skills'}).click();await expect(page.locator('.skill').nth(0)).toBeChecked();await expect(page.locator('.skill').nth(3)).toBeDisabled();
 await page.reload();await expect(page.locator('.skill').nth(0)).toBeChecked();await page.getByRole('button',{name:'Clear class skills'}).click();await expect(page.locator('.skill').nth(0)).not.toBeChecked();
});
test('combat temp HP, manual death stabilization, recovery, conditions and coin purse',async({page})=>{
 await create(page);await page.locator('#temp-hp').fill('3');await page.getByRole('button',{name:'Replace',exact:true}).click();await expect(page.locator('#combat-life')).toContainText('3 temporary HP');
 await page.locator('#damage-amount').fill('5');await page.locator('#apply-damage').click();await expect(page.locator('#hp')).toHaveText('9 / 11');await expect(page.locator('#combat-life')).toContainText('0 temporary HP');
 await page.locator('#damage-amount').fill('9');await page.locator('#apply-damage').click();await expect(page.locator('#combat-life')).toContainText('Unstable');await page.getByRole('button',{name:'Stabilize (GM)'}).click();await expect(page.locator('#combat-life')).toContainText('Stable');
 await page.locator('#heal-amount').fill('2');await page.locator('#apply-heal').click();await expect(page.locator('#hp')).toHaveText('2 / 11');await page.locator('#hit-die-value').fill('4');await page.getByRole('button',{name:'Spend a Hit Die'}).click();await expect(page.locator('#hp')).toHaveText('7 / 11');await expect(page.locator('#hit-dice')).toContainText('0 / 1');
 await page.locator('#exhaustion').selectOption('2');await page.getByText('Conditions (reference tracking)').click();await page.locator('.condition[value="poisoned"]').check();await page.locator('.coin').nth(3).fill('25');await page.getByRole('button',{name:'Update coins'}).click();
 await page.reload();await expect(page.locator('#hp')).toHaveText('7 / 11');await expect(page.locator('.coin').nth(3)).toHaveValue('25');await expect(page.locator('.condition[value="poisoned"]')).toBeChecked();await page.getByRole('button',{name:'Long rest',exact:true}).click();await expect(page.locator('#hp')).toHaveText('11 / 11');await expect(page.locator('#exhaustion')).toHaveValue('1');await expect(page.locator('#hit-dice')).toContainText('1 / 1');
});
test('weapon catalog, typed attacks and real dice damage',async({page})=>{
 await create(page);await expect(page.locator('#weapon option')).toHaveCount(38);await page.locator('#weapon').selectOption({label:'Longsword'});await page.locator('#weapon-versatile').check();await page.getByRole('button',{name:'Add attack'}).click();await expect(page.locator('#attack-list')).toContainText('Longsword · +4 to hit · 1d10+2 Slashing');
 await page.getByRole('button',{name:'Roll damage Longsword'}).click();let text=await page.locator('#roll').textContent();expect(text).toMatch(/Longsword damage: \d+ → \d+/);
 await page.getByRole('button',{name:'Critical damage Longsword'}).click();text=await page.locator('#roll').textContent();expect(text).toMatch(/Longsword critical: \d+, \d+ → \d+/);
 await page.reload();await expect(page.locator('#attack-list')).toContainText('Longsword');await page.getByRole('button',{name:'Remove attack Longsword'}).click();await expect(page.locator('#attack-list')).toBeEmpty();
});
async function addSpell(page,name,prepare=true){
 await page.locator('#spell-search').fill(name);await page.locator('#spell-select').selectOption(name);await page.getByRole('button',{name:'Add to spellbook'}).click();
 if(prepare)await page.getByRole('button',{name:'Prepare '+name,exact:true}).click();
}
test('wizard spellbook, slot use, ritual and concentration restore',async({page})=>{
 await create(page);await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Update character'}).click();
 await expect(page.locator('#casting-summary')).toContainText('INT · Spell attack +3 · DC 11');await expect(page.locator('#slot-1')).toHaveText('2 / 2');
 await addSpell(page,'Magic Missile');await page.getByRole('button',{name:'Cast Magic Missile',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('1 / 2');
 await addSpell(page,'Detect Magic',false);await page.getByRole('button',{name:'Cast ritual Detect Magic'}).click();await expect(page.locator('#concentration')).toHaveText('Concentration: Detect Magic');await expect(page.locator('#slot-1')).toHaveText('1 / 2');
 await addSpell(page,'Fog Cloud');page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Cast Fog Cloud',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('1 / 2');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Cast Fog Cloud',exact:true}).click();await expect(page.locator('#concentration')).toHaveText('Concentration: Fog Cloud');await expect(page.locator('#slot-1')).toHaveText('0 / 2');
 await page.reload();await expect(page.locator('#slot-1')).toHaveText('0 / 2');await expect(page.locator('#concentration')).toHaveText('Concentration: Fog Cloud');await page.getByRole('button',{name:'End concentration'}).click();await expect(page.locator('#concentration')).toHaveText('Concentration: none');await page.getByRole('button',{name:'Long rest',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('2 / 2');
});
test('warlock pact slots and cantrip use survive class level changes',async({page})=>{
 await create(page);await page.locator('#class').selectOption('warlock');await page.getByRole('button',{name:'Update character'}).click();await addSpell(page,'Hex');await addSpell(page,'Eldritch Blast');
 await page.getByRole('button',{name:'Cast Eldritch Blast',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('1 / 1');await page.getByRole('button',{name:'Cast Hex',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('0 / 1');
 await page.locator('#level').fill('3');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.locator('#slot-2')).toHaveText('1 / 2');await page.getByRole('button',{name:'Finish short rest'}).click();await expect(page.locator('#slot-2')).toHaveText('2 / 2');
 await page.locator('#class').selectOption('fighter');await page.getByRole('button',{name:'Update character'}).click();await expect(page.locator('#casting-summary')).toContainText('no base spellcasting');await expect(page.locator('#spell-entries')).toContainText('Hex');await expect(page.getByRole('button',{name:'Cast Hex',exact:true})).toBeDisabled();
});
test('searchable licensed compendium, bookmarks, and offline spell description',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#reference-kind').selectOption('spell');await page.locator('#reference-search').fill('Fireball');await page.getByRole('button',{name:'Open reference Fireball',exact:true}).click();
 await expect(page.locator('#reference-title')).toHaveText('Fireball');await expect(page.locator('#reference-body')).toContainText('Casting Time: Action');await expect(page.locator('#reference-body')).toContainText('8d6 Fire damage');
 await page.getByRole('button',{name:'Bookmark',exact:true}).click();await page.locator('#reference-bookmarked').check();await expect(page.locator('#reference-count')).toContainText('1 results');
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await expect(page.locator('#offline-status')).toContainText('offline ready');
 await context.setOffline(true);try{await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await page.locator('#reference-bookmarked').check();await page.getByRole('button',{name:'Open reference Fireball',exact:true}).click();await expect(page.locator('#reference-body')).toContainText('8d6 Fire damage');await page.getByRole('button',{name:'Remove bookmark'}).click();await expect(page.locator('#reference-count')).toContainText('0 results');}finally{await context.setOffline(false)}
});
test('structured homebrew create edit bookmark and deletion without a character',async({page})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');await page.getByText('Create or edit a homebrew record').click();
 await page.locator('#homebrew-name').fill('Clockwork guide');await page.locator('#homebrew-kind').selectOption('creature');await page.locator('#homebrew-ac').fill('14');await page.locator('#homebrew-hp').fill('21');await page.locator('#homebrew-description').fill('A helpful <b>guide</b>.');await page.getByRole('button',{name:'Save homebrew'}).click();
 await expect(page.locator('#reference-title')).toHaveText('Clockwork guide');await expect(page.locator('#reference-meta')).toContainText('AC 14 · HP 21');await expect(page.locator('#reference-body')).toHaveText('A helpful <b>guide</b>.');await expect(page.locator('#reference-body b')).toHaveCount(0);
 await page.getByRole('button',{name:'Bookmark',exact:true}).click();await page.reload();await page.locator('#reference-kind').selectOption('homebrew');await page.locator('#reference-bookmarked').check();await page.getByRole('button',{name:'Open reference Clockwork guide'}).click();
 await page.getByRole('button',{name:'Edit homebrew'}).click();await page.locator('#homebrew-hp').fill('30');await page.getByRole('button',{name:'Update homebrew'}).click();await expect(page.locator('#reference-meta')).toContainText('HP 30');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete homebrew'}).click();await expect(page.locator('#reference-count')).toContainText('0 results');
});
test('campaign notes, SRD creature snapshots, deterministic turns and offline restoration',async({page,context})=>{
 await create(page);
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#campaign-notes').fill('Cross the stone bridge.');await page.getByRole('button',{name:'Save campaign notes'}).click();
 await page.locator('#encounter-name').fill('Bridge watch');await page.getByRole('button',{name:'Create encounter'}).click();
 await expect(page.locator('#creature-select option')).toHaveCount(330);
 await page.locator('#creature-search').fill('Zombie');await page.locator('#creature-select').selectOption('Zombie');await expect(page.locator('#creature-meta')).toContainText('CR 1/4 · 50 XP · AC 8 · HP 15');
 await page.getByRole('button',{name:'Use creature stats'}).click();await page.locator('#participant-initiative').fill('9');await page.getByRole('button',{name:'Add participant'}).click();
 await page.getByRole('button',{name:'Use character snapshot'}).click();await page.locator('#participant-initiative').fill('15');await page.getByRole('button',{name:'Add participant'}).click();
 await expect(page.locator('#encounter-roster .encounter-row').first()).toContainText('Mira Thorn');
 await page.getByRole('button',{name:'Start / reset initiative'}).click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Mira Thorn');
 await page.getByRole('spinbutton',{name:'HP adjustment for Mira Thorn'}).fill('3');await page.getByRole('button',{name:'Damage Mira Thorn'}).click();await expect(page.locator('#encounter-roster .encounter-row').first()).toContainText('8 / 11 HP');await expect(page.locator('#hp')).toHaveText('11 / 11');
 await page.getByRole('button',{name:'Next turn'}).click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Zombie');await page.getByRole('button',{name:'Next turn'}).click();await expect(page.locator('#encounter-round')).toHaveText('Round 2 · Turn: Mira Thorn');
 await expect(page.locator('#offline-status')).toContainText('offline ready');await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#campaign-notes')).toHaveValue('Cross the stone bridge.');await expect(page.locator('#encounter-round')).toHaveText('Round 2 · Turn: Mira Thorn');await expect(page.locator('#creature-select option')).toHaveCount(330);await page.getByRole('button',{name:'Remove Mira Thorn'}).click();await expect(page.locator('#encounter-round')).toHaveText('Round 2 · Turn: Zombie');await expect(page.locator('#hp')).toHaveText('11 / 11')}finally{await context.setOffline(false)}
});
test('independent encounters and campaigns work without a character',async({page})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');await page.locator('#campaign-name').fill('First');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('One');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#participant-name').fill('Guard');await page.getByRole('button',{name:'Roll initiative',exact:true}).click();expect(Number(await page.locator('#participant-initiative').inputValue())).toBeGreaterThanOrEqual(1);await page.getByRole('button',{name:'Add participant'}).click();
 await page.locator('#encounter-name').fill('Two');await page.getByRole('button',{name:'Create encounter'}).click();await expect(page.locator('#encounter-roster')).toBeEmpty();await page.locator('#encounter-select').selectOption({label:'One'});await expect(page.locator('#encounter-roster')).toContainText('Guard');
 await page.locator('#campaign-name').fill('Second');await page.getByRole('button',{name:'Create campaign'}).click();await expect(page.locator('#encounter-body')).toBeHidden();
 await page.locator('#campaign-select').selectOption({label:'First'});await expect(page.locator('#encounter-roster')).toContainText('Guard');await page.locator('#encounter-select').selectOption({label:'Two'});await expect(page.locator('#encounter-roster')).toBeEmpty();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete encounter'}).click();await expect(page.locator('#encounter-select option')).toHaveCount(1);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete campaign'}).click();await expect(page.locator('#campaign-select option')).toHaveCount(1);await expect(page.locator('#campaign-select option')).toHaveText('Second');
});
test('quick checks derive the actual modifier and printable summary safely',async({page})=>{
 await create(page);
 await page.locator('#quick-roll').selectOption('save:0');await page.locator('#quick-mode').selectOption('advantage');await page.getByRole('button',{name:'Roll selected check'}).click();
 let text=await page.locator('#quick-result').textContent();let match=text.match(/^Strength save \(\+4\): (\d+), (\d+) → (\d+)$/);expect(match).not.toBeNull();expect(Number(match[3])).toBe(Math.max(Number(match[1]),Number(match[2]))+4);
 await page.locator('#quick-roll').selectOption('skill:0');await page.locator('#quick-mode').selectOption('normal');await page.getByRole('button',{name:'Roll selected check'}).click();await expect(page.locator('#quick-result')).toContainText('Acrobatics (+2)');
 await page.evaluate(()=>window.print=()=>{window.printCalled=true});await page.getByRole('button',{name:'Print character summary'}).click();expect(await page.evaluate(()=>window.printCalled)).toBeTruthy();
 await page.emulateMedia({media:'print'});await expect(page.locator('#print-name')).toHaveText('Mira Thorn');await expect(page.locator('#print-health')).toContainText('HP 11 / 11');await expect(page.locator('#print-stats')).toContainText('Strength 15 (+2) · Save +4');await expect(page.locator('main')).toBeHidden();
});
test('creatures are searchable and bookmarkable in compendium offline',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#reference-kind').selectOption('creature');await page.locator('#reference-search').fill('Aboleth');await page.getByRole('button',{name:'Open reference Aboleth',exact:true}).click();await expect(page.locator('#reference-meta')).toContainText('CR 10');await expect(page.locator('#reference-body')).toContainText('AC 17');await page.getByRole('button',{name:'Bookmark',exact:true}).click();
 await expect(page.locator('#offline-status')).toContainText('offline ready');await context.setOffline(true);try{await page.reload();await page.locator('#reference-kind').selectOption('creature');await page.locator('#reference-bookmarked').check();await page.getByRole('button',{name:'Open reference Aboleth',exact:true}).click();await expect(page.locator('#reference-body')).toContainText('HP 150');await expect(page.getByRole('button',{name:'Remove bookmark'})).toBeVisible()}finally{await context.setOffline(false)}
});
test('unreadable local data is preserved until explicit replacement',async({page})=>{
 const original='{unreadable ledger';
 await page.addInitScript(value=>{if(localStorage.getItem('wayfarer:collection:v1')===null)localStorage.setItem('wayfarer:collection:v1',value)},original);
 await page.goto('./');await expect(page.locator('#recovery-panel')).toBeVisible();await expect(page.locator('#status')).toContainText('could not be read');
 await page.getByRole('button',{name:'Create character'}).click();await expect(page.locator('#status')).toContainText('Unreadable save preserved');expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(original);
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export unreadable save'}).click();const stream=await (await pending).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);expect(Buffer.concat(chunks).toString()).toBe(original);
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Start fresh ledger'}).click();await expect(page.locator('#recovery-panel')).toBeHidden();await page.getByRole('button',{name:'Create character'}).click();await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn');await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn');
});
test('another tab cannot silently overwrite a newer local save',async({page,context})=>{
 await create(page);const second=await context.newPage();await second.goto(page.url());await expect(second.locator('#hp')).toHaveText('11 / 11');
 await page.getByRole('button',{name:'Take one damage'}).click();await expect(second.locator('#recovery-panel')).toBeVisible();await second.getByRole('button',{name:'Take one damage'}).click();
 await expect(second.locator('#status')).toContainText('changed in another tab');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters[0].character.hp)).toBe(10);
 await second.getByRole('button',{name:'Reload saved ledger'}).click();await expect(second.locator('#hp')).toHaveText('10 / 11');await second.getByRole('button',{name:'Take one damage'}).click();await expect(second.locator('#hp')).toHaveText('9 / 11');await second.close();
});
test('storage quota failure exposes an unsaved collection and retry',async({page})=>{
 await create(page);await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('Full','QuotaExceededError')}});
 await page.getByRole('button',{name:'Take one damage'}).click();await expect(page.locator('#hp')).toHaveText('10 / 11');await expect(page.locator('#recovery-panel')).toBeVisible();await expect(page.locator('#status')).toContainText('Storage unavailable');
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem});await page.getByRole('button',{name:'Retry saving'}).click();await expect(page.locator('#recovery-panel')).toBeHidden();await page.reload();await expect(page.locator('#hp')).toHaveText('10 / 11');
});
test('mobile quick navigation, campaign roster and controls have no horizontal overflow',async({page})=>{
 await page.setViewportSize({width:360,height:780});await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');await page.getByRole('navigation',{name:'Ledger sections'}).getByRole('link',{name:'Campaigns'}).click();await expect(page.locator('#campaigns')).toBeInViewport();
 await page.locator('#campaign-name').fill('Island');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const width of [360,320]){
  await page.setViewportSize({width,height:780});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  // Larger fallback-font metrics exposed a wrapping regression on hosted
  // Chromium. Exercise both ordinary and enlarged text at narrow widths.
  const larger=await page.addStyleTag({content:':root{font-family:monospace;font-size:18px}'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await larger.evaluate(el=>el.remove());
  const select=page.locator('#import-campaign');await expect(select).toBeVisible();
  expect(await select.evaluate(el=>el.getBoundingClientRect().width>100)).toBeTruthy();
 }
});

test('dated campaign session journal edits, ordering, isolation and offline restoration',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 async function add(date,title,recap){await page.locator('#session-date').fill(date);await page.locator('#session-title').fill(title);await page.locator('#session-recap').fill(recap);await page.getByRole('button',{name:'Add session',exact:true}).click()}
 await add('2026-12-29','Bridge','Found the <key>');await add('2026-12-10','Tavern','Met Arin');
 await expect(page.locator('#session-list strong')).toHaveText(['2026-12-10 · Tavern','2026-12-29 · Bridge']);
 await page.getByRole('button',{name:'Edit session Bridge'}).click();await page.locator('#session-recap').fill('Opened the bridge');await page.getByRole('button',{name:'Save session',exact:true}).click();
 await expect(page.locator('#session-list')).toContainText('Opened the bridge');
 await page.locator('#campaign-name').fill('Other');await page.getByRole('button',{name:'Create campaign'}).click();await expect(page.locator('#session-list')).toContainText('No sessions recorded');
 await page.locator('#campaign-select').selectOption({label:'Lantern Road'});await expect(page.locator('#session-list')).toContainText('Opened the bridge');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#session-list')).toContainText('Opened the bridge');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete session Tavern'}).click();await expect(page.locator('#session-list')).not.toContainText('Tavern')}finally{await context.setOffline(false)}
});

test('campaign roster links current sheets, preserves missing members and isolates campaigns',async({page,context})=>{
 await create(page);await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.getByRole('button',{name:'Link adventurer'}).click();
 await expect(page.locator('#party-list')).toContainText('Mira Thorn');await expect(page.locator('#party-summary')).toContainText('1 linked adventurers · average level 1.0');
 await expect(page.getByRole('button',{name:'Link adventurer'})).toBeDisabled();
 await page.locator('#party-custom-name').fill('Arin the guide');await page.getByRole('button',{name:'Add guest or NPC'}).click();await expect(page.locator('#party-list')).toContainText('Arin the guide');
 await page.locator('#campaign-name').fill('Other');await page.getByRole('button',{name:'Create campaign'}).click();await expect(page.locator('#party-list')).toBeEmpty();
 await page.locator('#campaign-select').selectOption({label:'Lantern Road'});await expect(page.locator('#party-list')).toContainText('Arin the guide');
 await page.getByRole('button',{name:'Open sheet Mira Thorn'}).click();await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn');
 await page.getByRole('button',{name:'Take one damage'}).click();await expect(page.locator('#party-list')).toContainText('10 HP');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete character',exact:true}).click();await expect(page.locator('#party-list')).toContainText('Missing character');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#party-list')).toContainText('Mira Thorn');await expect(page.locator('#party-list')).toContainText('Missing character');await page.getByRole('button',{name:'Remove from party Mira Thorn'}).click();await expect(page.locator('#party-list')).not.toContainText('Mira Thorn')}finally{await context.setOffline(false)}
});

test('DM preparation keeps private agenda separate from player export and task state',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#prep-agenda').fill('Secret passage behind the inn');await page.locator('#prep-brief').fill('Meet at the bridge <north>');await page.getByRole('button',{name:'Save preparation'}).click();
 await page.getByText('Player brief preview',{exact:true}).click();await expect(page.locator('#prep-player-preview')).toHaveText('Meet at the bridge <north>');
 await expect(page.locator('#prep-player-preview')).not.toContainText('Secret');
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Export player brief'}).click();const download=await downloading;const parts=[];for await(const part of await download.createReadStream())parts.push(part);expect(Buffer.concat(parts).toString()).toBe('Meet at the bridge <north>');
 await page.locator('#prep-task-title').fill('Print map');await page.getByRole('button',{name:'Add preparation task'}).click();
 await page.getByRole('checkbox',{name:'Print map'}).check();await expect(page.locator('#prep-progress')).toHaveText('1/1 tasks completed');
 await page.locator('#campaign-name').fill('Other');await page.getByRole('button',{name:'Create campaign'}).click();await expect(page.locator('#prep-agenda')).toHaveValue('');
 await page.locator('#campaign-select').selectOption({label:'Lantern Road'});await expect(page.locator('#prep-agenda')).toHaveValue('Secret passage behind the inn');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#prep-agenda')).toHaveValue('Secret passage behind the inn');await expect(page.getByRole('checkbox',{name:'Print map'})).toBeChecked();await page.getByRole('button',{name:'Remove preparation task Print map'}).click();await expect(page.locator('#prep-progress')).toHaveText('0/0 tasks completed')}finally{await context.setOffline(false)}
});

test('NPC directory search, edit, party relationship, isolation and offline recall',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#party-custom-name').fill('Mira');await page.getByRole('button',{name:'Add guest or NPC'}).click();
 await page.locator('#npc-name').fill('Arin');await page.locator('#npc-role').fill('Innkeeper');await page.locator('#npc-location').fill('Lantern Inn');await page.locator('#npc-attitude').selectOption('friendly');await page.locator('#npc-related').selectOption({label:'Mira'});await page.locator('#npc-notes').fill('Knows <secret door>');await page.getByRole('button',{name:'Add NPC',exact:true}).click();
 await expect(page.locator('#npc-list')).toContainText('Innkeeper · Lantern Inn · friendly · Related to Mira');await expect(page.locator('#npc-list')).toContainText('Knows <secret door>');
 await page.locator('#npc-search').fill('missing');await expect(page.locator('#npc-list')).toContainText('No matching NPCs');
 await page.locator('#npc-search').fill('innkeeper');await expect(page.locator('#npc-list')).toContainText('Arin');
 await page.getByRole('button',{name:'Edit NPC Arin'}).click();await page.locator('#npc-attitude').selectOption('hostile');await page.getByRole('button',{name:'Save NPC',exact:true}).click();await expect(page.locator('#npc-list')).toContainText('hostile');
 await page.getByRole('button',{name:'Remove from party Mira'}).click();await expect(page.locator('#npc-list')).not.toContainText('Related to Mira');
 await page.locator('#campaign-name').fill('Other');await page.getByRole('button',{name:'Create campaign'}).click();await expect(page.locator('#npc-list')).toContainText('No NPCs recorded yet');
 await page.locator('#campaign-select').selectOption({label:'Lantern Road'});await expect(page.locator('#npc-list')).toContainText('Arin');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#npc-list')).toContainText('hostile');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete NPC Arin'}).click();await expect(page.locator('#npc-list')).toContainText('No NPCs recorded yet')}finally{await context.setOffline(false)}
});

test('linked locations and factions rename, resolve NPCs and preserve fallback on deletion',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#world-name').fill('Lantern Inn');await page.locator('#world-notes').fill('A roadside refuge');await page.getByRole('button',{name:'Add world entry'}).click();
 await page.locator('#world-kind').selectOption('faction');await page.locator('#world-name').fill('Keepers');await page.locator('#world-related').selectOption({label:'Lantern Inn (location)'});await page.locator('#world-relationship').fill('Meets here');await page.getByRole('button',{name:'Add world entry'}).click();
 await expect(page.locator('#world-list')).toContainText('Linked to Lantern Inn · Meets here');
 await page.locator('#npc-name').fill('Arin');await page.locator('#npc-role').fill('Guide');await page.locator('#npc-location').fill('Old town');await page.locator('#npc-location-id').selectOption({label:'Lantern Inn'});await page.locator('#npc-faction-id').selectOption({label:'Keepers'});await page.getByRole('button',{name:'Add NPC',exact:true}).click();await expect(page.locator('#npc-list')).toContainText('Guide · Lantern Inn · neutral · Keepers');
 await page.getByRole('button',{name:'Edit world entry Lantern Inn'}).click();await page.locator('#world-name').fill('Renamed Inn');await page.getByRole('button',{name:'Save world entry'}).click();await expect(page.locator('#npc-list')).toContainText('Renamed Inn');await expect(page.locator('#world-list')).toContainText('Linked to Renamed Inn');
 await page.locator('#world-search').fill('guild not found');await expect(page.locator('#world-list')).toContainText('No matching entries');await page.locator('#world-search').fill('');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#npc-list')).toContainText('Renamed Inn');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete world entry Renamed Inn'}).click();await expect(page.locator('#npc-list')).toContainText('Old town · neutral · Keepers');await expect(page.locator('#world-list')).toContainText('No link · Meets here')}finally{await context.setOffline(false)}
});

test('quest notes, objectives, status filters and rewards persist offline',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#quest-name').fill('Find the key');await page.locator('#quest-notes').fill('Explore the cellar');await page.locator('#quest-reward').fill('50 gp');await page.getByRole('button',{name:'Add quest',exact:true}).click();
 await page.getByRole('textbox',{name:'Objective for Find the key'}).fill('Search the cellar');await page.getByRole('button',{name:'Add objective to Find the key'}).click();
 await page.getByRole('checkbox',{name:'Search the cellar'}).check();
 await expect(page.locator('#quest-list')).toContainText('open · 1/1 objectives');await expect(page.locator('#quest-list')).toContainText('Reward: 50 gp');
 await page.getByRole('button',{name:'Edit quest Find the key'}).click();await page.locator('#quest-status').selectOption('completed');await page.getByRole('button',{name:'Save quest',exact:true}).click();
 await page.locator('#quest-filter').selectOption('open');await expect(page.locator('#quest-list')).toContainText('No matching quests');
 await page.locator('#quest-filter').selectOption('completed');await expect(page.locator('#quest-list')).toContainText('completed · 1/1 objectives');
 await page.locator('#quest-search').fill('missing');await expect(page.locator('#quest-list')).toContainText('No matching quests');await page.locator('#quest-search').fill('cellar');await expect(page.locator('#quest-list')).toContainText('Find the key');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#quest-list')).toContainText('completed · 1/1 objectives');await expect(page.getByRole('checkbox',{name:'Search the cellar'})).toBeChecked();await page.getByRole('button',{name:'Remove objective Search the cellar'}).click();await expect(page.locator('#quest-list')).toContainText('0/0 objectives');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete quest Find the key'}).click();await expect(page.locator('#quest-list')).toContainText('No quests recorded yet')}finally{await context.setOffline(false)}
});

test('session timeline records world time, links and edits without losing historical events',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#session-date').fill('2026-12-29');await page.locator('#session-title').fill('Bridge session');await page.getByRole('button',{name:'Add session',exact:true}).click();
 await page.locator('#quest-name').fill('Find the key');await page.getByRole('button',{name:'Add quest',exact:true}).click();
 await page.locator('#encounter-name').fill('Bridge ambush');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#timeline-title').fill('Found the key');await page.locator('#timeline-time').fill('Day 12, dusk');await page.locator('#timeline-quest').selectOption({label:'Find the key'});await page.locator('#timeline-encounter').selectOption({label:'Bridge ambush'});await page.locator('#timeline-notes').fill('The guide helps');await page.getByRole('button',{name:'Add event',exact:true}).click();
 await expect(page.locator('#timeline-list')).toContainText('Day 12, dusk · Found the key');await expect(page.locator('#timeline-list')).toContainText('Quest: Find the key · Encounter: Bridge ambush');
 await page.getByRole('button',{name:'Edit session Bridge session'}).click();await page.locator('#session-title').fill('Bridge recap');await page.getByRole('button',{name:'Save session',exact:true}).click();await expect(page.locator('#timeline-list')).toContainText('Bridge recap');await expect(page.locator('#timeline-list')).toContainText('Found the key');
 await page.getByRole('button',{name:'Edit event Found the key'}).click();await page.locator('#timeline-title').fill('Opened the bridge');await page.getByRole('button',{name:'Save event',exact:true}).click();await expect(page.locator('#timeline-list')).toContainText('Opened the bridge');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#timeline-list')).toContainText('Opened the bridge');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete quest Find the key'}).click();await expect(page.locator('#timeline-list')).not.toContainText('Quest: Find the key');await expect(page.locator('#timeline-list')).toContainText('Encounter: Bridge ambush');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete encounter',exact:true}).click();await expect(page.locator('#timeline-list')).not.toContainText('Encounter: Bridge ambush');await expect(page.locator('#timeline-list')).toContainText('Opened the bridge')}finally{await context.setOffline(false)}
});

test('private campaign bundle excludes unrelated characters, imports independent copies and preserves secrets',async({page,context})=>{
 await create(page);await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.getByRole('button',{name:'Link adventurer'}).click();
 await page.locator('#prep-agenda').fill('SECRET agenda');await page.locator('#prep-brief').fill('Public brief');await page.getByRole('button',{name:'Save preparation'}).click();
 await page.locator('#npc-name').fill('Arin');await page.locator('#npc-role').fill('Guide');await page.locator('#npc-location').fill('Inn');await page.locator('#npc-related').selectOption({label:'Mira Thorn'});await page.locator('#npc-notes').fill('SECRET NPC');await page.getByRole('button',{name:'Add NPC',exact:true}).click();
 await page.locator('#quest-name').fill('Find the key');await page.locator('#quest-notes').fill('SECRET quest');await page.getByRole('button',{name:'Add quest',exact:true}).click();
 await page.locator('#name').fill('Unrelated');await page.getByRole('button',{name:'Save as new'}).click();await expect(page.locator('#sheet-name')).toHaveText('Unrelated');
 await page.getByText('Player brief preview',{exact:true}).click();const playerDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Export player brief'}).click();const playerParts=[];for await(const part of await (await playerDownload).createReadStream())playerParts.push(part);expect(Buffer.concat(playerParts).toString()).toBe('Public brief');
 const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Export private campaign'}).click();const d=await downloading;const parts=[];for await(const part of await d.createReadStream())parts.push(part);const bytes=Buffer.concat(parts),bundle=JSON.parse(bytes);
 expect(bundle.collection.characters.map(x=>x.character.name)).toEqual(['Mira Thorn']);
 expect(bytes.toString()).toContain('SECRET agenda');expect(bytes.toString()).toContain('SECRET NPC');expect(bytes.toString()).toContain('SECRET quest');
 const oldID=bundle.collection.campaigns.campaigns[0].id;
 const canceled=page.waitForEvent('dialog').then(d=>d.dismiss());await page.locator('#import-campaign').setInputFiles({name:'campaign.json',mimeType:'application/json',buffer:bytes});await canceled;await expect(page.locator('#import-campaign')).toHaveValue('');await expect(page.locator('#campaign-select option')).toHaveCount(1);
 page.once('dialog',d=>d.accept());await page.locator('#import-campaign').setInputFiles({name:'campaign.json',mimeType:'application/json',buffer:bytes});await expect(page.locator('#campaign-select option')).toHaveCount(2);await expect(page.locator('#campaign-select')).not.toHaveValue(String(oldID));await expect(page.locator('#roster option')).toHaveCount(3);await expect(page.locator('#sheet-name')).toHaveText('Unrelated');
 await expect(page.locator('#prep-agenda')).toHaveValue('SECRET agenda');await expect(page.locator('#npc-list')).toContainText('Related to Mira Thorn');
 await page.locator('#campaign-edit-name').fill('Copy');await page.getByRole('button',{name:'Save campaign notes'}).click();
 await page.locator('#campaign-select').selectOption(String(oldID));await expect(page.locator('#campaign-edit-name')).toHaveValue('Lantern Road');
 const bad=structuredClone(bundle);bad.collection.campaigns.campaigns[0].npcs[0].profile.party_member=999;
 await page.locator('#import-campaign').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await expect(page.locator('#status')).toContainText('Invalid NPC');await expect(page.locator('#campaign-select option')).toHaveCount(2);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#campaign-select option')).toHaveCount(2);await page.locator('#campaign-select').selectOption({label:'Copy'});await expect(page.locator('#npc-list')).toContainText('SECRET NPC')}finally{await context.setOffline(false)}
});

test('encounter templates and fresh copies preserve combat snapshots and reset only chosen encounter',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#participant-name').fill('Wolf');await page.locator('#participant-max').fill('10');await page.locator('#participant-hp').fill('8');await page.getByRole('button',{name:'Add participant'}).click();
 await page.getByRole('button',{name:'Start / reset initiative'}).click();await page.getByRole('button',{name:'Damage Wolf'}).click();await expect(page.locator('#encounter-roster')).toContainText('7 / 10 HP');
 await page.getByText('Copy or reset this encounter',{exact:true}).click();await page.locator('#enc-copy-name').fill('Bridge template');await page.getByRole('button',{name:'Save as template'}).click();
 await expect(page.locator('#encounter-roster')).toContainText('7 / 10 HP');await expect(page.locator('#encounter-round')).toContainText('Turn: Wolf');
 await page.getByText('Reusable encounter templates',{exact:true}).click();await expect(page.locator('#enc-template-preview')).toContainText('Wolf');
 await page.locator('#enc-template-name').fill('Bridge rematch');await page.getByRole('button',{name:'Create from template'}).click();await expect(page.locator('#encounter-select')).toHaveValue(/\d+/);await expect(page.locator('#encounter-roster')).toContainText('10 / 10 HP');await expect(page.locator('#encounter-round')).toContainText('Not started');
 await page.locator('#encounter-select').selectOption({label:'Bridge'});await expect(page.locator('#encounter-roster')).toContainText('7 / 10 HP');
 await page.locator('#enc-copy-name').fill('Direct copy');await page.getByRole('button',{name:'Duplicate encounter'}).click();await expect(page.locator('#encounter-roster')).toContainText('10 / 10 HP');
 await page.locator('#encounter-select').selectOption({label:'Bridge'});page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reset encounter HP and turns'}).click();await expect(page.locator('#encounter-roster')).toContainText('10 / 10 HP');await expect(page.locator('#encounter-round')).toContainText('Not started');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.getByText('Reusable encounter templates',{exact:true}).click();await expect(page.locator('#enc-template-preview')).toContainText('Wolf');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete template',exact:true}).click();await expect(page.locator('#enc-template-preview')).toHaveText('No templates saved.');await expect(page.locator('#encounter-select option')).toHaveCount(3)}finally{await context.setOffline(false)}
});

test('encounter XP budget uses mixed party levels and never hides unknown hostility',async({page,context})=>{
 await create(page);
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.getByRole('button',{name:'Link adventurer'}).click();
 await page.locator('#party-custom-name').fill('Guest');await page.getByRole('button',{name:'Add guest or NPC'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 await expect(page.locator('#budget-levels')).toHaveValue('1');await expect(page.locator('#budget-party-note')).toContainText('1 unlinked roster entries omitted');
 await page.locator('#budget-levels').fill('1,1,1,1');
 await page.locator('#creature-search').fill('Zombie');await page.locator('#creature-select').selectOption('Zombie');await page.getByRole('button',{name:'Use creature stats'}).click();
 await expect(page.locator('#participant-xp')).toHaveValue('50');await page.getByRole('button',{name:'Add participant'}).click();
 await expect(page.locator('#budget-result')).toContainText('Within low budget · total 50 XP. Low 200 XP (150 XP left) · Moderate 300 XP (250 XP left) · High 400 XP (350 XP left)');
 await page.getByRole('button',{name:'Use character snapshot'}).click();await expect(page.locator('#participant-xp')).toHaveValue('0');await page.getByRole('button',{name:'Add participant'}).click();
 await page.getByRole('button',{name:'Clear participant form'}).click();await page.locator('#participant-name').fill('Unknown foe');await page.getByRole('button',{name:'Add participant'}).click();
 await expect(page.locator('#budget-result')).toContainText('Incomplete: 1 participant(s) lack XP · known subtotal 50 XP');
 const xp=page.getByRole('spinbutton',{name:'Hostile XP for Unknown foe'});
 await xp.fill('300');await xp.press('Tab');
 await expect(page.locator('#budget-result')).toContainText('Within high budget · total 350 XP');
 await page.locator('#budget-levels').fill('1,3');await expect(page.locator('#budget-result')).toContainText('Within high budget · total 350 XP. Low 200 XP (150 XP over) · Moderate 300 XP (50 XP over) · High 500 XP (150 XP left)');
 await page.locator('#budget-levels').fill('21');await expect(page.locator('#budget-result')).toContainText('Party levels must be 1–20');
 await page.locator('#budget-levels').fill('1,no');await expect(page.locator('#budget-result')).toContainText('Enter 1–10 comma-separated levels');
 await page.getByRole('button',{name:'Use linked party levels'}).click();await expect(page.locator('#budget-result')).toContainText('Above high budget · total 350 XP');
 await page.getByText('Copy or reset this encounter',{exact:true}).click();await page.getByRole('button',{name:'Save as template'}).click();
 await page.getByText('Reusable encounter templates',{exact:true}).click();await page.getByRole('button',{name:'Create from template'}).click();
 await expect(xp).toHaveValue('300');await expect(page.getByRole('spinbutton',{name:'Hostile XP for Mira Thorn'})).toHaveValue('0');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#budget-result')).toContainText('Above high budget · total 350 XP');
  await expect(xp).toHaveValue('300');await xp.fill('');await xp.press('Tab');await expect(page.locator('#budget-result')).toContainText('Incomplete: 1 participant(s) lack XP');
 }finally{await context.setOffline(false)}
});

test('DM console reverses initiative and one exact combat edit without affecting other encounters',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 const undo=page.getByRole('button',{name:'Undo last combat edit'}),prev=page.getByRole('button',{name:'Previous turn'}),next=page.getByRole('button',{name:'Next turn'}),start=page.getByRole('button',{name:'Start / reset initiative'});
 await expect(prev).toBeDisabled();await expect(undo).toBeDisabled();
 for(const name of ['First','Second']){
  await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill('10');await page.getByRole('button',{name:'Add participant'}).click();
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await start.click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: First');await expect(prev).toBeDisabled();
 await expect(page.locator('#encounter-up-next')).toHaveText('Up next: Second');
 await next.click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Second');await expect(page.locator('#encounter-up-next')).toHaveText('Up next: First (next round)');
 await next.click();await expect(page.locator('#encounter-round')).toHaveText('Round 2 · Turn: First');
 await prev.click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Second');
 page.once('dialog',d=>d.dismiss());await start.click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Second');
 await page.getByRole('spinbutton',{name:'HP adjustment for Second'}).fill('999');await page.getByRole('button',{name:'Damage Second'}).click();
 await expect(page.locator('#encounter-roster .current-turn')).toContainText('0 / 10 HP');await expect(page.locator('#encounter-undo-detail')).toContainText('Restore Second to 10 HP');
 await page.locator('#campaign-notes').fill('These notes must survive undo.');await page.getByRole('button',{name:'Save campaign notes'}).click();
 await page.locator('#encounter-name').fill('Other');await page.getByRole('button',{name:'Create encounter'}).click();await expect(undo).toBeDisabled();
 await page.locator('#encounter-select').selectOption({label:'Bridge'});await expect(undo).toBeEnabled();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Second');
  await undo.click();await expect(page.locator('#encounter-roster .current-turn')).toContainText('10 / 10 HP');await expect(undo).toBeDisabled();
  await expect(page.locator('#campaign-notes')).toHaveValue('These notes must survive undo.');
  const init=page.getByRole('spinbutton',{name:'Initiative for Second'});await init.fill('30');await init.press('Tab');
  await expect(page.locator('#encounter-roster .encounter-row').first()).toContainText('Second');
  await undo.click();await expect(page.locator('#encounter-roster .encounter-row').first()).toContainText('First');await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Second');
  await prev.click();await expect(prev).toBeDisabled();
  await page.locator('#encounter-select').selectOption({label:'Other'});await expect(page.locator('#encounter-roster')).toBeEmpty();await expect(undo).toBeDisabled();
 }finally{await context.setOffline(false)}
});

test('SRD monster actions and independent resource state remain usable offline',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Cave');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#creature-search').fill('Ankheg');await page.locator('#creature-select').selectOption('Ankheg');
 await page.getByText('Creature stat block (SRD)',{exact:true}).click();await expect(page.locator('#creature-stats')).toContainText('Acid Spray (Recharge 6)');
 for(const name of ['Ankheg A','Ankheg B']){
  await page.getByRole('button',{name:'Use creature stats'}).click();await page.locator('#participant-name').fill(name);await page.getByRole('button',{name:'Add participant'}).click();
 }
 const a=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Ankheg A',exact:true})}),b=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Ankheg B',exact:true})});
 await a.getByText('Monster actions · Ankheg',{exact:true}).click();await b.getByText('Monster actions · Ankheg',{exact:true}).click();
 await page.getByRole('button',{name:'Roll attack Bite Ankheg A',exact:true}).click();
 await expect(page.locator('#monster-roll-result')).toContainText('Ankheg A · Bite attack:');
 await page.getByRole('button',{name:'Roll Bite 2d6+3 Ankheg A',exact:true}).click();await expect(page.locator('#monster-roll-result')).toContainText('Bite 2d6+3');
 const spendA=page.getByRole('button',{name:'Spend Acid Spray (Recharge 6) Ankheg A',exact:true}),spendB=page.getByRole('button',{name:'Spend Acid Spray (Recharge 6) Ankheg B',exact:true});
 await spendA.click();await expect(spendA).toBeDisabled();await expect(spendB).toBeEnabled();
 const recharge=page.getByRole('button',{name:'Recharge Acid Spray (Recharge 6) Ankheg A',exact:true});
 await expect(recharge).toBeEnabled();
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(0);return a}});
 await recharge.click();await expect(spendA).toBeDisabled();
 // Deterministic entropy only in this test: uint32 5 rolls a six.
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(5);return a}});
 await recharge.click();await expect(spendA).toBeEnabled();await spendA.click();
 await a.getByText('Manual resource counters',{exact:true}).click();
 await a.getByRole('textbox',{name:'Manual resource name for Ankheg A'}).fill('Spell use');
 await a.getByRole('spinbutton',{name:'Manual resource remaining for Ankheg A'}).fill('2');
 await page.getByRole('button',{name:'Set manual resource Ankheg A'}).click();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await a.getByText('Monster actions · Ankheg',{exact:true}).click();await b.getByText('Monster actions · Ankheg',{exact:true}).click();
  await expect(spendA).toBeDisabled();await expect(spendB).toBeEnabled();
  await a.getByText('Manual resource counters',{exact:true}).click();await expect(a).toContainText('Spell use: 2');
  await page.getByText('Copy or reset this encounter',{exact:true}).click();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reset encounter HP and turns'}).click();
  await expect(spendA).toBeEnabled();await expect(a).not.toContainText('Spell use: 2');
  await page.locator('#reference-kind').selectOption('creature');await page.locator('#reference-search').fill('Aboleth');await page.getByRole('button',{name:'Open reference Aboleth',exact:true}).click();
  await expect(page.locator('#reference-body')).toContainText('Legendary Actions');await expect(page.locator('#reference-body')).toContainText('Dominate Mind');
 }finally{await context.setOffline(false)}
});

test('encounter conditions, explicit countdown and concentration survive offline without changing character sheets',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 await page.getByRole('button',{name:'Clear participant form'}).click();await page.locator('#participant-name').fill('Enemy');await page.getByRole('button',{name:'Add participant'}).click();
 const a=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Mira Thorn',exact:true})}),b=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Enemy',exact:true})});
 await a.locator('details[data-conditions] summary').click();await b.locator('details[data-conditions] summary').click();
 async function condition(name,kind,rounds){
  await page.getByRole('combobox',{name:'Condition for '+name,exact:true}).selectOption(kind);
  await page.getByRole('spinbutton',{name:'Condition rounds for '+name,exact:true}).fill(String(rounds));
  await page.getByRole('button',{name:'Set condition '+name,exact:true}).click();
 }
 await condition('Mira Thorn','prone',0);await condition('Mira Thorn','poisoned',2);await condition('Enemy','restrained',1);
 const cd=page.getByRole('button',{name:'Count down one round Mira Thorn'});
 await page.getByRole('textbox',{name:'Concentration for Mira Thorn',exact:true}).fill('Bless');await page.getByRole('button',{name:'Set concentration Mira Thorn',exact:true}).click();
 await expect(a).toContainText('Prone (until removed) · Poisoned (2 rounds) · Concentration: Bless');
 await expect(b).toContainText('Restrained (1 round) · Concentration: none');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.getByRole('button',{name:'Start / reset initiative'}).click();await page.getByRole('button',{name:'Next turn'}).click();await page.getByRole('button',{name:'Previous turn'}).click();
 await expect(a).toContainText('Poisoned (2 rounds)');await cd.click();await expect(a).toContainText('Poisoned (1 round)');await expect(b).toContainText('Restrained (1 round)');
 await expect(page.locator('.condition[value="prone"]')).not.toBeChecked();await expect(page.locator('#concentration')).toHaveText('Concentration: none');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(a).toContainText('Prone (until removed) · Poisoned (1 round) · Concentration: Bless');await a.locator('details[data-conditions] summary').click();
  await cd.click();await expect(a.locator('details[data-conditions] summary')).not.toContainText('Poisoned');await expect(cd).toBeDisabled();await expect(a).toContainText('Prone (until removed)');
  await page.getByRole('button',{name:'Remove Prone Mira Thorn'}).click();await page.getByRole('button',{name:'End concentration Mira Thorn'}).click();await expect(a).toContainText('No conditions · Concentration: none');
  await page.getByText('Copy or reset this encounter',{exact:true}).click();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reset encounter HP and turns'}).click();await expect(b).toContainText('No conditions · Concentration: none');
 }finally{await context.setOffline(false)}
});

test('encounter vitality applies temporary HP, opt-in death saves and reversible GM overrides offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Fight');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 await page.getByRole('button',{name:'Clear participant form'}).click();await page.locator('#participant-name').fill('Monster');await page.getByRole('button',{name:'Add participant'}).click();
 const a=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Mira Thorn',exact:true})}),b=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Monster',exact:true})});
 await a.locator('details[data-health] > summary').click();await b.locator('details[data-health] > summary').click();
 const pc=page.getByRole('checkbox',{name:'Track death saves for Mira Thorn'}),monster=page.getByRole('checkbox',{name:'Track death saves for Monster'});
 await expect(pc).toBeChecked();await expect(monster).not.toBeChecked();
 const temp=page.getByRole('spinbutton',{name:'Temporary HP for Mira Thorn',exact:true});
 await temp.fill('4');await page.getByRole('button',{name:'Set temporary HP Mira Thorn',exact:true}).click();
 const hp=page.getByRole('spinbutton',{name:'HP adjustment for Mira Thorn',exact:true}),damage=page.getByRole('button',{name:'Damage Mira Thorn',exact:true});
 await hp.fill('2');await damage.click();await expect(a).toContainText('11 / 11 HP');await expect(a).toContainText('Temporary HP 2');
 await hp.fill('5');await damage.click();await expect(a).toContainText('8 / 11 HP');await expect(a).toContainText('Temporary HP 0');
 await page.getByRole('button',{name:'Undo last combat edit'}).click();await expect(a).toContainText('11 / 11 HP');await expect(a).toContainText('Temporary HP 2');
 await hp.fill('13');await damage.click();await expect(a).toContainText('Unstable at 0 HP');
 const roll=page.getByRole('spinbutton',{name:'Death save result for Mira Thorn',exact:true}),record=page.getByRole('button',{name:'Record death save Mira Thorn',exact:true});
 await roll.fill('1');await record.click();await expect(a).toContainText('0 successes / 2 failures');
 await roll.fill('9');await record.click();await expect(a.locator('details[data-health] > summary')).toContainText('Dead');
 await expect(damage).toBeDisabled();await expect(page.getByRole('button',{name:'Heal Mira Thorn',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Undo last combat edit'}).click();await expect(a).toContainText('2 failures');
 await page.getByRole('spinbutton',{name:'HP adjustment for Monster',exact:true}).fill('999');await page.getByRole('button',{name:'Damage Monster',exact:true}).click();
 await expect(b).toContainText('0 HP · GM adjudicates');await expect(page.getByRole('button',{name:'Roll death save Monster',exact:true})).toBeDisabled();
 await monster.check();await expect(page.getByRole('button',{name:'Roll death save Monster',exact:true})).toBeEnabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(a).toContainText('2 failures');await expect(b).toContainText('Unstable at 0 HP');
  await a.locator('details[data-health] > summary').click();await roll.fill('20');await record.click();await expect(a).toContainText('1 / 11 HP');
  await a.getByText('GM health override',{exact:true}).click();await page.getByRole('spinbutton',{name:'Override HP for Mira Thorn',exact:true}).fill('0');await page.getByRole('combobox',{name:'Override life status for Mira Thorn',exact:true}).selectOption('dead');await page.getByRole('button',{name:'Apply health override Mira Thorn',exact:true}).click();await expect(a.locator('details[data-health] > summary')).toContainText('Dead');await expect(page.locator('#hp')).toHaveText('11 / 11');
  await page.getByText('Copy or reset this encounter',{exact:true}).click();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reset encounter HP and turns'}).click();await expect(a).toContainText('11 / 11 HP');await expect(a.locator('details[data-health] > summary')).toContainText('Active · Temporary HP 0');
 }finally{await context.setOffline(false)}
});

test('timestamped encounter history, redo, finish and private export survive offline',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#participant-name').fill('Sentinel');await page.getByRole('button',{name:'Add participant'}).click();
 await page.getByRole('button',{name:'Start / reset initiative'}).click();
 await page.getByRole('spinbutton',{name:'HP adjustment for Sentinel'}).fill('4');await page.getByRole('button',{name:'Damage Sentinel',exact:true}).click();
 await expect(page.locator('#encounter-roster')).toContainText('6 / 10 HP');
 const undo=page.getByRole('button',{name:'Undo last combat edit'}),redo=page.getByRole('button',{name:'Redo last combat edit'});
 await undo.click();await expect(redo).toBeEnabled();await expect(page.locator('#encounter-roster')).toContainText('10 / 10 HP');
 await redo.click();await expect(redo).toBeDisabled();await expect(page.locator('#encounter-roster')).toContainText('6 / 10 HP');
 await page.getByText('Encounter action history',{exact:true}).click();
 await expect(page.locator('#encounter-history-count')).toHaveText('5 recorded changes');
 await expect(page.locator('#encounter-history li').first()).toContainText('Sentinel: Redid health/initiative edit');
 await expect(page.locator('#encounter-history')).not.toContainText('Time not recorded');
 await page.locator('#encounter-outcome').fill('Sentinel surrendered.');await page.getByRole('button',{name:'Finish encounter',exact:true}).click();
 await expect(page.locator('#encounter-completion')).toContainText('Sentinel surrendered.');
 await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Finished');
 await expect(page.getByRole('button',{name:'Damage Sentinel',exact:true})).toBeDisabled();
 await expect(undo).toBeDisabled();await expect(page.getByRole('button',{name:'Next turn'})).toBeDisabled();
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Export private encounter history'}).click();const stream=await (await pending).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const data=Buffer.concat(chunks).toString();
 expect(data).toContain('Private GM history');expect(data).toContain('Outcome: Sentinel surrendered.');expect(data).toContain('Sentinel: Normal damage 4');expect(data).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Finished');await expect(page.locator('#encounter-roster')).toContainText('6 / 10 HP');await expect(page.locator('#encounter-completion')).toContainText('Sentinel surrendered.');
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reopen encounter',exact:true}).click();await expect(page.getByRole('button',{name:'Damage Sentinel',exact:true})).toBeEnabled();
  await page.getByText('Encounter action history',{exact:true}).click();await expect(page.locator('#encounter-history-count')).toHaveText('7 recorded changes');await expect(page.locator('#encounter-history')).toContainText('Finished: Sentinel surrendered.');
  await undo.click();await expect(redo).toBeEnabled();await page.reload();await expect(redo).toBeEnabled();await redo.click();await expect(page.locator('#encounter-roster')).toContainText('6 / 10 HP');
 }finally{await context.setOffline(false)}
});

test('party reward previews exact shares, grants once, and reverses offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#name').fill('Ash');await page.getByRole('button',{name:'Save as new'}).click();
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#party-character').selectOption('1');await page.getByRole('button',{name:'Link adventurer'}).click();
 await page.locator('#party-character').selectOption('2');await page.getByRole('button',{name:'Link adventurer'}).click();
 await page.locator('#reward-title').fill('Bridge reward');await page.locator('#reward-xp').fill('101');await page.locator('#reward-coin-0').fill('17');await page.locator('#reward-coin-3').fill('3');await page.locator('#reward-loot').fill('Silver key');
 const grant=page.getByRole('button',{name:'Preview and grant reward'});
 page.once('dialog',async d=>{expect(d.message()).toContain('Mira Thorn: 51 XP · 9 CP');expect(d.message()).toContain('Ash: 50 XP · 8 CP');await d.dismiss()});await grant.click();await expect(page.locator('#reward-list')).toBeEmpty();await expect(page.locator('#xp')).toHaveValue('0');
 page.once('dialog',d=>d.accept());await grant.click();await expect(page.locator('#reward-list')).toContainText('Bridge reward · Granted');await expect(page.locator('#reward-list')).toContainText('Silver key');await expect(page.locator('#xp')).toHaveValue('50');await expect(page.locator('#level')).toHaveValue('1');
 await page.locator('#roster').selectOption('1');await expect(page.locator('#xp')).toHaveValue('51');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#reward-list')).toContainText('Bridge reward · Granted');await expect(page.locator('#xp')).toHaveValue('51');
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reverse reward Bridge reward'}).click();await expect(page.locator('#reward-list')).toContainText('Bridge reward · Reversed');await expect(page.locator('#xp')).toHaveValue('0');
  await page.locator('#roster').selectOption('2');await expect(page.locator('#xp')).toHaveValue('0');await expect(page.getByRole('button',{name:'Reverse reward Bridge reward'})).toHaveCount(0);
 }finally{await context.setOffline(false)}
});

test('character inspiration, limited resources and multi-die short rest persist offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#level').fill('3');await page.getByRole('button',{name:'Update advancement'}).click();
 await page.getByRole('button',{name:'Grant Heroic Inspiration'}).click();await expect(page.locator('#inspiration-summary')).toHaveText('Heroic Inspiration available');
 await expect(page.getByRole('button',{name:'Grant Heroic Inspiration'})).toBeDisabled();
 for(const [name,max,remaining,cadence] of [['Rally','2','1','short_rest'],['Ward','3','0','long_rest'],['Talisman','4','2','manual']]){
  await page.locator('#feature-name').fill(name);await page.locator('#feature-max').fill(max);await page.locator('#feature-remaining').fill(remaining);await page.locator('#feature-recharge').selectOption(cadence);await page.getByRole('button',{name:'Add feature resource'}).click();
 }
 await page.getByRole('button',{name:'Spend use Rally'}).click();await expect(page.locator('#feature-list')).toContainText('Rally · 0 / 2 uses');
 await expect(page.getByRole('button',{name:'Spend use Rally'})).toBeDisabled();
 await page.locator('#damage-amount').fill('10');await page.locator('#apply-damage').click();
 const before=await page.locator('#hp').textContent();
 await page.locator('#rest-dice').fill('2, 99');await page.getByRole('button',{name:'Complete short rest'}).click();await expect(page.locator('#status')).toContainText('Short rest requires');await expect(page.locator('#hp')).toHaveText(before);await expect(page.locator('#hit-dice')).toContainText('3 / 3');
 await page.locator('#rest-dice').fill('2, 3');await page.getByRole('button',{name:'Complete short rest'}).click();await expect(page.locator('#hit-dice')).toContainText('1 / 3');
 await expect(page.locator('#feature-list')).toContainText('Rally · 2 / 2 uses');await expect(page.locator('#feature-list')).toContainText('Ward · 0 / 3 uses');
 await page.getByRole('button',{name:'Spend use Rally'}).click();await page.locator('#rest-dice').fill('');await page.getByRole('button',{name:'Complete short rest'}).click();await expect(page.locator('#feature-list')).toContainText('Rally · 2 / 2 uses');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#inspiration-summary')).toHaveText('Heroic Inspiration available');await expect(page.locator('#hit-dice')).toContainText('1 / 3');
  await page.getByRole('button',{name:'Long rest',exact:true}).click();await expect(page.locator('#hit-dice')).toContainText('3 / 3');await expect(page.locator('#feature-list')).toContainText('Ward · 3 / 3 uses');await expect(page.locator('#feature-list')).toContainText('Talisman · 2 / 4 uses');
  await page.getByRole('button',{name:'Spend Heroic Inspiration'}).click();await expect(page.locator('#inspiration-summary')).toHaveText('No heroic inspiration');
  await page.getByRole('button',{name:'Restore use Talisman'}).click();await expect(page.locator('#feature-list')).toContainText('Talisman · 3 / 4 uses');
  await page.getByRole('button',{name:'Remove resource Ward'}).click();await expect(page.locator('#feature-list')).not.toContainText('Ward');
 }finally{await context.setOffline(false)}
});

test('level and feat previews apply exact deltas once and support offline correction',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#level').fill('4');page.once('dialog',async d=>{expect(d.message()).toContain('Level 1 → 4');await d.dismiss()});await page.getByRole('button',{name:'Preview level change'}).click();await expect(page.locator('#current-level')).toHaveValue('1');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview level change'}).click();await expect(page.locator('#current-level')).toHaveValue('4');await expect(page.locator('#feat-summary')).toContainText('Unclaimed: 4');
 await page.locator('#feat-ability-a').selectOption('0');await page.locator('#feat-ability-b').selectOption('0');
 const feat=page.getByRole('button',{name:'Preview feat decision'});
 page.once('dialog',async d=>{expect(d.message()).toContain('Strength 15 → 17');await d.dismiss()});await feat.click();await expect(page.locator('#mod-0')).toHaveText('+2');
 page.once('dialog',d=>d.accept());await feat.click();await expect(page.locator('#mod-0')).toHaveText('+3');await expect(page.locator('#feat-decisions')).toContainText('Level 4 · Ability Score Improvement');await expect(feat).toBeDisabled();
 await page.locator('#level').fill('6');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.locator('#feat-summary')).toContainText('Unclaimed: 6');
 await page.locator('#feat-kind').selectOption('grappler');await page.locator('#feat-ability-a').selectOption('2');await feat.click();await expect(page.locator('#status')).toContainText('Grappler increases Strength or Dexterity');
 await page.locator('#feat-ability-a').selectOption('1');page.once('dialog',d=>d.accept());await feat.click();await expect(page.locator('#feat-decisions')).toContainText('Level 6 · Grappler');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#feat-decisions')).toContainText('Level 6 · Grappler');await expect(page.locator('#mod-0')).toHaveText('+3');
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Undo last feat decision'}).click();await expect(page.locator('#feat-decisions')).not.toContainText('Grappler');await expect(page.locator('#mod-0')).toHaveText('+3');
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Undo last feat decision'}).click();await expect(page.locator('#mod-0')).toHaveText('+2');await expect(page.locator('#feat-decisions')).toBeEmpty();
 }finally{await context.setOffline(false)}
});

test('multiclass preview preserves first class, total level, HP and manual limitations offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 // Base Mira INT 12 does not meet Wizard prerequisites; choose Rogue first.
 await page.locator('#level').fill('5');await page.locator('#multiclass-panel summary').click();
 const extra=(name)=>page.locator('.additional-class[data-class="'+name+'"]');
 await extra('wizard').fill('1');const preview=page.getByRole('button',{name:'Preview class allocation'});
 await preview.click();await expect(page.locator('#status')).toContainText('primary ability scores of 13+');
 await extra('wizard').fill('0');await extra('rogue').fill('1');
 page.once('dialog',async d=>{expect(d.message()).toContain('Fighter 4 / Rogue 1');await d.dismiss()});await preview.click();await expect(page.locator('#current-level')).toHaveValue('1');
 page.once('dialog',d=>d.accept());await preview.click();await expect(page.locator('#multiclass-summary')).toContainText('Fighter 4 / Rogue 1');await expect(page.locator('#hp')).toHaveText('11 / 38');await expect(page.locator('#proficiency')).toHaveText('+3');
 await expect(page.locator('#feat-summary')).toContainText('Unclaimed: 4');await expect(page.locator('#hit-dice')).toContainText('1d8 + 4d10');await expect(page.getByRole('button',{name:'Spend a Hit Die'})).toBeDisabled();await expect(page.locator('#rest-dice')).toBeDisabled();
 await page.getByRole('button',{name:'Complete short rest'}).click();await expect(page.locator('#status')).toHaveText('Saved on this device');
 await page.locator('#level').fill('6');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.locator('#status')).toContainText('Adjust multiclass levels together');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#multiclass-summary')).toContainText('Fighter 4 / Rogue 1');await expect(page.locator('#current-level')).toHaveValue('5');await expect(page.locator('#hit-dice')).toContainText('track spending manually');
  await page.locator('#multiclass-panel summary').click();await extra('rogue').fill('0');page.once('dialog',d=>d.accept());await preview.click();await expect(page.locator('#multiclass-summary')).toContainText('Fighter 5');await expect(page.locator('#hit-dice')).toContainText('5 / 5');await expect(page.getByRole('button',{name:'Spend a Hit Die'})).toBeEnabled();
 }finally{await context.setOffline(false)}
});

test('multiclass spellbook preserves starting-class preparation and tracks combined ordinary slots',async({page})=>{
 await create(page);await page.locator('#class').selectOption('wizard');await page.locator('.ability').nth(3).fill('13');await page.locator('.ability').nth(4).fill('13');await page.getByRole('button',{name:'Update character'}).click();
 await page.locator('#level').fill('3');await page.getByRole('button',{name:'Update advancement'}).click();await addSpell(page,'Magic Missile');
 await page.locator('#level').fill('5');await page.locator('#multiclass-panel summary').click();await page.locator('.additional-class[data-class="fighter"]').fill('2');
 const preview=page.getByRole('button',{name:'Preview class allocation'});page.once('dialog',d=>d.accept());await preview.click();
 await expect(page.locator('#slot-1')).toHaveText('4 / 4');await expect(page.locator('#slot-2')).toHaveText('2 / 2');await expect(page.locator('#slot-3')).toHaveCount(0);
 await page.getByRole('button',{name:'Cast Magic Missile',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('3 / 4');
 await page.locator('#level').fill('6');await page.locator('.additional-class[data-class="cleric"]').fill('1');page.once('dialog',d=>d.accept());await preview.click();
 await expect(page.locator('#casting-summary')).toContainText('Multiclass capacity: ordinary L1 × 4, L2 × 3; Pact Magic none.');await expect(page.getByRole('button',{name:'Cast Magic Missile',exact:true})).toBeEnabled();await expect(page.locator('#slot-1')).toHaveText('3 / 4');await expect(page.locator('#slot-2')).toHaveText('3 / 3');await page.getByRole('button',{name:'Cast Magic Missile',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('2 / 4');
 await page.reload();await expect(page.locator('#spell-entries')).toContainText('Magic Missile');await expect(page.getByRole('button',{name:'Cast Magic Missile',exact:true})).toBeEnabled();await expect(page.locator('#slot-1')).toHaveText('2 / 4');
});

test('all twelve subclass references and class-level unlocks persist without automatic stats',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#subclass-panel summary').click();await expect(page.locator('#subclass-reference option')).toHaveCount(12);
 await expect(page.getByRole('button',{name:'Choose Champion'})).toBeDisabled();
 await page.getByRole('button',{name:'Read Champion features'}).click();await expect(page.locator('#subclass-features')).toContainText('Level 3 · Improved Critical');await expect(page.locator('#subclass-features')).toContainText('Not yet reached · SRD 5.2.1 p. 49');
 await page.locator('#level').fill('3');await page.getByRole('button',{name:'Update advancement'}).click();
 const hp=await page.locator('#hp').textContent(),prof=await page.locator('#proficiency').textContent();
 await page.getByRole('button',{name:'Choose Champion'}).click();await expect(page.locator('#subclass-choices')).toContainText('Champion · Selected');
 await expect(page.locator('#subclass-features .encounter-row').first()).toContainText('Unlocked · critical threshold calculated');await expect(page.locator('#subclass-features .encounter-row').last()).toContainText('Not yet reached');
 await expect(page.locator('#hp')).toHaveText(hp);await expect(page.locator('#proficiency')).toHaveText(prof);
 await page.locator('#level').fill('2');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.locator('#status')).toContainText('Remove subclass before lowering');
 // Reference all choices independent of the currently selected class.
 await page.locator('#subclass-reference').selectOption('evoker');await expect(page.locator('#subclass-features')).toContainText('Level 14 · Overchannel');await expect(page.locator('#subclass-ref-summary')).toContainText('Wizard class level 0');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await page.locator('#subclass-panel summary').click();await expect(page.locator('#subclass-choices')).toContainText('Champion · Selected');await page.getByRole('button',{name:'Read Champion features'}).click();await expect(page.locator('#subclass-features')).toContainText('Unlocked · manual effect');
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Remove Champion'}).click();await expect(page.getByRole('button',{name:'Choose Champion'})).toBeEnabled();
  await page.locator('#level').fill('2');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.getByRole('button',{name:'Choose Champion'})).toBeDisabled();
  await page.locator('#level').fill('6');await page.locator('#multiclass-panel summary').click();await page.locator('.additional-class[data-class="rogue"]').fill('3');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview class allocation'}).click();
  await page.getByRole('button',{name:'Choose Champion'}).click();await page.getByRole('button',{name:'Choose Thief'}).click();await expect(page.locator('#subclass-choices')).toContainText('Fighter 3 · Champion · Selected');await expect(page.locator('#subclass-choices')).toContainText('Rogue 3 · Thief · Selected');await expect(page.locator('#subclass-features')).toContainText('Level 3 · Fast Hands');

 }finally{await context.setOffline(false)}
});

test('licensed species and feat references distinguish actual Alert and Resourceful effects offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#trait-reference-panel summary').click();await expect(page.locator('#species-reference option')).toHaveCount(9);await expect(page.locator('#feat-reference option')).toHaveCount(17);
 await page.locator('#species-reference').selectOption('human');await expect(page.locator('#species-reference-content')).toContainText('Resourceful');await expect(page.locator('#species-reference-content')).toContainText('SRD 5.2.1 p. 86');
 await page.locator('#feat-reference').selectOption('Boon of Spell Recall');await expect(page.locator('#feat-reference-content')).toContainText('Level 19+, Spellcasting feature');await expect(page.locator('#feat-reference-content')).toContainText('Manual · SRD 5.2.1 p. 88');
 // Freeform Human is not a verified guided species.
 await page.getByRole('button',{name:'Long rest',exact:true}).click();await expect(page.locator('#inspiration-summary')).toHaveText('No heroic inspiration');
 await page.locator('#species').selectOption('human');await page.locator('#origin-background').selectOption('criminal');await page.locator('.origin-bonus').nth(1).selectOption('2');await page.locator('.origin-bonus').nth(2).selectOption('1');
 await page.getByRole('button',{name:'Apply guided origin'}).click();await expect(page.locator('#origin-feat')).toContainText('Alert · Initiative proficiency applied');await expect(page.locator('#initiative')).toHaveText('+5');
 await expect(page.locator('#feat-reference-content')).toContainText('Partial: initiative proficiency from guided Criminal or validated Alert advancement');
 await page.getByRole('button',{name:'Complete short rest'}).click();await expect(page.locator('#inspiration-summary')).toHaveText('No heroic inspiration');
 await page.getByRole('button',{name:'Long rest',exact:true}).click();await expect(page.locator('#inspiration-summary')).toHaveText('Heroic Inspiration available');
 await page.getByRole('button',{name:'Long rest',exact:true}).click();await expect(page.getByRole('button',{name:'Grant Heroic Inspiration'})).toBeDisabled();
 await page.locator('#level').fill('5');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.locator('#initiative')).toHaveText('+6');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#initiative')).toHaveText('+6');await expect(page.locator('#inspiration-summary')).toHaveText('Heroic Inspiration available');
  await page.locator('#trait-reference-panel summary').click();await expect(page.locator('#feat-reference-content')).toContainText('Alert');await page.locator('#species-reference').selectOption('elf');await expect(page.locator('#species-reference-content')).toContainText('Partial: lineage speed and darkvision only');
  await page.getByRole('button',{name:'Spend Heroic Inspiration'}).click();await page.getByRole('button',{name:'Clear guided origin'}).click();await expect(page.locator('#initiative')).toHaveText('+3');
  await page.getByRole('button',{name:'Long rest',exact:true}).click();await expect(page.locator('#inspiration-summary')).toHaveText('No heroic inspiration');
 }finally{await context.setOffline(false)}
});

test('catalog equipment weights, edits and bounded attunement persist offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#equipment-catalog summary').click();
 await expect(page.locator('#gear-select option')).toHaveCount(202);
 async function copy(name,qty='1'){
  await page.locator('#gear-search').fill(name);await page.locator('#gear-select').selectOption({label:name+' · '+({'Potion of Healing':'Gear','Rope':'Gear','Ring of Protection':'Magic item','Cloak of Protection':'Magic item'}[name])});
  await page.getByRole('button',{name:'Copy to item form'}).click();await page.locator('#quantity').fill(qty);
 }
 const add=page.getByRole('button',{name:'Add',exact:true});
 await copy('Potion of Healing','2');await expect(page.locator('#item-weight')).toHaveValue('0.5');await add.click();
 await copy('Rope','3');await expect(page.locator('#item-weight')).toHaveValue('5');await add.click();
 await expect(page.locator('#inventory-summary')).toContainText('16 lb known · 0 units unknown');
 await page.locator('#item').fill('Custom bundle');await page.locator('#quantity').fill('2');await add.click();await expect(page.locator('#inventory-summary')).toContainText('2 units unknown');
 await page.getByRole('button',{name:'Edit Rope'}).click();await page.locator('#quantity').fill('4');await page.getByRole('button',{name:'Save item'}).click();await expect(page.locator('#inventory-summary')).toContainText('21 lb known');
 await copy('Ring of Protection');await expect(page.locator('#item-requires')).toBeChecked();await expect(page.locator('#item-attuned')).not.toBeChecked();await add.click();
 await page.getByRole('button',{name:'Attune Ring of Protection',exact:true}).click();await copy('Cloak of Protection');await add.click();await page.getByRole('button',{name:'Attune Cloak of Protection',exact:true}).click();
 await page.locator('#item').fill('Talisman');await page.locator('#item-requires').check();await page.locator('#item-attuned').check();await add.click();await expect(page.locator('#inventory-summary')).toContainText('Attuned 3 / 3');
 const ac=await page.locator('#ac').textContent();await page.locator('#item').fill('Fourth item');await page.locator('#item-requires').check();await page.locator('#item-attuned').check();await add.click();await expect(page.locator('#status')).toContainText('Too many attuned items');await expect(page.locator('#inventory')).not.toContainText('Fourth item');await expect(page.locator('#ac')).toHaveText(ac);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#inventory-summary')).toContainText('21 lb known');await expect(page.locator('#inventory-summary')).toContainText('Attuned 3 / 3');await page.getByRole('button',{name:'Unattune Ring of Protection'}).click();await expect(page.locator('#inventory-summary')).toContainText('Attuned 2 / 3');
  await page.getByRole('button',{name:'Remove Potion of Healing'}).click();await expect(page.locator('#inventory-summary')).toContainText('20 lb known');
  await page.locator('#equipment-catalog summary').click();await page.locator('#gear-search').fill('Entertainer');await expect(page.locator('#gear-description')).toContainText('58½ lb.');
 }finally{await context.setOffline(false)}
});

test('weapon actions edit grip, mastery and explicit resource use with Champion critical thresholds offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});
 // Deterministic d20 result for this local browser test only.
 await page.addInitScript(()=>{const old=Crypto.prototype.getRandomValues;Crypto.prototype.getRandomValues=function(a){if(a instanceof Uint32Array){a.fill(18);return a}return old.call(this,a)}});
 await create(page);await page.locator('#feature-name').fill('Focus');await page.locator('#feature-max').fill('2');await page.locator('#feature-remaining').fill('2');await page.locator('#feature-recharge').selectOption('short_rest');await page.getByRole('button',{name:'Add feature resource'}).click();
 await page.locator('#weapon').selectOption({label:'Longsword'});await page.locator('#weapon-versatile').check();await page.locator('#weapon-resource').selectOption('Focus');await page.getByRole('button',{name:'Add attack'}).click();
 await expect(page.locator('#attack-list')).toContainText('1d10');await expect(page.locator('#attack-list')).toContainText('Versatile two-handed');await expect(page.locator('#attack-list')).toContainText('Mastery Sap (manual, SRD p. 90)');
 const roll=page.getByRole('button',{name:'Roll attack Longsword'});
 await roll.click();await expect(page.locator('#roll')).toContainText('natural 19');await expect(page.locator('#roll')).not.toContainText('critical hit');await expect(page.getByRole('button',{name:'Spend Focus for Longsword'})).toHaveText('Spend Focus (2/2)');
 await page.getByRole('button',{name:'Spend Focus for Longsword'}).click();await expect(page.getByRole('button',{name:'Spend Focus for Longsword'})).toHaveText('Spend Focus (1/2)');
 await page.getByRole('button',{name:'Edit attack Longsword'}).click();await page.locator('#weapon-versatile').uncheck();await page.getByRole('button',{name:'Save attack'}).click();
 await expect(page.locator('#attack-list .attack-row')).toHaveCount(1);await expect(page.locator('#attack-list')).toContainText('1d8');
 await page.locator('#level').fill('3');await page.getByRole('button',{name:'Update advancement'}).click();await page.locator('#subclass-panel summary').click();await page.getByRole('button',{name:'Choose Champion'}).click();
 await expect(page.locator('#attack-list')).toContainText('Critical: natural 19–20');await roll.click();await expect(page.locator('#roll')).toContainText('natural 19, critical hit');
 await page.getByRole('button',{name:'Remove resource Focus'}).click();await expect(page.locator('#status')).toContainText('unlink it before removing');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#attack-list')).toContainText('Critical: natural 19–20');await expect(page.getByRole('button',{name:'Spend Focus for Longsword'})).toHaveText('Spend Focus (1/2)');
  await page.getByRole('button',{name:'Complete short rest'}).click();await expect(page.getByRole('button',{name:'Spend Focus for Longsword'})).toHaveText('Spend Focus (2/2)');
  await page.getByRole('button',{name:'Edit attack Longsword'}).click();await page.locator('#weapon-resource').selectOption('');await page.getByRole('button',{name:'Save attack'}).click();await page.getByRole('button',{name:'Remove resource Focus'}).click();
  await expect(page.locator('#feature-list')).toBeEmpty();await expect(page.locator('#attack-list .attack-row')).toHaveCount(1);
 }finally{await context.setOffline(false)}
});

test('bulk spell preparation preview, full-limit swap and offline retention',async({page,context})=>{
 await create(page);await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Update character'}).click();
 for(const name of ['Magic Missile','Shield','Mage Armor','Fog Cloud','Fire Bolt'])await addSpell(page,name);
 await addSpell(page,'Grease',false);
 await page.getByRole('button',{name:'Cast Fog Cloud',exact:true}).click();
 await page.locator('#preparation-panel summary').click();
 await expect(page.locator('#preparation-count')).toContainText('4/4 level 1+ spells');
 await page.getByRole('checkbox',{name:'Select Grease for casting',exact:true}).check();
 await page.getByRole('button',{name:'Review spell selection'}).click();
 await expect(page.locator('#status')).toContainText('limit exceeded');
 await page.getByRole('checkbox',{name:'Select Fog Cloud for casting',exact:true}).uncheck();
 page.once('dialog',d=>{expect(d.message()).toContain('Select: Grease');expect(d.message()).toContain('Unselect: Fog Cloud');return d.dismiss()});
 await page.getByRole('button',{name:'Review spell selection'}).click();
 await expect(page.getByRole('button',{name:'Cast Grease',exact:true})).toBeDisabled();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Review spell selection'}).click();
 await expect(page.getByRole('button',{name:'Cast Grease',exact:true})).toBeEnabled();
 await expect(page.getByRole('button',{name:'Cast Fog Cloud',exact:true})).toBeDisabled();
 await expect(page.locator('#slot-1')).toHaveText('1 / 2');await expect(page.locator('#concentration')).toHaveText('Concentration: Fog Cloud');
 await page.locator('#spell-entry-filter').selectOption('reference');await expect(page.getByRole('button',{name:'Prepare Fog Cloud',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Cast Grease',exact:true})).toBeHidden();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await context.setOffline(true);try{await page.reload();await expect(page.getByRole('button',{name:'Cast Grease',exact:true})).toBeEnabled();await expect(page.locator('#slot-1')).toHaveText('1 / 2');await expect(page.locator('#concentration')).toHaveText('Concentration: Fog Cloud');}finally{await context.setOffline(false)}
});

test('spell resolution uses derived attacks, upcast saves, manual outcomes and no implicit spending',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Update character'}).click();
 await page.locator('#level').fill('7');await page.getByRole('button',{name:'Update advancement'}).click();
 await addSpell(page,'Fire Bolt');await addSpell(page,'Fireball');
 await page.locator('#spell-resolution summary').click();await page.locator('#resolution-spell').selectOption('Fire Bolt');
 await expect(page.locator('#resolution-hint')).toContainText('Spell attack +4');
 await expect(page.locator('#resolution-effect')).toBeDisabled();
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(0);if(a.length===2)a[1]=19;return a}});
 await page.locator('#resolution-mode').selectOption('advantage');await page.getByRole('button',{name:'Roll spell attack'}).click();
 await expect(page.locator('#resolution-result')).toContainText('natural 20, critical hit');await expect(page.locator('#resolution-result')).toContainText('1, 20 → 24');
 await page.locator('#resolution-outcome').selectOption('critical');await expect(page.locator('#resolution-expression')).toHaveText('4d10');await page.getByRole('button',{name:'Roll spell effect'}).click();
 await expect(page.locator('#resolution-result')).toContainText('1, 1, 1, 1 → 4');
 await page.locator('#resolution-mode').selectOption('disadvantage');await page.getByRole('button',{name:'Roll spell attack'}).click();await expect(page.locator('#resolution-result')).toContainText('natural 1, automatic miss');await expect(page.locator('#resolution-effect')).toBeDisabled();
 await page.locator('#resolution-outcome').selectOption('miss');await page.getByRole('button',{name:'Roll spell effect'}).click();await expect(page.locator('#resolution-result')).toContainText('(miss): 0');
 await page.locator('#resolution-spell').selectOption('Fireball');await expect(page.locator('#resolution-hint')).toContainText('Dexterity save DC 12');await expect(page.getByRole('button',{name:'Roll spell attack'})).toBeHidden();
 await page.locator('#resolution-slot').selectOption('4');await page.locator('#resolution-outcome').selectOption('succeeded');
 await expect(page.locator('#resolution-expression')).toHaveText('9d6 · halve, round down');await page.getByRole('button',{name:'Roll spell effect'}).click();
 await expect(page.locator('#resolution-result')).toContainText('→ 4 · full roll 9');
 await expect(page.locator('#slot-4')).toHaveText('1 / 1');
 await page.getByLabel('Slot for Fireball',{exact:true}).selectOption('4');await page.getByRole('button',{name:'Cast Fireball',exact:true}).click();
 await expect(page.locator('#slot-4')).toHaveText('0 / 1');
 await page.locator('#resolution-slot').selectOption('4');await page.locator('#resolution-outcome').selectOption('failed');await page.getByRole('button',{name:'Roll spell effect'}).click();
 await expect(page.locator('#resolution-result')).toContainText('→ 9');await expect(page.locator('#slot-4')).toHaveText('0 / 1');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#spell-resolution summary').click();await page.locator('#resolution-spell').selectOption('Fireball');await page.locator('#resolution-slot').selectOption('4');await page.locator('#resolution-outcome').selectOption('failed');await page.getByRole('button',{name:'Roll spell effect'}).click();await expect(page.locator('#resolution-result')).toContainText('Apply manually');await expect(page.locator('#slot-4')).toHaveText('0 / 1');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();}finally{await context.setOffline(false)}
});
test('spell effect healing and high-slot critical rolls are bounded and independent of sheet HP',async({page})=>{
 await create(page);await page.locator('#class').selectOption('cleric');await page.locator('.ability').nth(4).fill('12');await page.getByRole('button',{name:'Update character'}).click();
 await page.locator('#level').fill('17');await page.getByRole('button',{name:'Update advancement'}).click();
 await addSpell(page,'Guiding Bolt');await addSpell(page,'Cure Wounds');await addSpell(page,'Sacred Flame');
 await page.locator('#spell-resolution summary').click();await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(0);return a}});
 await page.locator('#resolution-spell').selectOption('Guiding Bolt');await page.locator('#resolution-slot').selectOption('9');await page.locator('#resolution-outcome').selectOption('critical');
 await expect(page.locator('#resolution-expression')).toHaveText('24d6');await page.getByRole('button',{name:'Roll spell effect'}).click();await expect(page.locator('#resolution-result')).toContainText('→ 24');
 await expect(page.locator('#slot-9')).toHaveText('1 / 1');
 const hp=await page.locator('#hp').textContent();
 await page.locator('#resolution-spell').selectOption('Cure Wounds');await page.locator('#resolution-slot').selectOption('2');await page.locator('#resolution-outcome').selectOption('heal');
 await expect(page.locator('#resolution-expression')).toHaveText('4d8+1');await page.getByRole('button',{name:'Roll spell effect'}).click();await expect(page.locator('#resolution-result')).toContainText('→ 5');await expect(page.locator('#hp')).toHaveText(hp);
 await page.locator('#resolution-spell').selectOption('Sacred Flame');await page.locator('#resolution-outcome').selectOption('succeeded');await page.getByRole('button',{name:'Roll spell effect'}).click();await expect(page.locator('#resolution-result')).toContainText('(succeeded): 0');
 await page.getByRole('button',{name:'Unprepare Sacred Flame',exact:true}).click();await expect(page.locator('#resolution-spell option[value="Sacred Flame"]')).toHaveCount(0);
});

test('party rest previews and downtime events are atomic across selected linked adventurers',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#class').selectOption('cleric');await page.getByRole('button',{name:'Update character'}).click();
 await addSpell(page,'Bless');await page.getByRole('button',{name:'Cast Bless',exact:true}).click();
 await page.getByRole('button',{name:'Take one damage'}).click();
 await page.locator('#feature-name').fill('Focus');await page.locator('#feature-max').fill('2');await page.locator('#feature-remaining').fill('0');await page.locator('#feature-recharge').selectOption('short_rest');await page.getByRole('button',{name:'Add feature resource'}).click();
 await page.locator('#name').fill('Ash');await page.locator('#class').selectOption('warlock');await page.getByRole('button',{name:'Save as new'}).click();
 await addSpell(page,'Hex');await page.getByRole('button',{name:'Cast Hex',exact:true}).click();await page.getByRole('button',{name:'Take one damage'}).click();
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();
 for(const id of ['1','2']){await page.locator('#party-character').selectOption(id);await page.getByRole('button',{name:'Link adventurer'}).click()}
 await page.locator('#party-custom-name').fill('Arin');await page.getByRole('button',{name:'Add guest or NPC'}).click();
 await expect(page.locator('#party-rest-recipients input')).toHaveCount(2);
 await page.locator('#session-date').fill('2026-12-29');await page.locator('#session-title').fill('Road camp');await page.getByRole('button',{name:'Add session'}).click();
 await page.locator('#encounter-name').fill('Bridge watch');await page.getByRole('button',{name:'Create encounter'}).click();await page.locator('#encounter-character').selectOption('1');await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 const snapshot=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0].encounters[0]);
 const rest=page.getByRole('button',{name:'Preview and complete party rest'});
 const session=await page.locator('#party-rest-session option').nth(1).getAttribute('value');
 await page.locator('#party-rest-session').selectOption(session);
 await page.locator('#party-rest-time').fill('Day 2, evening');
 page.once('dialog',async d=>{expect(d.message()).toContain('Mira Thorn');expect(d.message()).toContain('Ash');expect(d.message()).toContain('slots spent L1: 1 → none');await d.dismiss()});await rest.click();
 await expect(page.locator('#slot-1')).toHaveText('0 / 1');await expect(page.locator('#timeline-list')).not.toContainText('Party short rest');
 page.once('dialog',d=>d.accept());await rest.click();
 await expect(page.locator('#slot-1')).toHaveText('1 / 1');await expect(page.locator('#timeline-list')).toContainText('Party short rest');
 await page.locator('#roster').selectOption('1');await expect(page.locator('#slot-1')).toHaveText('1 / 2');await expect(page.locator('#feature-list')).toContainText('2 / 2');
 const wounded=await page.locator('#hp').textContent();expect(wounded.split(' / ')[0]).not.toBe(wounded.split(' / ')[1]);
 await page.locator('#party-rest-kind').selectOption('long');await page.getByRole('checkbox',{name:'Rest Ash',exact:true}).uncheck();
 // A whitespace-only date passes HTML required but is rejected by the rules engine.
 await page.locator('#party-rest-time').fill('   ');await rest.click();
 await expect(page.locator('#status')).toContainText('Invalid timeline event');await expect(page.locator('#hp')).toHaveText(wounded);
 await page.locator('#party-rest-time').fill('Day 3, dawn');page.once('dialog',d=>d.accept());await rest.click();
 await expect(page.locator('#slot-1')).toHaveText('2 / 2');await expect(page.locator('#hp')).toHaveText(wounded.split(' / ')[1]+' / '+wounded.split(' / ')[1]);await expect(page.locator('#timeline-list')).toContainText('Party long rest');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0].encounters[0])).toEqual(snapshot);
 await page.locator('#downtime-panel summary').click();await page.locator('#downtime-title').fill('Repair equipment');await page.locator('#downtime-time').fill('Day 3, two hours');await page.locator('#downtime-expense').fill('3 gp paid by Mira');await page.locator('#downtime-notes').fill('Repaired the cart');await page.getByRole('button',{name:'Record downtime'}).click();
 await expect(page.locator('#timeline-list')).toContainText('Downtime: Repair equipment');await expect(page.locator('#timeline-list')).toContainText('Expense (manual): 3 gp paid by Mira');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters[0].character.combat.coins)).toEqual([0,0,0,0,0]);
 await page.locator('#roster').selectOption('2');const ash=await page.locator('#hp').textContent();expect(ash.split(' / ')[0]).not.toBe(ash.split(' / ')[1]);
 await page.locator('#damage-amount').fill('999');await page.getByRole('button',{name:'Damage',exact:true}).click();await expect(page.getByRole('checkbox',{name:'Rest Ash',exact:true})).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#timeline-list')).toContainText('Repaired the cart');await expect(page.locator('#timeline-list')).toContainText('Party long rest');await expect(page.getByRole('checkbox',{name:'Rest Ash',exact:true})).toBeDisabled();await page.locator('#roster').selectOption('1');await expect(page.locator('#slot-1')).toHaveText('2 / 2');}finally{await context.setOffline(false)}
});

test('stale party-rest preview cannot overwrite another tab’s newer sheet',async({page,context})=>{
 await create(page);await page.getByRole('button',{name:'Take one damage'}).click();
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.getByRole('button',{name:'Link adventurer'}).click();
 const second=await context.newPage();await second.goto(page.url());await expect(second.locator('#hp')).toHaveText('10 / 11');
 await second.getByRole('button',{name:'Take one damage'}).click();await expect(page.locator('#recovery-panel')).toBeVisible();
 await page.locator('#party-rest-kind').selectOption('long');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview and complete party rest'}).click();
 await expect(page.locator('#status')).toContainText('changed in another tab');
 expect(await second.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters[0].character.hp)).toBe(9);
 await second.close();
});

test('replacing a collection resets unsaved rest and downtime drafts even for reused IDs',async({page})=>{
 await create(page);await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.getByRole('button',{name:'Link adventurer'}).click();
 await page.locator('#session-date').fill('2026-12-29');await page.locator('#session-title').fill('Camp');await page.getByRole('button',{name:'Add session'}).click();
 await page.locator('#party-rest-kind').selectOption('long');await page.locator('#party-rest-session').selectOption({label:'Camp · 2026-12-29'});await page.locator('#party-rest-time').fill('Day 2, evening');
 await page.locator('#downtime-panel summary').click();await page.locator('#downtime-title').fill('Old draft');
 const backup=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 backup.campaigns.campaigns[0].name='Imported road';
 page.once('dialog',d=>d.accept());await page.locator('#import-collection').setInputFiles({name:'import.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await expect(page.locator('#campaign-select option:checked')).toHaveText('Imported road');
 await expect(page.locator('#party-rest-kind')).toHaveValue('short');await expect(page.locator('#party-rest-session')).toHaveValue('');await expect(page.locator('#party-rest-time')).toHaveValue('');await expect(page.locator('#downtime-title')).toHaveValue('');
});

test('exploration estimates canonical travel distances, terrain, supplies and manual watch logs offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.getByRole('button',{name:'Link adventurer'}).click();
 await page.locator('#party-custom-name').fill('Arin');await page.getByRole('button',{name:'Add guest or NPC'}).click();
 await page.locator('#session-date').fill('2026-12-29');await page.locator('#session-title').fill('Road camp');await page.getByRole('button',{name:'Add session'}).click();
 await page.locator('#exploration-panel summary').click();
 await page.locator('#travel-terrain').selectOption('forest');await page.locator('#travel-pace').selectOption('fast');
 await expect(page.locator('#travel-preview')).toContainText('Pace exceeds terrain');await expect(page.getByRole('button',{name:'Record journey'})).toBeDisabled();
 await page.locator('#travel-road').check();await page.locator('#travel-amount').fill('2');await page.locator('.travel-size').nth(2).fill('2');
 await expect(page.locator('#travel-preview')).toContainText('2 days at fast pace: 60 miles');await expect(page.locator('#travel-preview')).toContainText('Navigation DC 15');await expect(page.locator('#travel-preview')).toContainText('4 lb food, 4 gal water');
 await page.locator('#travel-unit').selectOption('hour');await page.locator('#travel-amount').fill('10');
 await expect(page.locator('#travel-preview')).toContainText('10 hours at fast pace: 40 miles');await expect(page.locator('#travel-preview')).toContainText('Constitution saves DC 11, 12');
 await page.locator('#travel-slowed').check();await expect(page.getByRole('button',{name:'Record journey'})).toBeDisabled();await page.locator('#travel-pace').selectOption('slow');
 await expect(page.locator('#travel-preview')).toContainText('20 miles · maximum slow pace');await expect(page.locator('#travel-pace-effect')).toContainText('Advantage');
 await page.locator('#travel-watch-1').selectOption({label:'Mira Thorn'});await page.locator('#travel-watch-2').selectOption({label:'Mira Thorn'});await expect(page.locator('#travel-watch-warning')).toContainText('more than one watch');
 await page.locator('#travel-watch-2').selectOption({label:'Arin'});
 await page.locator('#travel-title').fill('Forest road');await page.locator('#travel-time').fill('Day 3, dusk');await page.locator('#travel-notes').fill('Refilled water. GM resolved two saves.');
 const character=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters[0].character);
 await page.getByRole('button',{name:'Record journey'}).click();
 await expect(page.locator('#timeline-list')).toContainText('Journey: Forest road');await expect(page.locator('#timeline-list')).toContainText('Watch 1: Mira Thorn');await expect(page.locator('#timeline-list')).toContainText('Watch 2: Arin');await expect(page.locator('#timeline-list')).toContainText('Refilled water');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters[0].character)).toEqual(character);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#timeline-list')).toContainText('10 hours at slow pace: 20 miles');await page.locator('#exploration-panel summary').click();await page.locator('#travel-terrain').selectOption('arctic');await page.locator('#travel-pace').selectOption('fast');await expect(page.locator('#travel-preview')).toContainText('Pace exceeds terrain');await page.locator('#travel-gear').check();await expect(page.locator('#travel-preview')).toContainText('30 miles');}finally{await context.setOffline(false)}
});

test('content-addressed compact catalog is cached and all four reference families remain accessible offline',async({page,context})=>{
 await create(page);await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await expect(page.locator('#offline-status')).toContainText('offline ready');
 const catalogPaths=await page.evaluate(async()=>{const all=await caches.keys();const keys=await(await caches.open(all.find(k=>k.startsWith('wayfarer-')))).keys();return keys.map(r=>new URL(r.url).pathname).filter(p=>/catalog-[a-f0-9]{20}\.json\.gz$/.test(p))});
 expect(catalogPaths).toHaveLength(1);
 await context.setOffline(true);
 try{
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await page.locator('#subclass-panel summary').click();await page.locator('#subclass-reference').selectOption('evoker');await expect(page.locator('#subclass-features')).toContainText('Overchannel');
  await page.locator('#reference-kind').selectOption('rule');await page.locator('#reference-search').fill('Concentration');await page.getByRole('button',{name:'Open reference Concentration',exact:true}).click();await expect(page.locator('#reference-body')).toContainText('Constitution save');await page.getByRole('button',{name:'Bookmark',exact:true}).click();
  await page.locator('#reference-kind').selectOption('spell');await page.locator('#reference-search').fill('Fireball');await page.getByRole('button',{name:'Open reference Fireball',exact:true}).click();await expect(page.locator('#reference-body')).toContainText('8d6 Fire damage');
  await page.locator('#weapon').selectOption({label:'Longsword'});await page.getByRole('button',{name:'Add attack'}).click();await expect(page.locator('#attack-list')).toContainText('Longsword');
 }finally{await context.setOffline(false)}
});

test('saved dice presets and tables validate, roll deterministically, and log actual outcomes without changing sheets',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#session-date').fill('2026-12-29');await page.locator('#session-title').fill('Road camp');await page.getByRole('button',{name:'Add session'}).click();
 await page.locator('#saved-roll-panel summary').click();
 await page.locator('#sides').selectOption('20');await page.locator('#count').fill('1');await page.locator('#bonus').fill('3');await page.locator('#mode').selectOption('advantage');
 await page.getByRole('button',{name:'New saved roll or table'}).click();await page.locator('#homebrew-name').fill('Scout check');await page.getByRole('button',{name:'Save homebrew'}).click();
 await expect(page.locator('#saved-roll-description')).toContainText('1d20+3 · advantage');
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(2);if(a.length===2)a[1]=18;return a}});
 await page.getByRole('button',{name:'Roll saved entry'}).click();await expect(page.locator('#saved-roll-result')).toContainText('Dice: 3, 19 · Total: 22');
 await page.locator('#saved-roll-time').fill('Day 2, dawn');await page.getByRole('button',{name:'Record last saved roll'}).click();await expect(page.locator('#timeline-list')).toContainText('Scout check');await expect(page.locator('#timeline-list')).toContainText('Total: 22');await expect(page.getByRole('button',{name:'Record last saved roll'})).toBeDisabled();
 await page.getByRole('button',{name:'New saved roll or table'}).click();await page.locator('#homebrew-name').fill('Road encounters');await page.locator('#homebrew-table').check();await page.locator('#homebrew-roll-sides').selectOption('4');
 await page.locator('#homebrew-description').fill('A\nB\nC');await page.getByRole('button',{name:'Save homebrew'}).click();await expect(page.locator('#status')).toContainText('one nonblank outcome');
 await page.locator('#homebrew-description').fill('A traveler\nAn abandoned cart\n<b>Quiet night</b>\nA distant bell');await page.getByRole('button',{name:'Save homebrew'}).click();await expect(page.locator('#saved-roll-description')).toContainText('d4 table · 4 equally likely outcomes');
 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters[0].character);
 await page.getByRole('button',{name:'Roll saved entry'}).click();await expect(page.locator('#saved-roll-result')).toContainText('Dice: 3 · Total: 3 · Outcome: <b>Quiet night</b>');await expect(page.locator('#saved-roll-result b')).toHaveCount(0);
 await page.locator('#saved-roll-time').fill('Day 2, night');await page.getByRole('button',{name:'Record last saved roll'}).click();await expect(page.locator('#timeline-list')).toContainText('Outcome: <b>Quiet night</b>');await expect(page.locator('#timeline-list b')).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).characters[0].character)).toEqual(before);
 await page.getByRole('button',{name:'Edit saved entry'}).click();await page.locator('#homebrew-description').fill('A traveler\nAn abandoned cart\nChanged row\nA distant bell');await page.getByRole('button',{name:'Update homebrew'}).click();await expect(page.locator('#timeline-list')).toContainText('Outcome: <b>Quiet night</b>');
 const backup=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));expect(backup.library.homebrew.filter(h=>h.data.kind==='roll')).toHaveLength(2);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#saved-roll-panel summary').click();await page.locator('#saved-roll-select').selectOption({label:'Road encounters'});await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(2);return a}});await page.getByRole('button',{name:'Roll saved entry'}).click();await expect(page.locator('#saved-roll-result')).toContainText('Changed row');await expect(page.locator('#timeline-list')).toContainText('Quiet night');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();}finally{await context.setOffline(false)}
});

test('complete licensed rules glossary has categories, printed provenance, navigation and portable bookmarks offline',async({page,context})=>{
 await create(page);await page.locator('#reference-kind').selectOption('rule');
 await expect(page.locator('#reference-count')).toContainText('155 results');
 await page.locator('#reference-family').selectOption('Condition');await expect(page.locator('#reference-count')).toContainText('15 results');
 await page.locator('#reference-family').selectOption('Action');await page.locator('#reference-search').fill('Dash');await page.getByRole('button',{name:'Open reference Dash',exact:true}).click();await expect(page.locator('#reference-meta')).toContainText('Action · SRD 5.2.1 p. 180');
 await page.locator('#reference-family').selectOption('');await page.locator('#reference-search').fill('Ability Check');await page.getByRole('button',{name:'Open reference Ability Check',exact:true}).click();await expect(page.locator('#reference-meta')).toContainText('SRD 5.2.1 p. 176');
 await page.getByRole('button',{name:'Related rule Proficiency',exact:true}).click();await expect(page.locator('#reference-title')).toHaveText('Proficiency');await expect(page.locator('#reference-meta')).toContainText('p. 186');await page.getByRole('button',{name:'Bookmark',exact:true}).click();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));expect(saved.library.bookmarks).toContainEqual({kind:'rule',key:'proficiency'});
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#reference-kind').selectOption('rule');await page.locator('#reference-bookmarked').check();await expect(page.locator('#reference-count')).toContainText('1 results');await page.getByRole('button',{name:'Open reference Proficiency',exact:true}).click();await expect(page.locator('#reference-source')).toHaveText('Official SRD 5.2.1 (CC BY 4.0)');await expect(page.locator('#reference-body')).toContainText('Proficiency Bonus');}finally{await context.setOffline(false)}
});

test('structured homebrew authoring and standalone library imports preserve private data and fresh IDs',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Private campaign');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.getByText('Create or edit a homebrew record',{exact:true}).click();
 const save=page.getByRole('button',{name:'Save homebrew',exact:true});
 async function record(kind,name,note){await page.locator('#homebrew-kind').selectOption(kind);await page.locator('#homebrew-name').fill(name);await page.locator('#homebrew-description').fill(note)}
 await record('spell','Cloud lantern','Original spell description');await page.locator('#homebrew-spell-detailed').check();await page.locator('#homebrew-casting-time').fill('Action');await page.locator('#homebrew-range').fill('60 feet');await page.locator('#homebrew-duration').fill('1 minute');await page.locator('#homebrew-components').fill('V, S');await save.click();
 await expect(page.locator('#reference-body')).toContainText('Casting time: Action');await expect(page.locator('#reference-body')).toContainText('Range: 60 feet');
 await record('item','Copper ward','Original item');await page.locator('#homebrew-item-detailed').check();await page.locator('#homebrew-item-category').fill('Wondrous item');await page.locator('#homebrew-attunement').check();await save.click();await expect(page.locator('#reference-body')).toContainText('Attunement: Required');
 await record('feat','Quiet step','Original feat');await page.locator('#homebrew-feat-category').selectOption('general');await page.locator('#homebrew-prerequisite').fill('Level 4+');await page.locator('#homebrew-repeatable').check();await save.click();await expect(page.locator('#reference-body')).toContainText('Prerequisite: Level 4+');await expect(page.locator('#reference-body')).toContainText('Repeatable.');
 await record('creature','Wind sprite','Original creature');await page.locator('#homebrew-ac').fill('14');await page.locator('#homebrew-hp').fill('25');await page.locator('#homebrew-creature-detailed').check();await page.locator('#homebrew-size').selectOption('Small');await page.locator('#homebrew-creature-type').fill('Elemental');await page.locator('#homebrew-speed').fill('40');await page.locator('.homebrew-ability').nth(1).fill('16');await page.getByRole('button',{name:'Add creature action'}).click();
 await page.getByLabel('Action name',{exact:true}).fill('Gust');await page.getByLabel('Action effect',{exact:true}).fill('Push the target; GM decides.');await page.getByLabel('Attack bonus (optional)',{exact:true}).fill('4');await page.getByLabel('Save ability (optional)',{exact:true}).selectOption('0');await page.getByLabel('Save DC',{exact:true}).fill('12');await page.getByLabel('Damage dice (optional)',{exact:true}).selectOption('6');await page.getByLabel('Damage count',{exact:true}).fill('2');await page.getByLabel('Damage modifier',{exact:true}).fill('1');await save.click();
 await expect(page.locator('#reference-body')).toContainText('Small Elemental · Speed 40 ft');await expect(page.locator('#reference-body')).toContainText('Strength save DC 12');
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(2);return a}});await page.getByRole('button',{name:'Roll attack Gust'}).click();await expect(page.locator('#homebrew-action-result')).toContainText('→ 7');await page.getByRole('button',{name:'Roll damage Gust'}).click();await expect(page.locator('#homebrew-action-result')).toContainText('→ 7');await page.getByRole('button',{name:'Bookmark',exact:true}).click();
 await page.getByRole('button',{name:'Edit homebrew'}).click();await expect(page.locator('#homebrew-action-list')).toContainText('Gust');await expect(page.getByLabel('Action name',{exact:true})).toHaveValue('Gust');await page.getByLabel('Action effect',{exact:true}).fill('Push the target safely.');await page.getByRole('button',{name:'Update homebrew'}).click();await expect(page.locator('#reference-body')).toContainText('Push the target safely.');
 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 await page.locator('#homebrew-portability summary').click();const downloading=page.waitForEvent('download');await page.getByRole('button',{name:'Export homebrew library'}).click();const download=await downloading;const stream=await download.createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const bundle=JSON.parse(Buffer.concat(chunks));expect(bundle.format).toBe('wayfarer-homebrew');expect(bundle.entries).toHaveLength(4);expect(bundle.bookmarked).toEqual([4]);expect(bundle.characters).toBeUndefined();expect(bundle.campaigns).toBeUndefined();
 const bad=structuredClone(bundle);bad.entries[1].id=bad.entries[0].id;
 const fileInput=page.locator('#homebrew-import');
 await fileInput.setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await expect(page.locator('#status')).toContainText('duplicate bundle ID');await expect(fileInput).toHaveValue('');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')))).toEqual(before);
 const dismissed=page.waitForEvent('dialog').then(d=>d.dismiss());await Promise.all([fileInput.setInputFiles({name:'homebrew.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle))}),dismissed]);await expect(fileInput).toHaveValue('');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')))).toEqual(before);
 const accepted=page.waitForEvent('dialog').then(d=>d.accept());await Promise.all([fileInput.setInputFiles({name:'homebrew.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle))}),accepted]);await expect(fileInput).toHaveValue('');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).library.homebrew.length)).toBe(8);
 const imported=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 expect(imported.library.homebrew.map(h=>h.id)).toEqual([1,2,3,4,5,6,7,8]);expect(imported.library.homebrew[7].data).toEqual(before.library.homebrew[3].data);expect(imported.library.bookmarks).toContainEqual({kind:'homebrew',id:8});expect(imported.characters).toEqual(before.characters);expect(imported.campaigns).toEqual(before.campaigns);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#reference-kind').selectOption('homebrew');await page.locator('#reference-search').fill('Wind sprite');await expect(page.locator('#reference-count')).toContainText('2 results');await page.getByRole('button',{name:'Open reference Wind sprite',exact:true}).last().click();await expect(page.locator('#reference-body')).toContainText('Push the target safely.');await expect(page.getByRole('button',{name:'Remove bookmark'})).toBeVisible();}finally{await context.setOffline(false)}
});

test('player dashboard keeps actions local and exports only reviewed linked-player stats and brief',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await expect(page.locator('#player-export')).toBeDisabled();
 await page.locator('#party-link').click();
 await page.locator('#prep-agenda').fill('PRIVATE-prep');await page.locator('#prep-brief').fill('<b>Meet at dawn</b>');await page.getByRole('button',{name:'Save preparation'}).click();
 await page.locator('#session-date').fill('2026-12-29');await page.locator('#session-title').fill('PRIVATE-session');await page.getByRole('button',{name:'Add session'}).click();
 await page.locator('#name').fill('PRIVATE-other');await page.getByRole('button',{name:'Save as new'}).click();await expect(page.locator('#player-export')).toBeDisabled();
 await page.locator('#roster').selectOption('1');await expect(page.locator('#player-health')).toContainText('11 / 11 HP');await expect(page.locator('#player-roster')).toHaveText('Mira Thorn · Level 1 · 11 HP');
 await expect(page.locator('#player-brief')).toHaveText('<b>Meet at dawn</b>');await expect(page.locator('#player-brief b')).toHaveCount(0);
 await page.locator('#player-damage').click();await expect(page.locator('#player-health')).toContainText('10 / 11 HP');await expect(page.locator('#hp')).toHaveText('10 / 11');
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(2);return a}});await page.locator('#player-check').selectOption('initiative');await page.locator('#player-roll').click();await expect(page.locator('#player-roll-result')).toContainText('Initiative');
 await page.locator('#weapon').selectOption({label:'Longsword'});await page.getByRole('button',{name:'Add attack'}).click();await expect(page.locator('#player-attacks')).toContainText('Longsword');await page.getByRole('button',{name:'Player attack Longsword',exact:true}).click();await expect(page.locator('#player-roll-result')).toContainText('Longsword attack (natural 3)');
 page.once('dialog',d=>d.dismiss());await page.locator('#player-long-rest').click();await expect(page.locator('#hp')).toHaveText('10 / 11');
 page.once('dialog',d=>d.accept());await page.locator('#player-short-rest').click();await expect(page.locator('#hp')).toHaveText('10 / 11');
 const before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await page.locator('#player-preview-toggle').click();const preview=JSON.parse(await page.locator('#player-preview').textContent());
 const downloading=page.waitForEvent('download');await page.locator('#player-export').click();const stream=await(await downloading).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const exported=JSON.parse(Buffer.concat(chunks));
 expect(exported).toEqual(preview);expect(exported).toEqual({format:'wayfarer-player-snapshot',version:1,campaign:'Road',brief:'<b>Meet at dawn</b>',character:{name:'Mira Thorn',class:'fighter',level:1,hp:10,max_hp:11,ac:12}});
 expect(JSON.stringify(exported)).not.toContain('PRIVATE');expect(await page.locator('#player-panel').textContent()).not.toContain('PRIVATE');expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#player-health')).toContainText('10 / 11 HP');await expect(page.locator('#player-brief')).toContainText('Meet at dawn');await page.locator('#player-heal').click();await expect(page.locator('#hp')).toHaveText('11 / 11');await page.locator('#player-damage').click();page.once('dialog',d=>d.accept());await page.locator('#player-long-rest').click();await expect(page.locator('#hp')).toHaveText('11 / 11');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()}finally{await context.setOffline(false)}
});

test('tactical maps support local text layouts, terrain painting, token footprints, copy and offline movement',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('PRIVATE-crossing');await page.locator('#map-width').fill('4');await page.locator('#map-height').fill('4');
 await page.locator('#map-layout').fill('....');await page.locator('#map-create').click();await expect(page.locator('#status')).toContainText('height');
 await page.locator('#map-file').setInputFiles({name:'crossing.txt',mimeType:'text/plain',buffer:Buffer.from('.##.\n.~~.\n.::.\n....')});
 await expect(page.locator('#map-layout')).toHaveValue('.##.\n.~~.\n.::.\n....');await page.locator('#map-create').click();await expect(page.locator('#map-summary')).toContainText('4 × 4 · 5 ft');
 await page.locator('#map-token-name').fill('Mira <b>Thorn</b>');await page.locator('#map-token-size').selectOption('2');await page.locator('#map-token-add').click();await expect(page.locator('#map-token-summary')).toContainText('Mira <b>Thorn</b>');await expect(page.locator('#map-token-summary b')).toHaveCount(0);
 await page.locator('#map-token-name').fill('Scout');await page.locator('#map-token-size').selectOption('1');await page.locator('#map-token-add').click();await expect(page.locator('#status')).toContainText('overlap');
 await page.locator('#map-canvas').focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
 await expect(page.locator('#map-x')).toHaveValue('3');await expect(page.locator('#map-y')).toHaveValue('3');await page.locator('#map-token-add').click();await expect(page.locator('#map-token-summary')).toContainText('Scout');
 await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');await page.locator('#map-token-move').click();await expect(page.locator('#map-token-summary')).toContainText('Scout (4, 4)');
 await page.locator('#map-tile').selectOption('1');await page.locator('#map-paint').click();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),map=saved.campaigns.campaigns[0].maps[0];expect(map.terrain[15]).toBe(1);expect(map.tokens[1]).toMatchObject({name:'Scout',x:3,y:3,size:1});
 await page.locator('#player-preview-toggle').click();expect(await page.locator('#player-preview').textContent()).not.toContain('PRIVATE-crossing');
 const download=page.waitForEvent('download');await page.locator('#export-campaign').click();const stream=await(await download).createReadStream();const parts=[];for await(const chunk of stream)parts.push(chunk);const bytes=Buffer.concat(parts);
 page.once('dialog',d=>d.accept());await page.locator('#import-campaign').setInputFiles({name:'private.json',mimeType:'application/json',buffer:bytes});await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns.length)).toBe(2);
 const copy=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[1].maps[0]);expect(copy.id).not.toBe(map.id);expect(copy.tokens[0].id).not.toBe(map.tokens[0].id);expect(copy.terrain).toEqual(map.terrain);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#map-panel > summary').click();await expect(page.locator('#map-summary')).toContainText('4 × 4');await page.locator('#map-token-select').selectOption(String(map.tokens[1].id));await page.locator('#map-x').fill('3');await page.locator('#map-y').fill('4');await page.locator('#map-token-move').click();await expect(page.locator('#map-token-summary')).toContainText('Scout (3, 4)');}finally{await context.setOffline(false)}
});

test('large tactical grid scrolls locally and paints actual pixels without implicit movement',async({page})=>{
 await page.setViewportSize({width:390,height:844});await create(page);await page.locator('#campaign-name').fill('Grid');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#map-panel > summary').click();
 await page.locator('#map-name').fill('Wide');await page.locator('#map-width').fill('40');await page.locator('#map-height').fill('40');
 await page.locator('#map-file').setInputFiles({name:'too-big.txt',mimeType:'text/plain',buffer:Buffer.alloc(1681,46)});await expect(page.locator('#status')).toContainText('exceeds 1680');await expect(page.locator('#map-layout')).toHaveValue('');
 await page.locator('#map-create').click();await expect(page.locator('#map-canvas')).toHaveAttribute('width','1280');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 expect(await page.locator('#map-scroll').evaluate(el=>el.scrollWidth>el.clientWidth)).toBeTruthy();
 await page.locator('#map-canvas').click({position:{x:48,y:48}});await expect(page.locator('#map-x')).toHaveValue('2');await expect(page.locator('#map-y')).toHaveValue('2');
 await page.locator('#map-tile').selectOption('2');await page.locator('#map-paint').click();
 const pixel=await page.locator('#map-canvas').evaluate(c=>Array.from(c.getContext('2d').getImageData(48,48,1,1).data));expect(pixel).toEqual([75,137,159,255]);
 await page.locator('#map-token-name').fill('Object');await page.locator('#map-token-color').selectOption('object');await page.locator('#map-token-add').click();await expect(page.locator('#map-token-summary')).toContainText('Object (2, 2)');
 await page.locator('#map-x').fill('41');await page.locator('#map-token-move').click();await expect(page.locator('#status')).toContainText('Choose a square inside');await expect(page.locator('#map-token-summary')).toContainText('Object (2, 2)');
 await page.locator('#map-token-remove').click();await expect(page.locator('#map-token-summary')).toHaveText('No tokens placed.');
 page.once('dialog',d=>d.dismiss());await page.locator('#map-delete').click();await expect(page.locator('#map-summary')).toContainText('Wide');
 page.once('dialog',d=>d.accept());await page.locator('#map-delete').click();await expect(page.locator('#map-content')).toBeHidden();
});

test('DM map links initiative and measures distance; player view cannot reveal hidden terrain or unshared tokens',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('PRIVATE-encounter');await page.locator('#encounter-add-form button').click();
 await page.locator('#participant-name').fill('Hero');await page.locator('#participant-initiative').fill('20');await page.locator('#participant-form button[type=submit]').click();
 await page.locator('#participant-name').fill('PRIVATE-monster');await page.locator('#participant-initiative').fill('10');await page.locator('#participant-form button[type=submit]').click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('PRIVATE-map');await page.locator('#map-width').fill('4');await page.locator('#map-height').fill('4');await page.locator('#map-create').click();
 await page.locator('#map-encounter').selectOption({label:'PRIVATE-encounter'});await page.locator('#map-link-encounter').click();
 await page.locator('#map-token-name').fill('Hero');await page.locator('#map-token-size').selectOption('2');await page.locator('#map-token-add').click();await page.locator('#map-participant').selectOption({label:'Hero'});await page.locator('#map-link-token').click();await page.locator('#map-share-token').click();
 await page.locator('#map-measure-start').click();await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');await expect(page.locator('#map-distance')).toContainText('15 ft');
 await page.locator('#map-token-name').fill('PRIVATE-monster');await page.locator('#map-token-size').selectOption('1');await page.locator('#map-token-add').click();await page.locator('#map-participant').selectOption({label:'PRIVATE-monster'});await page.locator('#map-link-token').click();
 await page.locator('#encounter-start').click();await expect(page.locator('#map-initiative')).toContainText('Hero');await page.locator('#encounter-next').click();await expect(page.locator('#map-initiative')).toContainText('PRIVATE-monster');
 await page.locator('#map-player-preview summary').click();await expect(page.locator('#map-player-summary')).toContainText('Hero');await expect(page.locator('#map-player-preview')).not.toContainText('PRIVATE');
 await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-fog-hide').click();await expect(page.locator('#map-player-summary')).toHaveText('No visible tokens.');
 expect(await page.locator('#map-player-canvas').evaluate(c=>Array.from(c.getContext('2d').getImageData(48,48,1,1).data))).toEqual([35,42,38,255]);
 const downloading=page.waitForEvent('download');await page.locator('#map-player-download').click();const stream=await(await downloading).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const snapshot=JSON.parse(Buffer.concat(chunks));expect(snapshot).toEqual({format:'wayfarer-player-map',version:1,width:4,height:4,feet:5,terrain:[0,0,0,0,0,4,0,0,0,0,0,0,0,0,0,0],tokens:[]});
 page.once('dialog',d=>d.accept());await page.locator('#map-fog-all').click();await expect(page.locator('#map-fog-status')).toContainText('16 concealed');
 page.once('dialog',d=>d.accept());await page.locator('#map-reveal-all').click();await expect(page.locator('#map-player-summary')).toContainText('Hero');await expect(page.locator('#map-player-preview')).not.toContainText('PRIVATE');
 await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-fog-hide').click();
 const c=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));expect(c.campaigns.campaigns[0].maps[0].tokens[0].participant).toBe(c.campaigns.campaigns[0].encounters[0].participants[0].id);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#map-panel > summary').click();await page.locator('#map-player-preview summary').click();await expect(page.locator('#map-player-summary')).toHaveText('No visible tokens.');await expect(page.locator('#map-initiative')).toContainText('PRIVATE-monster');}finally{await context.setOffline(false)}
});

test('touch workspaces focus player and DM tools without altering the ledger and retain preference offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Lantern Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.locator('#prep-agenda').fill('PRIVATE-agenda');await page.locator('#prep-brief').fill('Meet at dawn');await page.getByRole('button',{name:'Save preparation'}).click();
 await page.locator('#campaign-name').fill('Second Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#campaign-select').selectOption({label:'Lantern Road'});
 const raw=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 const all=page.getByRole('button',{name:'All tools',exact:true}),player=page.getByRole('button',{name:'Player tools',exact:true}),dm=page.getByRole('button',{name:'DM tools',exact:true});
 await expect(all).toHaveAttribute('aria-pressed','true');await player.focus();await page.keyboard.press('Enter');await expect(player).toHaveAttribute('aria-pressed','true');await expect(player).toBeFocused();
 await expect(page.locator('#offline-status')).toBeVisible();
 await expect(page.locator('#workspace-description')).toContainText('local layout');
 await expect(page.locator('#player-panel')).toBeVisible();await expect(page.locator('#sheet-panel')).toBeVisible();await expect(page.locator('#spells-panel')).toBeVisible();await expect(page.locator('#builder')).toBeHidden();await expect(page.locator('#campaigns')).toBeHidden();await expect(page.locator('#compendium')).toBeHidden();await expect(page.locator('#backup-panel')).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await expect(page.locator('#history')).toBeHidden();await expect(page.locator('#saved-roll-panel')).toBeHidden();await expect(page.locator('.skip-link')).toHaveAttribute('href','#player-panel');
 await expect(page.locator('#prep-agenda')).toBeHidden();await expect(page.locator('#player-brief')).toHaveText('Meet at dawn');await expect(page.locator('#player-campaign-choice')).toHaveValue('1');
 await page.locator('#player-campaign-choice').selectOption({label:'Second Road'});await expect(page.locator('#player-campaign')).toHaveText('Second Road');await page.locator('#player-campaign-choice').selectOption({label:'Lantern Road'});await expect(page.locator('#player-brief')).toHaveText('Meet at dawn');
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(raw);
 expect(await player.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
 await dm.click();await expect(dm).toHaveAttribute('aria-pressed','true');await expect(page.locator('#campaigns')).toBeVisible();await expect(page.locator('#dice-panel')).toBeVisible();await expect(page.locator('#player-panel')).toBeHidden();await expect(page.locator('#sheet-panel')).toBeHidden();
 await page.getByRole('link',{name:'DM map',exact:true}).click();await expect(page.locator('#map-panel')).toHaveAttribute('open','');await expect(page.locator('#map-panel')).toBeInViewport();await page.getByRole('link',{name:'DM journal',exact:true}).click();await expect(page.locator('#session-heading')).toBeInViewport();
 for(const width of [390,768,1280]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()}
 await player.click();await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(player).toHaveAttribute('aria-pressed','true');await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#campaigns')).toBeHidden();await expect(page.locator('#player-brief')).toHaveText('Meet at dawn');
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(raw);
 await all.click();await expect(page.locator('#builder')).toBeVisible();await expect(page.locator('#campaigns')).toBeVisible();
 }finally{await context.setOffline(false)}
});
test('workspace focus never hides saved-data recovery',async({page})=>{
 await create(page);await page.getByRole('button',{name:'Player tools',exact:true}).click();
 await page.evaluate(()=>localStorage.setItem('wayfarer:collection:v1','not valid JSON'));await page.reload();
 await expect(page.getByRole('button',{name:'Player tools',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#recovery-panel')).toBeVisible();await expect(page.locator('#export-raw')).toBeVisible();
 await page.getByRole('button',{name:'DM tools',exact:true}).click();await expect(page.locator('#recovery-panel')).toBeVisible();expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe('not valid JSON');
});

test('offline status retries a dropped real service worker handshake',async({page,context})=>{
 await page.addInitScript(()=>{
  const original=ServiceWorker.prototype.postMessage;
  let calls=0;
  ServiceWorker.prototype.postMessage=function(message,...args){
   if(message==='wayfarer-version'&&++calls===1)return;
   return original.call(this,message,...args);
  };
  window.__probeCalls=()=>calls;
 });
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 expect(await page.evaluate(()=>window.__probeCalls())).toBeGreaterThanOrEqual(2);
 await context.setOffline(true);try{await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});}finally{await context.setOffline(false)}
});

test('Reedwater sample supports an offline two-session tabletop rehearsal and independent campaign copy',async({page,context})=>{
 await page.setViewportSize({width:768,height:900});await create(page);
 const existing=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await expect(page.locator('#offline-status')).toContainText('offline ready');
 await context.setOffline(true);
 try{
  await page.getByRole('button',{name:'DM tools',exact:true}).click();await page.locator('#sample-campaign-panel > summary').click();
  page.once('dialog',async d=>{expect(d.message()).toContain('The Ferry at Reedwater');await d.dismiss()});
  await page.getByRole('button',{name:'Load Reedwater sample'}).click();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')))).toEqual(existing);
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Load Reedwater sample'}).click();
  await expect(page.locator('#campaign-select')).toHaveValue('1');await expect(page.locator('#party-list')).toContainText('Sable Reed');await expect(page.locator('#party-list')).toContainText('Neri Vale');
  await expect(page.locator('#prep-agenda')).toHaveValue(/Tovin opened the sluice/);await expect(page.locator('#session-list')).toContainText('Plan · The broken mooring');
  await page.locator('#roster').selectOption({label:'Sable Reed · fighter'});await page.getByRole('button',{name:'Player tools',exact:true}).click();
  await expect(page.locator('#player-brief')).toContainText('Bera is waiting at Lantern Dock');await expect(page.locator('#player-panel')).not.toContainText('Tovin opened');
  await expect(page.locator('#player-health')).toContainText('11 / 11 HP');await page.locator('#player-damage').click();await page.locator('#player-damage').click();await expect(page.locator('#player-health')).toContainText('9 / 11 HP');
  await page.getByRole('button',{name:'DM tools',exact:true}).click();
  await page.getByRole('link',{name:'DM map',exact:true}).click();await page.locator('#map-player-preview > summary').click();await expect(page.locator('#map-player-summary')).toContainText('Sable');await expect(page.locator('#map-player-summary')).not.toContainText('Wolf');
  await page.locator('#encounter-start').click();await expect(page.locator('#map-initiative')).toContainText('Sable Reed');await page.locator('#encounter-next').click();await expect(page.locator('#map-initiative')).toContainText('Cornered wolf');
  await page.locator('#map-token-select').selectOption({label:'Wolf'});await page.locator('#map-x').fill('7');await page.locator('#map-y').fill('4');await page.locator('#map-fog-reveal').click();await page.locator('#map-share-token').click();await expect(page.locator('#map-player-summary')).toContainText('Wolf (7, 4)');
  await page.locator('#map-x').fill('8');await page.locator('#map-fog-reveal').click();await page.locator('#map-token-move').click();await expect(page.locator('#map-player-summary')).toContainText('Wolf (8, 4)');
  const wolf=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Cornered wolf',exact:true})});
  await wolf.getByText('Monster actions · Wolf',{exact:true}).click();
  await page.evaluate(()=>{crypto.getRandomValues=function(values){values.fill(5);return values}});
  await page.getByRole('button',{name:'Roll attack Bite Cornered wolf',exact:true}).click();await expect(page.locator('#monster-roll-result')).toContainText('Cornered wolf · Bite attack:');await expect(page.locator('#monster-roll-result')).toContainText('10');
  await wolf.locator('details[data-health] > summary').click();await page.getByRole('spinbutton',{name:'HP adjustment for Cornered wolf',exact:true}).fill('3');await page.getByRole('button',{name:'Damage Cornered wolf',exact:true}).click();await expect(wolf).toContainText('8 / 11 HP');
  await page.locator('#encounter-outcome').fill('The wolf fled across the reeds; the party secured the crossing.');await page.getByRole('button',{name:'Finish encounter',exact:true}).click();
  await page.locator('#timeline-session').selectOption({label:'2027-01-03 · Plan · The broken mooring'});await page.locator('#timeline-title').fill('Crossing secured');await page.locator('#timeline-time').fill('Day 1, noon');await page.locator('#timeline-quest').selectOption({label:'Pass Silt Gate safely'});await page.locator('#timeline-encounter').selectOption({label:'Silt Gate watch'});await page.locator('#timeline-notes').fill('The wolf escaped. The ferry crew helped secure the line.');await page.getByRole('button',{name:'Add event',exact:true}).click();await expect(page.locator('#timeline-list')).toContainText('Crossing secured');
  await page.getByRole('checkbox',{name:'Choose and resolve a safe passage',exact:true}).check();
  await page.getByRole('button',{name:'Edit quest Pass Silt Gate safely',exact:true}).click();await page.locator('#quest-status').selectOption('completed');await page.locator('#quest-save').click();
  await expect(page.locator('#reward-list')).toBeEmpty();
  await page.locator('#reward-title').fill('Safe crossing');await page.locator('#reward-xp').fill('50');page.once('dialog',async d=>{expect(d.message()).toContain('Sable Reed: 25 XP');await d.accept()});await page.getByRole('button',{name:'Preview and grant reward'}).click();await expect(page.locator('#reward-list')).toContainText('Safe crossing · Granted');
  await page.locator('#party-rest-kind').selectOption('long');await page.locator('#party-rest-session').selectOption({label:'Plan · The broken mooring · 2027-01-03'});await page.locator('#party-rest-time').fill('Day 1, dusk');page.once('dialog',d=>d.accept());await page.locator('#party-rest-preview').click();await expect(page.locator('#timeline-list')).toContainText('Party long rest');
  // Session two: rescue and a settlement recorded as player choices, not scripted automatic effects.
  await page.locator('#timeline-session').selectOption({label:'2027-01-10 · Plan · The evening bell'});await page.locator('#timeline-title').fill('Nella returned home');await page.locator('#timeline-time').fill('Day 2, dusk');await page.locator('#timeline-quest').selectOption({label:'Bring the ferry keeper home'});await page.locator('#timeline-encounter').selectOption('');await page.locator('#timeline-notes').fill('Tovin admitted the mistake and Nella accepted his help repairing the ferry.');await page.getByRole('button',{name:'Add event',exact:true}).click();
  for(const label of ['Speak with Bera','Investigate the broken mooring','Reach the bell house','Bring Nella home'])await page.getByRole('checkbox',{name:label,exact:true}).check();
  await page.getByRole('button',{name:'Edit quest Bring the ferry keeper home',exact:true}).click();await page.locator('#quest-status').selectOption('completed');await page.locator('#quest-save').click();
  await page.locator('#reward-title').fill('Rescue reward');await page.locator('#reward-xp').fill('0');await page.locator('#reward-coin-3').fill('12');for(const input of await page.locator('#reward-recipients input').all())await input.check();page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview and grant reward'}).click();await expect(page.locator('#reward-list')).toContainText('Rescue reward · Granted');
  await expect(page.locator('#timeline-list')).toContainText('Nella returned home');
  await page.getByRole('button',{name:'Player tools',exact:true}).click();await expect(page.locator('#player-health')).toContainText('11 / 11 HP');await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#player-health')).toContainText('11 / 11 HP');
  const played=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  expect(played.characters[0]).toEqual(existing.characters[0]);expect(played.characters.slice(1).map(e=>e.character.progression.experience)).toEqual([25,25]);expect(played.characters.slice(1).map(e=>e.character.combat.coins[3])).toEqual([6,6]);
  expect(played.campaigns.campaigns[0].encounters[0].participants.find(p=>p.name==='Cornered wolf').hp).toBe(8);
  await page.getByRole('button',{name:'DM tools',exact:true}).click();const downloading=page.waitForEvent('download');await page.locator('#export-campaign').click();const stream=await(await downloading).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);
  page.once('dialog',d=>d.accept());await page.locator('#import-campaign').setInputFiles({name:'reedwater-played.json',mimeType:'application/json',buffer:Buffer.concat(chunks)});
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns.length)).toBe(2);
  const copied=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  expect(copied.campaigns.campaigns[0]).toEqual(played.campaigns.campaigns[0]);expect(copied.campaigns.campaigns[1].maps[0].id).not.toBe(played.campaigns.campaigns[0].maps[0].id);
  expect(copied.campaigns.campaigns[1].maps[0].tokens[0].participant).not.toBe(played.campaigns.campaigns[0].maps[0].tokens[0].participant);
  expect(copied.characters[0]).toEqual(existing.characters[0]);expect(copied.characters).toHaveLength(5);
 }finally{await context.setOffline(false)}
});

test('campaign library archives and reopens full adventures and preserves independent offline backups',async({page,context})=>{
 await create(page);
 await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await context.setOffline(true);try{
  await page.locator('#campaign-name').fill('Another road');await page.getByRole('button',{name:'Create campaign',exact:true}).click();
  await page.locator('#sample-campaign-panel summary').click();page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  const before=await read(),adventure=before.campaigns.campaigns[1];
  await page.getByRole('button',{name:'Archive campaign',exact:true}).click();
  await expect(page.locator('#campaign-filter')).toHaveValue('archived');
  await expect(page.locator('#campaign-select')).toHaveValue(String(adventure.id));
  await expect(page.locator('#campaign-library-count')).toHaveText('1 active · 1 archived');
  expect((await read()).campaigns.campaigns[1]).toEqual({...adventure,archived:true});
  expect((await read()).characters).toEqual(before.characters);
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');
  await expect(page.locator('#campaign-filter')).toHaveValue('active');
  await expect(page.locator('#campaign-select')).toHaveValue(String(before.campaigns.campaigns[0].id));
  await page.locator('#campaign-filter').selectOption('archived');await expect(page.locator('#campaign-select')).toHaveValue(String(adventure.id));
  await expect(page.locator('#campaign-notes')).toHaveValue(adventure.notes);
  const downloading=page.waitForEvent('download');await page.locator('#export-campaign').click();const stream=await(await downloading).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  page.once('dialog',d=>d.accept());await page.locator('#import-campaign').setInputFiles({name:'archive.json',mimeType:'application/json',buffer:Buffer.concat(chunks)});
  await expect(page.locator('#campaign-library-count')).toHaveText('1 active · 2 archived');
  const copied=await read(),copy=copied.campaigns.campaigns[2];
  expect(copy.archived).toBe(true);expect(copy.id).not.toBe(adventure.id);expect(copy.maps[0].id).not.toBe(adventure.maps[0].id);
  await page.getByRole('button',{name:'Reopen campaign',exact:true}).click();
  await expect(page.locator('#campaign-filter')).toHaveValue('active');
  await expect(page.locator('#campaign-select')).toHaveValue(String(copy.id));
  const reopened=await read();expect(reopened.campaigns.campaigns[1]).toEqual({...adventure,archived:true});expect(reopened.campaigns.campaigns[2].archived).toBeUndefined();
  await page.locator('#campaign-filter').selectOption('all');
  await expect(page.locator('#campaign-select option')).toHaveCount(3);
  await page.locator('#campaign-select').selectOption(String(adventure.id));await page.getByRole('button',{name:'Reopen campaign',exact:true}).click();
  expect((await read()).campaigns.campaigns[1]).toEqual(adventure);
  expect((await read()).campaigns.campaigns[0]).toEqual(before.campaigns.campaigns[0]);
  // An empty Active library still has a usable archive and player brief chooser.
  for(const id of [before.campaigns.campaigns[0].id,adventure.id,copy.id]){
   await page.locator('#campaign-filter').selectOption('all');await page.locator('#campaign-select').selectOption(String(id));await page.getByRole('button',{name:'Archive campaign',exact:true}).click();
  }
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');
  await expect(page.locator('#campaign-library-count')).toHaveText('0 active · 3 archived');
  await expect(page.locator('#campaign-select')).toBeDisabled();await expect(page.locator('#campaign-body')).toBeHidden();
  await page.locator('#player-campaign-choice').selectOption(String(adventure.id));
  await expect(page.locator('#player-campaign')).toHaveText(adventure.name+' (archived)');
  await expect(page.locator('#campaign-filter')).toHaveValue('all');
 }finally{await context.setOffline(false)}
});

test('private campaign dashboard finds duplicate records across archives and jumps by exact identity offline',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await expect(page.locator('#campaign-record-search')).toBeVisible();
 await context.setOffline(true);try{
  await page.locator('#sample-campaign-panel summary').click();
  for(let i=0;i<2;i++){page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();}
  await page.locator('#campaign-edit-name').fill('Winter crossing');await page.getByRole('button',{name:'Save campaign notes',exact:true}).click();
  await page.getByRole('button',{name:'Archive campaign',exact:true}).click();
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  const before=await read(),[active,archived]=before.campaigns.campaigns;
  await page.locator('#campaign-filter').selectOption('active');const search=page.locator('#campaign-record-search');
  await search.fill('BERA KNOT');
  await expect(page.getByRole('button',{name:'NPC · Bera Knot · The Ferry at Reedwater',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'NPC · Bera Knot · Winter crossing (archived)',exact:true})).toHaveCount(0);
  await page.locator('#campaign-filter').selectOption('all');
  await expect(page.locator('#campaign-dashboard-summary')).toContainText('2 campaigns · 6 NPCs · 4 quests · 4 sessions · 2 encounters');
  await page.setViewportSize({width:320,height:780});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  const larger=await page.addStyleTag({content:':root{font-family:monospace;font-size:18px}'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await larger.evaluate(el=>el.remove());await page.setViewportSize({width:900,height:850});
  await page.getByRole('button',{name:'NPC · Bera Knot · Winter crossing (archived)',exact:true}).click();
  await expect(page.locator('#campaign-select')).toHaveValue(String(archived.id));
  await expect(page.locator('#campaign-record-npc-'+archived.npcs[0].id)).toBeFocused();
  await page.locator('#npc-search').fill('no matching NPC');
  await page.getByRole('button',{name:'NPC · Bera Knot · Winter crossing (archived)',exact:true}).click();
  await expect(page.locator('#npc-search')).toHaveValue('');
  await search.fill('silt gate');
  await page.getByRole('button',{name:'Encounter · Silt Gate watch · The Ferry at Reedwater',exact:true}).click();
  await expect(page.locator('#campaign-select')).toHaveValue(String(active.id));
  await expect(page.locator('#encounter-select')).toHaveValue(String(active.encounters[0].id));
  await expect(page.locator('#encounter-select')).toBeFocused();
  await page.locator('#quest-filter').selectOption('completed');
  await page.getByRole('button',{name:'Quest · Pass Silt Gate safely · The Ferry at Reedwater',exact:true}).click();
  await expect(page.locator('#quest-filter')).toHaveValue('');
  await expect(page.locator('#campaign-record-quest-'+active.quests[1].id)).toBeFocused();
  await page.getByRole('button',{name:'World · Silt Gate · The Ferry at Reedwater',exact:true}).click();
  await expect(page.locator('#campaign-record-world-'+active.world[1].id)).toBeFocused();
  await search.fill('broken mooring');await page.getByRole('button',{name:'Session · Plan · The broken mooring · The Ferry at Reedwater',exact:true}).click();
  await expect(page.locator('#campaign-record-session-'+active.sessions[0].id)).toBeFocused();
  await search.fill('unfindable record');await expect(page.locator('#campaign-search-count')).toHaveText('0 matches');
  await search.fill('Bera');await page.getByRole('button',{name:'Player tools',exact:true}).click();await expect(search).toBeHidden();
  expect(await read()).toEqual(before);
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');
  await page.getByRole('button',{name:'DM tools',exact:true}).click();await expect(search).toHaveValue('');
  expect(await read()).toEqual(before);
 }finally{await context.setOffline(false)}
});

test('private session planner orders scenes, estimates pacing, links encounters and survives offline',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await context.setOffline(true);try{
  await page.locator('#sample-campaign-panel summary').click();page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  // Generic authoring checks begin with blank plans. Delete the authored
  // cards through the actual UI; the route sample has its own regression.
  for(const label of ['Route A · Repair the rope','Route B · Borrow the skiff','Route C · Wait on high ground']){
   page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete scene '+label,exact:true}).click();
  }
  await page.locator('#planner-session').selectOption({label:'2027-01-10 · Plan · The evening bell'});
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete scene Finale · The village decides',exact:true}).click();
  await page.locator('#planner-session').selectOption({label:'2027-01-03 · Plan · The broken mooring'});
  const before=await read(),c=before.campaigns.campaigns[0],enc=c.encounters[0],session=c.sessions[0];
  await expect(page.locator('#planner-session')).toBeVisible();
  const add=async(title,minutes,link='')=>{await page.locator('#scene-title').fill(title);await page.locator('#scene-minutes').fill(String(minutes));await page.locator('#scene-encounter').selectOption(link);await page.locator('#scene-save').click()};
  await add('Meet the keeper',15);await add('Negotiate the crossing',45,String(enc.id));
  await expect(page.locator('#planner-duration')).toHaveText('2 scenes · 60 min planned · 60 min remaining');
  await page.getByRole('button',{name:'Move Negotiate the crossing earlier',exact:true}).click();
  await expect(page.locator('#scene-list article').first()).toContainText('Negotiate the crossing');
  await expect(page.getByRole('button',{name:'Move Negotiate the crossing earlier',exact:true})).toBeDisabled();
  await page.getByRole('checkbox',{name:'Complete Negotiate the crossing',exact:true}).check();
  await expect(page.locator('#planner-duration')).toHaveText('2 scenes · 60 min planned · 15 min remaining');
  await page.getByRole('button',{name:'Edit scene Negotiate the crossing',exact:true}).click();await page.locator('#scene-minutes').fill('30');await page.locator('#scene-save').click();
  await expect(page.locator('#planner-duration')).toHaveText('2 scenes · 45 min planned · 15 min remaining');
  await page.getByRole('button',{name:'Open linked encounter Silt Gate watch',exact:true}).click();await expect(page.locator('#encounter-select')).toHaveValue(String(enc.id));
  await page.locator('#planner-session').selectOption(String(c.sessions[1].id));await expect(page.locator('#planner-duration')).toHaveText('0 scenes · 0 min planned · 0 min remaining');
  await add('Evening recap',10);await page.locator('#planner-session').selectOption(String(session.id));
  await expect(page.locator('#planner-duration')).toHaveText('2 scenes · 45 min planned · 15 min remaining');
  const saved=await read();expect(saved.characters).toEqual(before.characters);expect(saved.campaigns.campaigns[0].encounters).toEqual(c.encounters);expect(saved.campaigns.campaigns[0].sessions[0].events).toEqual(session.events);
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#planner-duration')).toHaveText('2 scenes · 45 min planned · 15 min remaining');
  const download=page.waitForEvent('download');await page.locator('#export-campaign').click();const stream=await(await download).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  page.once('dialog',d=>d.accept());await page.locator('#import-campaign').setInputFiles({name:'scene-plan.json',mimeType:'application/json',buffer:Buffer.concat(chunks)});
  await expect(page.locator('#planner-duration')).toHaveText('2 scenes · 45 min planned · 15 min remaining');
  const copied=await read(),copy=copied.campaigns.campaigns[1];expect(copy.sessions[0].scenes[0].id).not.toBe(saved.campaigns.campaigns[0].sessions[0].scenes[0].id);expect(copy.sessions[0].scenes[0].profile.encounter).toBe(copy.encounters[0].id);
  page.once('dialog',d=>d.accept());await page.locator('#encounter-delete').click();await expect(page.getByRole('button',{name:'Open linked encounter Silt Gate watch',exact:true})).toHaveCount(0);
  expect((await read()).campaigns.campaigns[1].sessions[0].scenes[0].profile.encounter).toBeNull();
  expect((await read()).campaigns.campaigns[0]).toEqual(saved.campaigns.campaigns[0]);
  page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete scene Meet the keeper',exact:true}).click();await expect(page.locator('#planner-duration')).toHaveText('1 scene · 30 min planned · 0 min remaining');
 }finally{await context.setOffline(false)}
});

test('private session handouts normalize local PNG, preview and explicitly share only player content offline',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await page.locator('#sample-campaign-panel summary').click();page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();
 await expect(page.locator('#handout-session')).toBeVisible();
 await context.setOffline(true);try{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==','base64');
  await page.locator('#handout-title').fill('Lantern sketch');await page.locator('#handout-body').fill('Look for a lantern mark.');await page.locator('#handout-notes').fill('DM-only secret about Nella');
  await page.locator('#handout-image').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('<svg></svg>')});await expect(page.locator('#handout-image-status')).toContainText('Choose a PNG');
  await page.locator('#handout-image').setInputFiles({name:'lantern.png',mimeType:'image/png',buffer:png});await expect(page.locator('#handout-image-status')).toContainText('1 × 1 PNG');
  await page.locator('#handout-save').click();await expect(page.locator('#handout-list')).toContainText('Draft');
  await page.getByRole('button',{name:'Preview handout Lantern sketch',exact:true}).click();
  await expect(page.locator('#handout-preview')).toContainText('Look for a lantern mark.');await expect(page.locator('#handout-preview')).not.toContainText('DM-only');
  await expect.poll(()=>page.locator('#handout-preview img').evaluate(img=>img.naturalWidth)).toBe(1);
  await expect(page.getByRole('button',{name:'Show shared handout Lantern sketch',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Share handout Lantern sketch',exact:true}).click();await expect(page.locator('#handout-list')).toContainText('Shared');
  await page.getByRole('button',{name:'Player tools',exact:true}).click();await page.getByRole('button',{name:'Show shared handout Lantern sketch',exact:true}).click();
  await expect(page.locator('#player-handout-preview')).toContainText('Look for a lantern mark.');await expect(page.locator('#player-handout-preview')).not.toContainText('DM-only');
  const downloading=page.waitForEvent('download');await page.locator('#player-handout-preview').getByRole('button',{name:'Download player handout',exact:true}).click();const stream=await(await downloading).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  const exported=JSON.parse(Buffer.concat(chunks).toString());expect(Object.keys(exported).sort()).toEqual(['body','format','png','title','version']);expect(exported.title).toBe('Lantern sketch');expect(exported.body).toBe('Look for a lantern mark.');
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');
  await page.getByRole('button',{name:'Show shared handout Lantern sketch',exact:true}).click();await expect(page.locator('#player-handout-preview')).toContainText('Look for a lantern mark.');
  await page.getByRole('button',{name:'DM tools',exact:true}).click();await page.getByRole('button',{name:'Edit handout Lantern sketch',exact:true}).click();
  await page.locator('#handout-body').fill('A revised mark.');await page.locator('#handout-save').click();await expect(page.locator('#handout-list')).toContainText('Draft');await page.getByRole('button',{name:'Player tools',exact:true}).click();await expect(page.getByRole('button',{name:'Show shared handout Lantern sketch',exact:true})).toHaveCount(0);
 }finally{await context.setOffline(false)}
});

test('private DM screen pins notes licensed rules and dice shortcuts without exposing roll or note content',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await page.locator('#sample-campaign-panel summary').click();page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();
 await expect(page.locator('#dm-screen')).toBeVisible();
 await page.locator('#dm-screen details summary').first().click();
 await context.setOffline(true);try{
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  await page.locator('#dm-note-title').fill('Hidden door');await page.locator('#dm-note-body').fill('DM-only: the door is under the bridge.');await page.getByRole('button',{name:'Pin private note',exact:true}).click();
  await page.locator('#dm-rule-key').selectOption('ability-check');await page.getByRole('button',{name:'Pin rule',exact:true}).click();
  await page.locator('#dm-roll-title').fill('Secret trap check');await page.locator('#dm-roll-sides').selectOption('20');await page.locator('#dm-roll-count').fill('1');await page.locator('#dm-roll-bonus').fill('2');await page.getByRole('button',{name:'Pin dice shortcut',exact:true}).click();
  await expect(page.locator('#dm-pin-count')).toHaveText('3 / 12 pinned');
  await page.getByRole('button',{name:'Move Secret trap check earlier',exact:true}).click();
  await page.getByRole('button',{name:'Move Secret trap check earlier',exact:true}).click();
  await expect(page.locator('#dm-pin-list article').first()).toContainText('Secret trap check');
  await expect(page.getByRole('button',{name:'Move Secret trap check earlier',exact:true})).toBeDisabled();
  const before=await read();
  await page.evaluate(()=>{crypto.getRandomValues=array=>{array.fill(4);return array}});
  await page.getByRole('button',{name:'Roll private Secret trap check',exact:true}).click();
  await expect(page.locator('#dm-pin-roll-result')).toHaveText('Secret trap check: 5 → 7');await expect(page.locator('#history')).not.toContainText('Secret trap check');
  expect(await read()).toEqual(before);
  await page.getByRole('button',{name:'Player tools',exact:true}).click();await expect(page.locator('#dm-screen')).toBeHidden();await expect(page.locator('#player-preview')).not.toContainText('DM-only');
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');
  await page.getByRole('button',{name:'DM tools',exact:true}).click();await expect(page.locator('#dm-pin-count')).toHaveText('3 / 12 pinned');
  await expect(page.locator('#dm-pin-list article').first()).toContainText('Secret trap check');
  await expect(page.locator('#dm-pin-roll-result')).not.toContainText('5 → 7');
  await page.getByText('Ability Check · SRD 5.2.1 p. 176',{exact:true}).click();await expect(page.locator('#dm-pin-list')).toContainText('An ability check is a D20 Test');
  const d=page.waitForEvent('download');await page.locator('#export-campaign').click();const stream=await(await d).createReadStream(),parts=[];for await(const chunk of stream)parts.push(chunk);
  page.once('dialog',dialog=>dialog.accept());await page.locator('#import-campaign').setInputFiles({name:'screen.json',mimeType:'application/json',buffer:Buffer.concat(parts)});
  await expect(page.locator('#dm-pin-count')).toHaveText('3 / 12 pinned');
  await page.getByRole('button',{name:'Unpin Hidden door',exact:true}).click();await expect(page.locator('#dm-pin-count')).toHaveText('2 / 12 pinned');
  await page.locator('#reference-kind').selectOption('rule');await page.locator('#reference-search').fill('Dash');await page.getByRole('button',{name:'Open reference Dash',exact:true}).click();
  await page.getByRole('button',{name:'Pin to DM screen',exact:true}).click();await expect(page.locator('#dm-pin-count')).toHaveText('3 / 12 pinned');
  await expect(page.getByRole('button',{name:'Pin to DM screen',exact:true})).toBeDisabled();
  await expect(page.locator('#dm-pin-list')).toContainText('Dash');

  expect((await read()).campaigns.campaigns[0]).toEqual(before.campaigns.campaigns[0]);
 }finally{await context.setOffline(false)}
});

test('player journals keep character notes separate and acknowledge only the current public recap offline',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await page.locator('#sample-campaign-panel summary').click();page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();
 await expect(page.locator('#recap-session')).toBeVisible();
 await context.setOffline(true);try{
  await page.locator('#public-recap').fill('We reached Lantern Dock.');await page.getByRole('button',{name:'Publish player recap',exact:true}).click();
  await expect(page.locator('#recap-status')).toHaveText('Published revision 1');
  await page.getByRole('button',{name:'Player tools',exact:true}).click();
  await expect(page.locator('#player-journal-session')).toBeDisabled();
  await page.locator('#roster').selectOption({label:'Sable Reed · fighter'});
  await expect(page.locator('#player-recap-text')).toHaveText('We reached Lantern Dock.');
  await expect(page.locator('#player-journal-session')).not.toContainText('broken mooring');
  await expect(page.locator('#player-journal-form')).toBeVisible();
  await page.locator('#player-journal-notes').fill('Sable saw a lantern.');await page.getByRole('button',{name:'Save my journal',exact:true}).click();
  await page.getByRole('button',{name:'Acknowledge recap',exact:true}).click();
  await expect(page.locator('#player-recap-status')).toHaveText('Revision 1 · acknowledged');
  await page.locator('#roster').selectOption({label:'Neri Vale · cleric'});await expect(page.locator('#player-journal-notes')).toHaveValue('');
  await expect(page.locator('#player-recap-status')).toHaveText('Revision 1 · acknowledgment needed');
  await page.locator('#player-journal-notes').fill('Neri heard the bell.');await page.getByRole('button',{name:'Save my journal',exact:true}).click();
  await page.locator('#roster').selectOption({label:'Sable Reed · fighter'});await expect(page.locator('#player-journal-notes')).toHaveValue('Sable saw a lantern.');
  await expect(page.locator('#player-recap-status')).toHaveText('Revision 1 · acknowledged');
  await page.getByRole('button',{name:'DM tools',exact:true}).click();await page.locator('#public-recap').fill('We reached the gate.');await page.getByRole('button',{name:'Publish player recap',exact:true}).click();
  await expect(page.locator('#recap-status')).toHaveText('Published revision 2');
  await page.getByRole('button',{name:'Player tools',exact:true}).click();await expect(page.locator('#player-recap-text')).toHaveText('We reached the gate.');await expect(page.locator('#player-recap-status')).toHaveText('Revision 2 · acknowledgment needed');
  await page.getByRole('button',{name:'Acknowledge recap',exact:true}).click();await expect(page.locator('#player-recap-status')).toHaveText('Revision 2 · acknowledged');
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#player-journal-notes')).toHaveValue('Sable saw a lantern.');
  await expect(page.locator('#player-panel')).not.toContainText('Tovin opened');
  await expect(page.locator('#player-panel')).not.toContainText('Neri heard the bell.');
  await expect(page.locator('#player-recap-status')).toHaveText('Revision 2 · acknowledged');
  await page.locator('#player-journal-session').selectOption({index:1});await expect(page.locator('#player-journal-notes')).toHaveValue('');await expect(page.locator('#player-recap-status')).toHaveText('No public recap');
  await expect(page.getByRole('button',{name:'Acknowledge recap',exact:true})).toBeDisabled();
  const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  await page.getByRole('button',{name:'DM tools',exact:true}).click();const d=page.waitForEvent('download');await page.locator('#export-campaign').click();const stream=await(await d).createReadStream(),parts=[];for await(const chunk of stream)parts.push(chunk);
  page.once('dialog',d=>d.accept());await page.locator('#import-campaign').setInputFiles({name:'journal.json',mimeType:'application/json',buffer:Buffer.concat(parts)});
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns.length)).toBe(2);
  const copy=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  expect(copy.campaigns.campaigns[0]).toEqual(before.campaigns.campaigns[0]);expect(copy.campaigns.campaigns[1].sessions[0].journals[0].member).not.toBe(before.campaigns.campaigns[0].sessions[0].journals[0].member);
  const copySable=copy.campaigns.campaigns[1].party.find(m=>m.name==='Sable Reed').character_id;
  await page.locator('#roster').selectOption(String(copySable));await page.getByRole('button',{name:'Player tools',exact:true}).click();
  await expect(page.locator('#player-journal-notes')).toHaveValue('Sable saw a lantern.');
  await expect(page.locator('#player-recap-status')).toHaveText('Revision 2 · acknowledged');
 }finally{await context.setOffline(false)}
});

test('player sheet layout reorders and collapses cards accessibly and restores preferences offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 const before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 const originalParent=await page.locator('#sheet-panel').evaluate(el=>el.parentElement.parentElement.id);
 await page.getByRole('button',{name:'Player tools',exact:true}).click();
 const custom=page.locator('#player-custom-sheet');await expect(custom).toBeVisible();
 const order=()=>custom.locator('article').evaluateAll(cards=>cards.map(c=>c.id));
 await expect.poll(order).toEqual(['sheet-panel','equipment-panel','attacks-panel','spells-panel','coins-panel','dice-panel']);
 await page.locator('#sheet-layout-settings summary').click();
 const settings=page.locator('#sheet-layout-list');
 const earlier=settings.getByRole('button',{name:'Move Spellbook earlier',exact:true});await earlier.focus();await page.keyboard.press('Enter');
 await expect(earlier).toBeFocused();await expect.poll(order).toEqual(['sheet-panel','equipment-panel','spells-panel','attacks-panel','coins-panel','dice-panel']);
 await settings.getByRole('button',{name:'Collapse Character sheet',exact:true}).click();
 await expect(page.locator('#sheet-panel #sheet-name')).toBeHidden();await expect(custom.getByRole('button',{name:'Expand Character sheet',exact:true})).toHaveAttribute('aria-expanded','false');
 await expect(page.locator('#player-health')).toBeVisible();await expect(page.locator('#offline-status')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});await context.setOffline(true);try{
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');
  await expect.poll(order).toEqual(['sheet-panel','equipment-panel','spells-panel','attacks-panel','coins-panel','dice-panel']);
  await expect(page.locator('#sheet-panel #sheet-name')).toBeHidden();await custom.getByRole('button',{name:'Expand Character sheet',exact:true}).click();await expect(page.locator('#sheet-panel #sheet-name')).toBeVisible();
  await page.getByRole('button',{name:'All tools',exact:true}).click();await expect(custom).toBeHidden();
  expect(await page.locator('#sheet-panel').evaluate(el=>el.parentElement.parentElement.id)).toBe(originalParent);
  await page.getByRole('button',{name:'Player tools',exact:true}).click();await expect.poll(order).toEqual(['sheet-panel','equipment-panel','spells-panel','attacks-panel','coins-panel','dice-panel']);
  if(!(await page.locator('#sheet-layout-settings').evaluate(d=>d.open)))await page.locator('#sheet-layout-settings summary').click();
  await page.getByRole('button',{name:'Reset sheet layout',exact:true}).click();
  await expect.poll(order).toEqual(['sheet-panel','equipment-panel','attacks-panel','spells-panel','coins-panel','dice-panel']);
  expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
  // An unavailable preference store must not damage the ledger or hide cards.
  await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='wayfarer:sheet-layout:v1')throw new DOMException('Full','QuotaExceededError');return original.call(this,key,value)}});
  await settings.getByRole('button',{name:'Move Spellbook earlier',exact:true}).click();await expect(page.locator('#sheet-layout-status')).toContainText('storage is unavailable');
  await expect.poll(order).toEqual(['sheet-panel','equipment-panel','spells-panel','attacks-panel','coins-panel','dice-panel']);
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect.poll(order).toEqual(['sheet-panel','equipment-panel','attacks-panel','spells-panel','coins-panel','dice-panel']);
  await page.evaluate(()=>localStorage.setItem('wayfarer:sheet-layout:v1','invalid JSON'));await page.reload();
  await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect.poll(order).toEqual(['sheet-panel','equipment-panel','attacks-panel','spells-panel','coins-panel','dice-panel']);
  expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);

 }finally{await context.setOffline(false)}
});

test('character biography and normalized portrait persist independently offline without changing mechanics',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await expect(page.locator('#biography-panel')).toBeVisible();await page.locator('#biography-panel summary').click();
 await context.setOffline(true);try{
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
  const before=await read();
  await page.locator('#bio-personality').fill('Curious');await page.locator('#bio-ideals').fill('Keep promises');await page.locator('#bio-bonds').fill('Ferry crew');await page.locator('#bio-flaws').fill('Too trusting');await page.locator('#bio-backstory').fill('Grew up by the river.\nNow an adventurer.');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==','base64');
  await page.locator('#bio-image').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:png});await expect(page.locator('#bio-image-status')).toContainText('1 × 1 PNG');
  await page.getByRole('button',{name:'Save biography',exact:true}).click();await expect(page.locator('#bio-portrait')).toBeVisible();await expect.poll(()=>page.locator('#bio-portrait').evaluate(img=>img.naturalWidth)).toBe(1);
  const saved=await read(),bio=saved.characters[0].character.biography;
  expect(bio.personality).toBe('Curious');expect(bio.backstory).toContain('Now an adventurer.');
  const {biography,...mechanics}=saved.characters[0].character;expect(mechanics).toEqual(before.characters[0].character);
  await page.locator('#duplicate').click();const duplicated=await read();expect(duplicated.characters[1].character.biography).toEqual(bio);
  await page.getByRole('button',{name:'Remove portrait',exact:true}).click();await page.locator('#bio-backstory').fill('Different adventurer.');await page.getByRole('button',{name:'Save biography',exact:true}).click();
  await page.locator('#roster').selectOption(String(before.characters[0].id));await expect(page.locator('#bio-portrait')).toBeVisible();await expect(page.locator('#bio-backstory')).toHaveValue(bio.backstory);
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');if(!(await page.locator('#biography-panel').evaluate(d=>d.open)))await page.locator('#biography-panel summary').click();
  await expect(page.locator('#bio-bonds')).toHaveValue('Ferry crew');await expect(page.locator('#bio-portrait')).toBeVisible();await expect(page.locator('#hp')).toHaveText('11 / 11');
 }finally{await context.setOffline(false)}
});

test('guided advancement feats preview Alert and repeatable Skilled choices without double-counting proficiency',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await page.locator('#level').fill('12');await page.getByRole('button',{name:'Update advancement'}).click();
 const prior=await page.locator('#initiative').textContent();const feat=page.getByRole('button',{name:'Preview feat decision'});
 await page.locator('#feat-kind').selectOption('alert');
 page.once('dialog',async d=>{expect(d.message()).toContain('Initiative');await d.dismiss()});await feat.click();await expect(page.locator('#initiative')).toHaveText(prior);
 page.once('dialog',d=>d.accept());await feat.click();await expect(page.locator('#initiative')).toHaveText('+6');
 await feat.click();await expect(page.locator('#status')).toContainText('Alert is not repeatable');
 await page.locator('#feat-kind').selectOption('skilled');for(const id of ['feat-skill-a','feat-skill-b','feat-skill-c'])await page.locator('#'+id).selectOption('0');
 await feat.click();await expect(page.locator('#status')).toContainText('three different known skills');
 await page.locator('#feat-skill-b').selectOption('2');await page.locator('#feat-skill-c').selectOption('5');
 page.once('dialog',async d=>{expect(d.message()).toContain('Acrobatics');expect(d.message()).toContain('Arcana');await d.accept()});await feat.click();
 for(const i of [0,2,5]){await expect(page.locator('.skill[data-index="'+i+'"]')).toBeChecked();await expect(page.locator('.skill[data-index="'+i+'"]')).toBeDisabled();}
 await page.locator('#feat-kind').selectOption('savage_attacker');page.once('dialog',d=>d.accept());await feat.click();
 await expect(page.locator('#feat-decisions')).toContainText('Savage Attacker');
 await context.setOffline(true);try{
  await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('.skill[data-index="0"]')).toBeChecked();
  for(let i=0;i<2;i++){page.once('dialog',d=>d.accept());await page.locator('#feat-undo').click();}
  await expect(page.locator('.skill[data-index="0"]')).not.toBeChecked();await expect(page.locator('#initiative')).toHaveText('+6');
  page.once('dialog',d=>d.accept());await page.locator('#feat-undo').click();await expect(page.locator('#initiative')).toHaveText(prior);
 }finally{await context.setOffline(false)}
});

test('multiclass separates Pact capacity from ordinary slots and keeps other pool manual offline',async({page,context})=>{
 await create(page);await page.locator('#class').selectOption('warlock');await page.locator('.ability').nth(3).fill('13');await page.locator('.ability').nth(5).fill('15');await page.getByRole('button',{name:'Update character'}).click();
 await page.locator('#level').fill('3');await page.getByRole('button',{name:'Update advancement'}).click();await addSpell(page,'Hex');
 await page.locator('#level').fill('5');await page.locator('#multiclass-panel summary').click();await page.locator('.additional-class[data-class="wizard"]').fill('2');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview class allocation'}).click();
 await expect(page.locator('#casting-summary')).toContainText('Multiclass capacity: ordinary L1 × 3; Pact Magic L2 × 2.');
 await expect(page.locator('#casting-summary')).toContainText('Pact Magic pool tracked for starting-class spells; other pool and secondary spells manual.');
 await expect(page.locator('#slot-1')).toHaveCount(0);await expect(page.locator('#slot-2')).toHaveText('2 / 2');
 await page.getByRole('button',{name:'Cast Hex',exact:true}).click();await expect(page.locator('#slot-2')).toHaveText('1 / 2');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#slot-2')).toHaveText('1 / 2');await page.locator('#pact-recovery').click();await expect(page.locator('#slot-2')).toHaveText('2 / 2');await expect(page.locator('#casting-summary')).toContainText('ordinary L1 × 3; Pact Magic L2 × 2');}finally{await context.setOffline(false)}
});

test('guided Fighter charges use class levels and partial short-rest recovery offline',async({page,context})=>{
 await create(page);
 const select=page.locator('#fighter-feature'),add=page.locator('#fighter-feature-add'),list=page.locator('#feature-list');
 await expect(select.locator('option[value="action_surge"]')).toBeDisabled();await expect(select.locator('option[value="indomitable"]')).toBeDisabled();
 await select.selectOption('second_wind');await add.click();await expect(list).toContainText('Second Wind · 2 / 2 uses');await expect(list).toContainText('One use on short rest; full on long rest');
 await page.getByRole('button',{name:'Spend use Second Wind'}).click();await page.getByRole('button',{name:'Spend use Second Wind'}).click();await expect(list).toContainText('0 / 2 uses');await expect(add).toBeDisabled();
 await page.getByRole('button',{name:'Complete short rest'}).click();await expect(list).toContainText('1 / 2 uses');await expect(page.locator('#hp')).toHaveText('11 / 11');
 await page.locator('#level').fill('4');page.once('dialog',async d=>{expect(d.message()).toContain('Second Wind charges 1/2 → 2/3');await d.accept()});await page.locator('#progression-preview').click();await expect(list).toContainText('Second Wind · 2 / 3 uses');
 await select.selectOption('action_surge');await add.click();await expect(list).toContainText('Action Surge · 1 / 1 uses');await page.getByRole('button',{name:'Spend use Action Surge'}).click();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
 await page.reload();await expect(list).toContainText('Second Wind · 2 / 3 uses');await expect(list).toContainText('Action Surge · 0 / 1 uses');
 await page.getByRole('button',{name:'Complete short rest'}).click();await expect(list).toContainText('Second Wind · 3 / 3 uses');await expect(list).toContainText('Action Surge · 1 / 1 uses');
 await page.locator('#level').fill('1');await page.getByRole('button',{name:'Update advancement'}).click();await expect(page.locator('#status')).toContainText('guided Fighter resource');await expect(list).toContainText('Second Wind · 3 / 3 uses');
 }finally{await context.setOffline(false)}
});

test('DM action economy is explicitly tracked, reversible, offline and encounter-local',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const name of ['Mira','Rowan']){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill('10');await page.getByRole('button',{name:'Add participant'}).click();}
 const panel=page.locator('details[data-economy]').first();await panel.locator('summary').click();
 await page.getByRole('checkbox',{name:'Action spent for Mira',exact:true}).check();await page.getByRole('checkbox',{name:'Reaction spent for Mira'}).check();
 await page.getByRole('spinbutton',{name:'Movement allowance (ft) for Mira'}).fill('35');await page.getByRole('spinbutton',{name:'Movement used (ft) for Mira'}).fill('20');
 await page.getByRole('button',{name:'Apply economy Mira'}).click();await expect(panel.locator('summary')).toContainText('Action spent, Bonus action ready, Reaction spent · 15 ft left');await expect(page.locator('details[data-economy]').nth(1).locator('summary')).toContainText('not tracked');
 await page.getByRole('spinbutton',{name:'Movement used (ft) for Mira'}).fill('36');await page.getByRole('button',{name:'Apply economy Mira'}).click();await expect(page.locator('#status')).toContainText('Invalid');await expect(panel.locator('summary')).toContainText('15 ft left');
 await page.getByRole('button',{name:'Undo last combat edit'}).click();await expect(panel.locator('summary')).toContainText('not tracked');
 await page.getByRole('button',{name:'Redo last combat edit'}).click();await expect(panel.locator('summary')).toContainText('15 ft left');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(panel.locator('summary')).toContainText('15 ft left');await panel.locator('summary').click();await page.getByRole('button',{name:'Reset economy Mira'}).click();await expect(panel.locator('summary')).toContainText('Action ready, Bonus action ready, Reaction ready · 35 ft left');await page.getByRole('button',{name:'Clear economy Mira'}).click();await expect(panel.locator('summary')).toContainText('not tracked');}finally{await context.setOffline(false)}
});

test('typed damage preview uses ordered defenses and applies explicitly to the chosen target offline',async({page,context})=>{
 await create(page);const player=page.locator('#typed-damage-player details');await player.locator('summary').click();
 const control=(role,name)=>player.getByRole(role,{name:name+' for Mira Thorn',exact:true});
 await control('combobox','Damage type').selectOption('fire');await control('spinbutton','Adjusted base damage').fill('23');
 await control('checkbox','Resistance').check();await control('checkbox','Vulnerability').check();
 const apply=control('button','Apply typed damage');await expect(apply).toBeDisabled();await control('button','Preview typed damage').click();
 await expect(player.getByRole('status')).toContainText('23 fire damage → 22');await expect(page.locator('#hp')).toHaveText('11 / 11');
 await control('checkbox','Immunity').check();await expect(apply).toBeDisabled();await control('button','Preview typed damage').click();await expect(player.getByRole('status')).toContainText('→ 0');await apply.click();await expect(page.locator('#hp')).toHaveText('11 / 11');
 await control('spinbutton','Adjusted base damage').fill('10000');await control('checkbox','Vulnerability').check();await control('button','Preview typed damage').click();await expect(player.getByRole('status')).toContainText('20000');await expect(apply).toBeDisabled();
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#participant-name').fill('Rowan');await page.getByRole('button',{name:'Add participant'}).click();
 const health=page.locator('details[data-health]').first();await health.locator('summary').first().click();const dm=health.locator('details[data-typed-damage]');await dm.locator('summary').click();
 const d=(role,name)=>dm.getByRole(role,{name:name+' for Rowan',exact:true});
 await d('combobox','Damage type').selectOption('cold');await d('spinbutton','Adjusted base damage').fill('5');await d('checkbox','Resistance').check();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await d('button','Preview typed damage').click();await expect(dm.getByRole('status')).toContainText('5 cold damage → 2');await expect(page.locator('#encounter-roster')).toContainText('10 / 10 HP');await d('button','Apply typed damage').click();await expect(page.locator('#encounter-roster')).toContainText('8 / 10 HP');await expect(page.locator('#hp')).toHaveText('11 / 11');await page.getByRole('button',{name:'Undo last combat edit'}).click();await expect(page.locator('#encounter-roster')).toContainText('10 / 10 HP');}finally{await context.setOffline(false)}
});

test('scaled spell rays remain independent and expanded saving throws work offline',async({page,context})=>{
 await create(page);await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Update character'}).click();
 await page.locator('#level').fill('7');await page.getByRole('button',{name:'Update advancement'}).click();await addSpell(page,'Scorching Ray');await addSpell(page,'Thunderwave');await addSpell(page,'Chill Touch');
 await page.locator('#spell-resolution summary').click();await page.locator('#resolution-spell').selectOption('Scorching Ray');await page.locator('#resolution-slot').selectOption('4');
 await expect(page.locator('#resolution-expression')).toContainText('5 total; resolve each separately');await page.locator('#resolution-outcome').selectOption('critical');
 await expect(page.locator('#resolution-expression')).toContainText('4d6');await page.evaluate(()=>{crypto.getRandomValues=a=>{a.fill(0);return a}});await page.getByRole('button',{name:'Roll spell effect'}).click();
 await expect(page.locator('#resolution-result')).toContainText('one beam');await expect(page.locator('#resolution-result')).toContainText('→ 4');await expect(page.locator('#slot-4')).toHaveText('1 / 1');
 await page.locator('#resolution-spell').selectOption('Thunderwave');await page.locator('#resolution-slot').selectOption('4');await page.locator('#resolution-outcome').selectOption('succeeded');
 await expect(page.locator('#resolution-expression')).toHaveText('5d8 · halve, round down');await page.getByRole('button',{name:'Roll spell effect'}).click();await expect(page.locator('#resolution-result')).toContainText('→ 2 · full roll 5');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#spell-resolution summary').click();await page.locator('#resolution-spell').selectOption('Chill Touch');await page.locator('#resolution-outcome').selectOption('hit');await expect(page.locator('#resolution-expression')).toHaveText('2d10');await expect(page.locator('#slot-4')).toHaveText('1 / 1');}finally{await context.setOffline(false)}
 await page.locator('#class').selectOption('warlock');await page.getByRole('button',{name:'Update character'}).click();
 await page.locator('#level').fill('11');await page.getByRole('button',{name:'Update advancement'}).click();await addSpell(page,'Eldritch Blast');
 await page.locator('#resolution-spell').selectOption('Eldritch Blast');await expect(page.locator('#resolution-expression')).toContainText('3 total; resolve each separately');
 await page.locator('#resolution-outcome').selectOption('critical');await expect(page.locator('#resolution-expression')).toContainText('2d10');await expect(page.locator('#slot-5')).toHaveText('3 / 3');
});

test('spell effects track caster and targets, explicit expiry, concentration and offline edits',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const name of ['Mira','Rowan','Priya']){await page.locator('#participant-name').fill(name);await page.getByRole('button',{name:'Add participant'}).click();}
 await page.locator('#spell-effects-panel summary').click();const effects=page.locator('#spell-effects');
 await effects.getByRole('textbox',{name:'Effect name'}).fill('Lantern ward');await effects.getByRole('combobox',{name:'Effect source'}).selectOption({label:'Mira'});await effects.getByRole('spinbutton',{name:'Effect remaining rounds'}).fill('2');
 await effects.getByRole('checkbox',{name:'Concentration effect'}).check();await effects.getByRole('checkbox',{name:'Effect target Rowan'}).check();await effects.getByRole('checkbox',{name:'Effect target Priya'}).check();await effects.getByRole('button',{name:'Save spell effect'}).click();
 await expect(effects).toContainText('Lantern ward · Active · 2 rounds · Concentration');await expect(effects).toContainText('Source: Mira · Targets: Rowan, Priya');
 await page.getByRole('button',{name:'Start / reset initiative'}).click();await page.getByRole('button',{name:'Next turn'}).click();await expect(effects).toContainText('2 rounds');
 await effects.getByRole('button',{name:'Advance spell effects one round'}).click();await expect(effects).toContainText('1 round');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#spell-effects-panel summary').click();await expect(effects).toContainText('1 round');await effects.getByRole('button',{name:'Advance spell effects one round'}).click();await expect(effects).toContainText('Lantern ward · Ended');await expect(effects.getByRole('button',{name:'Resume effect Lantern ward'})).toBeDisabled();await effects.getByRole('button',{name:'Edit effect Lantern ward'}).click();await effects.getByRole('spinbutton',{name:'Effect remaining rounds'}).fill('5');await effects.getByRole('checkbox',{name:'Effect active'}).check();await effects.getByRole('button',{name:'Save spell effect'}).click();await expect(effects).toContainText('Active · 5 rounds');await effects.getByRole('button',{name:'End effect Lantern ward'}).click();await expect(effects).toContainText('Ended');}finally{await context.setOffline(false)}
});

test('companion directory loads creature baseline, links owner, preserves snapshot HP and detaches offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 await page.locator('#campaign-name').fill('Road');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#party-custom-name').fill('Mira');await page.locator('#party-custom-form button').click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#companion-panel summary').click();const directory=page.locator('#companion-directory');
 await expect(page.locator('#companion-creature-options option[value="Wolf"]')).toHaveCount(1);
 await directory.getByRole('textbox',{name:'Companion name',exact:true}).fill('Lantern wolf');await directory.getByRole('combobox',{name:'Companion owner'}).selectOption({label:'Mira'});
 await directory.getByRole('checkbox',{name:'Summoned creature'}).check();await directory.getByLabel('Companion SRD creature',{exact:true}).fill('Wolf');
 await directory.getByRole('button',{name:'Use companion creature stats'}).click();await expect(directory.getByRole('spinbutton',{name:'Companion maximum HP'})).toHaveValue('11');
 await directory.getByRole('button',{name:'Save companion'}).click();await expect(directory).toContainText('Lantern wolf · Summon · Mira');await expect(directory).toContainText('AC 12 · 11 HP · Initiative +2 · SRD Wolf');
 await directory.getByRole('button',{name:'Add companion to encounter Lantern wolf'}).click();await expect(page.locator('#encounter-roster')).toContainText('11 / 11 HP · Summon snapshot · Linked Lantern wolf');await expect(directory.getByRole('button',{name:'Add companion to encounter Lantern wolf'})).toBeDisabled();
 await page.getByRole('spinbutton',{name:'HP adjustment for Lantern wolf'}).fill('3');await page.getByRole('button',{name:'Damage Lantern wolf',exact:true}).click();await expect(page.locator('#encounter-roster')).toContainText('8 / 11 HP');
 await directory.getByRole('button',{name:'Edit companion Lantern wolf'}).click();await directory.getByRole('spinbutton',{name:'Companion maximum HP'}).fill('14');await directory.getByRole('button',{name:'Save companion'}).click();await expect(directory).toContainText('14 HP');await expect(page.locator('#encounter-roster')).toContainText('8 / 11 HP');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#companion-panel summary').click();await expect(directory).toContainText('Summon · Mira');await page.getByRole('button',{name:'Remove from party Mira'}).click();await expect(directory).toContainText('Summon · Unassigned');page.once('dialog',d=>d.accept());await directory.getByRole('button',{name:'Remove companion Lantern wolf'}).click();await expect(directory).not.toContainText('Lantern wolf');await expect(page.locator('#encounter-roster')).toContainText('8 / 11 HP');await expect(page.locator('#encounter-roster')).not.toContainText('Linked Lantern wolf');}finally{await context.setOffline(false)}
});

test('named modifiers affect derived checks and remove cleanly offline without altering base scores',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 const baseline={ac:Number(await page.locator('#ac').textContent()),init:Number(await page.locator('#initiative').textContent()),passive:Number(await page.locator('#passive').textContent()),hp:await page.locator('#hp').textContent()};
 const baseScores=await page.locator('.ability').evaluateAll(es=>es.map(e=>e.value));
 await page.locator('#temporary-modifiers-panel summary').click();const panel=page.locator('#temporary-modifiers');
 const add=async(source,target,bonus,index)=>{await panel.getByRole('textbox',{name:'Modifier source'}).fill(source);await panel.getByRole('combobox',{name:'Modifier target'}).selectOption(target);if(index!==undefined)await panel.getByRole('combobox',{name:'Modifier ability or skill'}).selectOption(String(index));await panel.getByRole('spinbutton',{name:'Modifier bonus'}).fill(String(bonus));await panel.getByRole('button',{name:'Add modifier'}).click()};
 await add('Ward','armor_class',2);await expect(page.locator('#ac')).toHaveText(String(baseline.ac+2));await expect(panel).toContainText('Ward · Armor class +2');
 await add('Fatigue','initiative',-1);await expect(page.locator('#initiative')).toHaveText('+'+String(baseline.init-1));
 await add('Focus','skill',3,11);await expect(page.locator('#passive')).toHaveText(String(baseline.passive+3));await expect(page.locator('#hp')).toHaveText(baseline.hp);
 await page.locator('#quick-roll').selectOption('skill:11');await page.evaluate(()=>{crypto.getRandomValues=a=>{a.fill(0);return a}});await page.locator('#quick-roll-button').click();await expect(page.locator('#quick-result')).toContainText('→ '+String(baseline.passive-6));
 expect(await page.locator('.ability').evaluateAll(es=>es.map(e=>e.value))).toEqual(baseScores);
 await add('ward','armor_class',1);await expect(page.locator('#status')).toContainText('Invalid or duplicate temporary modifier');await expect(page.locator('#ac')).toHaveText(String(baseline.ac+2));
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await page.locator('#temporary-modifiers-panel summary').click();await expect(panel).toContainText('Focus · Skill check · Perception +3');await panel.getByRole('button',{name:'Remove modifier Ward Armor class'}).click();await expect(page.locator('#ac')).toHaveText(String(baseline.ac));await panel.getByRole('button',{name:'Remove modifier Focus Skill check · Perception'}).click();await expect(page.locator('#passive')).toHaveText(String(baseline.passive));}finally{await context.setOffline(false)}
});

test('nested inventory containers separate carried and stored weight offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 const add=page.locator('#item-save'),summary=page.locator('#inventory-summary'),list=page.locator('#inventory');
 async function item(name,qty,weight,bag,parent=''){
  await page.locator('#item').fill(name);await page.locator('#quantity').fill(String(qty));await page.locator('#item-weight').fill(weight);
  if(bag)await page.locator('#item-container').check();
  if(parent)await page.locator('#item-parent').selectOption({label:parent});
  await add.click();await expect(list).toContainText(name+' × '+qty);
 }
 await item('Backpack',1,'2',true);
 await item('Pouch',1,'1',true,'Backpack');
 await item('Coin',10,'0.05',false,'Pouch');
 await item('Note',1,'',false,'Backpack');
 await expect(summary).toContainText('3.5 lb known · 1 units unknown');
 await expect(list).toContainText('In Backpack');await expect(list).toContainText('In Pouch');
 await page.getByRole('button',{name:'Edit Backpack',exact:true}).click();await page.locator('#item-stored').check();await add.click();
 await expect(summary).toContainText('Carried 0 lb known · 0 units unknown');await expect(summary).toContainText('Stored 3.5 lb known, 1 units unknown');
 await page.getByRole('button',{name:'Remove Backpack',exact:true}).click();await expect(page.locator('#status')).toContainText('Unknown containing item');await expect(list).toContainText('Backpack');
 await page.getByRole('button',{name:'Edit Backpack',exact:true}).click();await page.locator('#item-parent').selectOption({label:'Pouch'});await expect(page.locator('#item-stored')).toBeDisabled();await add.click();await expect(page.locator('#status')).toContainText('cycle or depth exceeded');await page.locator('#item-cancel').click();
 await page.getByRole('button',{name:'Edit Coin',exact:true}).click();await page.locator('#item-parent').selectOption('');await add.click();
 await expect(summary).toContainText('Carried 0.5 lb known');await expect(summary).toContainText('Stored 3 lb known, 1 units unknown');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);
 await page.reload();await expect(summary).toContainText('Stored 3 lb known, 1 units unknown');
 await expect(list).toContainText('In Backpack');await page.getByRole('button',{name:'Edit Backpack',exact:true}).click();await page.locator('#item-stored').uncheck();await add.click();await expect(summary).toContainText('3.5 lb known · 1 units unknown');await expect(summary).not.toContainText('Stored');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('magic item references and individual charges remain manual offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 const list=page.locator('#inventory'),add=page.locator('#item-save'),max=page.locator('#item-charge-max'),remaining=page.locator('#item-charge-remaining');
 const hp=await page.locator('#hp').textContent(),ac=await page.locator('#ac').textContent();
 await page.locator('#equipment-catalog summary').click();
 await page.locator('#gear-category').selectOption('Magic item');
 await expect(page.locator('#gear-select option')).toHaveCount(14);
 async function copy(name){
  await page.locator('#gear-search').fill(name);await page.locator('#gear-select').selectOption({label:name+' · Magic item'});await page.locator('#gear-copy').click();
 }
 await copy('Wand of Web');await expect(page.locator('#gear-description')).toContainText('Spellcaster');
 await expect(page.locator('#gear-description')).toContainText('SRD 5.2.1 p. 251');
 await expect(page.locator('#gear-description')).toContainText('1d6 + 1 at dawn');
 await expect(max).toHaveValue('7');await expect(remaining).toHaveValue('');
 await add.click();await expect(page.locator('#status')).toContainText('Enter both charge maximum');await expect(list).toBeEmpty();
 await remaining.fill('1');await add.click();
 const web=list.locator('li').filter({hasText:'Wand of Web'});
 await expect(web).toContainText('Charges 1 / 7');
 await expect(web.getByRole('button',{name:'Spend charge Wand of Web'})).toBeDisabled();
 await web.getByRole('button',{name:'Attune Wand of Web',exact:true}).click();await web.getByRole('button',{name:'Spend charge Wand of Web'}).click();
 await expect(web).toContainText('Charges 0 / 7');await expect(web.getByRole('button',{name:'Spend charge Wand of Web'})).toBeDisabled();
 await web.getByRole('button',{name:'Restore charge Wand of Web'}).click();await expect(web).toContainText('Charges 1 / 7');
 await copy('Wand of Magic Detection');await remaining.fill('3');await add.click();
 await copy('Wand of Magic Detection');await remaining.fill('1');await add.click();
 const wands=list.locator('li').filter({hasText:'Wand of Magic Detection'});
 await expect(wands).toHaveCount(2);await expect(wands.nth(0).getByRole('button',{name:/Restore charge/})).toBeDisabled();
 await wands.nth(1).getByRole('button',{name:/Spend charge/}).click();
 await expect(wands.nth(0)).toContainText('Charges 3 / 3');await expect(wands.nth(1)).toContainText('Charges 0 / 3');
 await expect(page.locator('#hp')).toHaveText(hp);await expect(page.locator('#ac')).toHaveText(ac);
 await page.getByRole('button',{name:'Rest',exact:true}).click();await expect(wands.nth(1)).toContainText('Charges 0 / 3');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);
 await page.reload();await expect(wands.nth(1)).toContainText('Charges 0 / 3');
 await wands.nth(1).getByRole('button',{name:/Edit Wand of Magic Detection/}).click();await expect(max).toHaveValue('3');await expect(remaining).toHaveValue('0');
 await remaining.fill('4');await add.click();await expect(page.locator('#status')).toContainText('Invalid individual item charges');await expect(wands.nth(1)).toContainText('Charges 0 / 3');
 await max.fill('');await remaining.fill('');await add.click();await expect(wands.nth(1)).not.toContainText('Charges');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('encounter what-if comparisons and copied original homebrew stat references work offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.getByText('Create or edit a homebrew record').click();
 await page.locator('#homebrew-kind').selectOption('creature');await page.locator('#homebrew-name').fill('Clockwork Hound');await page.locator('#homebrew-description').fill('Secret gate <b>clue</b>.');
 await page.locator('#homebrew-ac').fill('13');await page.locator('#homebrew-hp').fill('15');await page.locator('#homebrew-creature-detailed').check();await page.locator('#homebrew-size').selectOption('Medium');await page.locator('#homebrew-creature-type').fill('Construct');await page.locator('#homebrew-speed').fill('35');await page.getByRole('button',{name:'Add creature action'}).click();
 await page.getByLabel('Action name',{exact:true}).fill('Bite');await page.getByLabel('Action effect',{exact:true}).fill('Target is marked.');await page.getByLabel('Attack bonus (optional)',{exact:true}).fill('5');await page.getByRole('button',{name:'Save homebrew'}).click();
 await page.locator('#campaign-name').fill('Gate watch');await page.getByRole('button',{name:'Create campaign'}).click();await page.getByRole('button',{name:'Link adventurer'}).click();
 await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#encounter-homebrew').selectOption({label:'Clockwork Hound'});await page.getByRole('button',{name:'Use homebrew stats'}).click();
 await page.locator('#participant-name').fill('Gate Hound');await page.locator('#participant-xp').fill('100');await page.getByRole('button',{name:'Add participant'}).click();
 const panel=page.locator('.homebrew-creature-reference');await panel.locator('summary').click();await expect(panel).toContainText('Secret gate <b>clue</b>.');await expect(panel.locator('b')).toHaveCount(0);await expect(panel).toContainText('Bite');await expect(panel).toContainText('Speed 35 ft');
 await page.getByText('Compare alternate party levels',{exact:true}).click();await page.locator('#budget-alt-a').fill('1,1,1');await page.locator('#budget-alt-b').fill('2');
 await expect(page.locator('#budget-alt-a-result')).toContainText('Within low budget');await expect(page.locator('#budget-alt-b-result')).toContainText('Within low budget');await expect(page.locator('#budget-result')).toContainText('Within high budget');
 await page.locator('#budget-alt-b').fill('21');await expect(page.locator('#budget-alt-b-result')).toContainText('Party levels must be 1–20');await expect(page.locator('#budget-alt-a-result')).toContainText('Within low budget');
 await page.getByRole('spinbutton',{name:'Hostile XP for Gate Hound'}).fill('');await page.getByRole('spinbutton',{name:'Hostile XP for Gate Hound'}).press('Tab');await expect(page.locator('#budget-alt-a-result')).toContainText('Incomplete: 1');
 await page.getByRole('button',{name:'Clear comparisons'}).click();await expect(page.locator('#budget-alt-b')).toHaveValue('');
 await expect(page.locator('#reference-title')).toHaveText('Clockwork Hound');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete homebrew'}).click();
 await page.getByText('Copy or reset this encounter',{exact:true}).click();await page.locator('#enc-copy-name').fill('Gate copy');await page.getByRole('button',{name:'Duplicate encounter'}).click();await expect(panel).toHaveCount(1);await panel.locator('summary').click();await expect(panel).toContainText('Target is marked.');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await expect(panel).toHaveCount(1);await panel.locator('summary').click();await expect(panel).toContainText('Secret gate <b>clue</b>.');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('authored monster action categories and recovery metadata persist in library and private snapshot',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.getByText('Create or edit a homebrew record').click();
 await page.locator('#homebrew-kind').selectOption('creature');await page.locator('#homebrew-name').fill('Moss Guardian');await page.locator('#homebrew-description').fill('Original guardian.');
 await page.locator('#homebrew-creature-detailed').check();
 const rows=page.locator('#homebrew-actions .encounter-row'),save=page.getByRole('button',{name:'Save homebrew'});
 async function action(name,kind,daily='',recharge=''){
   await page.getByRole('button',{name:'Add creature action'}).click();const row=rows.last();
   await row.getByLabel('Action type',{exact:true}).selectOption(kind);await row.getByLabel('Action name',{exact:true}).fill(name);await row.getByLabel('Action effect',{exact:true}).fill('Manual '+name+'.');
   if(daily)await row.getByLabel('Uses per day (optional)',{exact:true}).fill(daily);
   if(recharge)await row.getByLabel('Recharge minimum (optional)',{exact:true}).fill(recharge);
 }
 await action('Root Guard','trait','3');await action('Spore','action','','5');await action('Quick Step','bonus_action');await action('Shield','reaction');await action('Regrow','legendary_action');
 await save.click();await expect(page.locator('#status')).toContainText('Invalid legendary action pool');
 await page.locator('#homebrew-legendary-uses').fill('3');await page.locator('#homebrew-lair-uses').fill('2');await save.click();await expect(page.locator('#status')).toContainText('Invalid legendary action pool');
 await page.locator('#homebrew-lair-uses').fill('4');await rows.first().getByLabel('Recharge minimum (optional)',{exact:true}).fill('6');await save.click();await expect(page.locator('#status')).toContainText('Invalid creature action usage limit');await rows.first().getByLabel('Recharge minimum (optional)',{exact:true}).fill('');
 await save.click();await expect(page.locator('#reference-title')).toHaveText('Moss Guardian');await expect(page.locator('#reference-body')).toContainText('Legendary action uses: 3 (4 in lair)');await expect(page.locator('#reference-body')).toContainText('Root Guard · Trait · 3/day');
 await expect(page.locator('#reference-body')).toContainText('Spore · Recharge 5–6');await expect(page.locator('#reference-body')).toContainText('Quick Step · Bonus action');await expect(page.locator('#reference-body')).toContainText('Shield · Reaction');await expect(page.locator('#reference-body')).toContainText('Regrow · Legendary action');
 await page.getByRole('button',{name:'Edit homebrew'}).click();await expect(rows.first().getByLabel('Action type',{exact:true})).toHaveValue('trait');await expect(rows.nth(1).getByLabel('Recharge minimum (optional)',{exact:true})).toHaveValue('5');await expect(page.locator('#homebrew-lair-uses')).toHaveValue('4');await page.getByRole('button',{name:'Update homebrew'}).click();
 await page.locator('#campaign-name').fill('Forest');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Guard');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#encounter-homebrew').selectOption({label:'Moss Guardian'});await page.getByRole('button',{name:'Use homebrew stats'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 const snapshot=page.locator('.homebrew-creature-reference');await snapshot.locator('summary').click();await expect(snapshot).toContainText('Legendary action uses: 3 (4 in lair)');await expect(snapshot).toContainText('Spore · Recharge 5–6');
 const downloading=page.waitForEvent('download');await page.locator('#homebrew-portability summary').click();await page.getByRole('button',{name:'Export homebrew library'}).click();const stream=await (await downloading).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const bundle=JSON.parse(Buffer.concat(chunks));expect(bundle.entries[0].data.details.actions[0].kind).toBe('trait');expect(bundle.entries[0].data.details.actions[1].kind).toBeUndefined();expect(bundle.entries[0].data.details.legendary_uses).toBe(3);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await snapshot.locator('summary').click();await expect(snapshot).toContainText('Root Guard · Trait · 3/day');await expect(snapshot).toContainText('Regrow · Legendary action');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('SRD monsters roll independently against selected targets and refresh source-listed lair pools',async({page})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Cave');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Watch');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#creature-search').fill('Ankheg');await page.locator('#creature-select').selectOption('Ankheg');await page.getByRole('button',{name:'Use creature stats'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 for(const [name,initiative] of [['Scout','2'],['Guard','1']]){
  await page.getByRole('button',{name:'Clear participant form'}).click();await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click();
 }
 await page.getByText('Monster actions · Ankheg',{exact:true}).click();
 const panel=page.locator('details[data-monster]').first(),result=page.locator('#monster-roll-result');
 await panel.getByText('Roll targets · Ankheg',{exact:true}).click();await panel.getByRole('checkbox',{name:'Target Scout for Ankheg'}).check();await panel.getByRole('checkbox',{name:'Target Guard for Ankheg'}).check();
 const before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await page.evaluate(()=>{let i=0;crypto.getRandomValues=function(a){a.fill(i++);return a}});
 await page.getByRole('button',{name:'Roll attack Bite Ankheg',exact:true}).click();
 await expect(result).toContainText('Ankheg · Bite attack against Scout: 1 → 6');await expect(result).toContainText('Ankheg · Bite attack against Guard: 2 → 7');
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
 await page.getByRole('button',{name:'Spend Acid Spray (Recharge 6) Ankheg',exact:true}).click();
 await panel.getByText('Roll targets · Ankheg',{exact:true}).click();await panel.getByRole('checkbox',{name:'Target Scout for Ankheg'}).check();await panel.getByRole('checkbox',{name:'Target Guard for Ankheg'}).check();
 await page.evaluate(()=>{window.rechargeCalls=0;crypto.getRandomValues=function(a){window.rechargeCalls++;a.fill(5);return a}});
 await page.getByRole('button',{name:'Recharge Acid Spray (Recharge 6) Ankheg',exact:true}).click();expect(await page.evaluate(()=>window.rechargeCalls)).toBe(1);await expect(result).not.toContainText('against');
 await expect(page.getByRole('button',{name:'Spend Acid Spray (Recharge 6) Ankheg',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Clear participant form'}).click();await page.locator('#participant-name').fill('Scout');await page.locator('#participant-initiative').fill('0');await page.getByRole('button',{name:'Add participant'}).click();
 await panel.getByText('Roll targets · Ankheg',{exact:true}).click();const scouts=panel.getByRole('checkbox',{name:/Target Scout \(#\d+\) for Ankheg/});await expect(scouts).toHaveCount(2);await scouts.nth(0).check();await scouts.nth(1).check();await page.getByRole('button',{name:'Roll attack Bite Ankheg',exact:true}).click();expect((await result.textContent()).match(/against Scout \(#\d+\)/g)).toHaveLength(2);
 await page.locator('#creature-search').fill('Aboleth');await page.locator('#creature-select').selectOption('Aboleth');await page.getByRole('button',{name:'Use creature stats'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 await page.getByText('Monster actions · Aboleth',{exact:true}).click();const lair=page.getByRole('button',{name:'Refresh lair Legendary action uses (base) Aboleth',exact:true});
 await lair.click();const row=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Aboleth',exact:true})});
 await expect(row).toContainText('4 uses · base 3 / lair 4');await page.getByRole('button',{name:'Spend Legendary action uses (base) Aboleth',exact:true}).click();await expect(row).toContainText('3 uses · base 3 / lair 4');await page.getByRole('button',{name:'Refresh Legendary action uses (base) Aboleth',exact:true}).click();await expect(row).toContainText('3 uses · base 3 / lair 4');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('homebrew monster counters respect typed per-day, recharge and legendary pools independently offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 const action=(name,kind,extra)=>({name,kind,effect:'GM confirms.',attack_bonus:null,save:null,damage:null,...extra});
 const data={kind:'creature',ac:14,hp:20,initiative:1,details:{size:'Medium',creature_type:'Construct',speed:30,abilities:[14,14,14,14,14,14],legendary_uses:3,lair_legendary_uses:4,actions:[action('Daily ward','trait',{uses_per_day:99}),action('Spore','action',{recharge_min:5,attack_bonus:4,damage:{sides:6,count:2,bonus:1}}),action('Regrow','legendary_action',{})]}};
 const bundle={format:'wayfarer-homebrew',version:1,entries:[{id:1,name:'Guardian',description:'Original.',data}],bookmarked:[]};
 const accepted=page.waitForEvent('dialog').then(d=>d.accept());await Promise.all([page.locator('#homebrew-import').setInputFiles({name:'guardian.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle))}),accepted]);
 await expect(page.locator('#homebrew-import')).toHaveValue('');
 await page.locator('#campaign-name').fill('Marsh');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Ward');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const name of ['Guardian A','Guardian B']){await page.locator('#encounter-homebrew').selectOption({label:'Guardian'});await page.getByRole('button',{name:'Use homebrew stats'}).click();await page.locator('#participant-name').fill(name);await page.getByRole('button',{name:'Add participant'}).click()}
 const row=name=>page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for '+name,exact:true})});
 const a=row('Guardian A'),b=row('Guardian B');for(const r of [a,b])await r.locator('.homebrew-creature-reference > summary').click();
 await a.getByRole('button',{name:'Spend Daily ward Guardian A',exact:true}).click();await expect(a).toContainText('98 / 99 uses');await expect(b).toContainText('99 / 99 uses');
 const spend=a.getByRole('button',{name:'Spend Spore Guardian A',exact:true}),recharge=a.getByRole('button',{name:'Recharge Spore Guardian A',exact:true});
 await spend.click();await expect(spend).toBeDisabled();await expect(b.getByRole('button',{name:'Spend Spore Guardian B',exact:true})).toBeEnabled();
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(0);return a}});await recharge.click();await expect(spend).toBeDisabled();
 await page.evaluate(()=>{crypto.getRandomValues=function(a){a.fill(5);return a}});await recharge.click();await expect(spend).toBeEnabled();
 await a.getByRole('button',{name:'Refresh lair Legendary action uses Guardian A',exact:true}).click();await expect(a).toContainText('4 uses · base 3 / lair 4');await a.getByRole('button',{name:'Spend Legendary action uses Guardian A',exact:true}).click();await expect(a).toContainText('3 uses · base 3 / lair 4');
 const before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await a.getByText('Roll targets · Guardian A',{exact:true}).click();await a.getByRole('checkbox',{name:'Target Guardian B for Guardian A'}).check();await a.getByRole('button',{name:'Roll attack Spore Guardian A',exact:true}).click();await expect(page.locator('#monster-roll-result')).toContainText('against Guardian B');
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();
 await a.locator('.homebrew-creature-reference > summary').click();await expect(a).toContainText('98 / 99 uses');await expect(a).toContainText('3 uses · base 3 / lair 4');
 await page.getByText('Copy or reset this encounter',{exact:true}).click();await page.getByRole('button',{name:'Duplicate encounter'}).click();await a.locator('.homebrew-creature-reference > summary').click();await expect(a).toContainText('99 / 99 uses');await expect(a).toContainText('3 uses · base 3 / lair 4');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('mob copies share one explicit initiative roll but keep individual health and turns offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Marsh');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Pack');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#creature-search').fill('Wolf');await page.locator('#creature-select').selectOption('Wolf');await page.getByRole('button',{name:'Use creature stats'}).click();await page.locator('#participant-quantity').fill('3');await page.getByRole('button',{name:'Add participant'}).click();
 const roster=page.locator('#encounter-roster > .encounter-row');await expect(roster).toHaveCount(3);
 for(let i=1;i<=3;i++)await expect(page.getByRole('spinbutton',{name:'Initiative for Wolf #'+i,exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Use character snapshot'}).click();await expect(page.locator('#participant-quantity')).toHaveAttribute('max','1');await page.locator('#participant-initiative').fill('4');await page.getByRole('button',{name:'Add participant'}).click();await expect(roster).toHaveCount(4);
 await page.getByText('Group initiative',{exact:true}).click();
 for(let i=1;i<=3;i++)await page.getByRole('checkbox',{name:'Group participant Wolf #'+i,exact:true}).check();
 await page.locator('#group-bonus').fill('3');await page.evaluate(()=>{let calls=0;crypto.getRandomValues=function(a){calls++;window.groupRollCalls=calls;a.fill(9);return a}});
 const before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await page.getByRole('button',{name:'Roll group initiative'}).click();await expect(page.locator('#group-total')).toHaveValue('13');expect(await page.evaluate(()=>window.groupRollCalls)).toBe(1);expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
 await page.getByRole('button',{name:'Apply group initiative'}).click();for(let i=1;i<=3;i++)await expect(page.getByRole('spinbutton',{name:'Initiative for Wolf #'+i,exact:true})).toHaveValue('13');
 await expect(page.getByRole('spinbutton',{name:'Initiative for Mira Thorn',exact:true})).toHaveValue('4');
 await page.getByRole('button',{name:'Start / reset initiative'}).click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Wolf #1');await page.getByRole('button',{name:'Next turn'}).click();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Wolf #2');
 const member=i=>roster.filter({has:page.getByRole('spinbutton',{name:'Initiative for Wolf #'+i,exact:true})});
 await page.getByRole('spinbutton',{name:'HP adjustment for Wolf #2',exact:true}).fill('3');await page.getByRole('button',{name:'Damage Wolf #2',exact:true}).click();await expect(member(2)).toContainText('8 / 11 HP');await expect(member(1)).toContainText('11 / 11 HP');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await expect(page.locator('#encounter-round')).toHaveText('Round 1 · Turn: Wolf #2');await expect(member(2)).toContainText('8 / 11 HP');
 await page.getByText('Copy or reset this encounter',{exact:true}).click();await page.getByRole('button',{name:'Duplicate encounter'}).click();await expect(member(2)).toContainText('11 / 11 HP');await expect(page.getByRole('spinbutton',{name:'Initiative for Wolf #2',exact:true})).toHaveValue('13');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('map area overlays are private and reviewed target subsets transfer to monster rolls offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Marsh');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Ambush');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#creature-search').fill('Ankheg');await page.locator('#creature-select').selectOption('Ankheg');await page.getByRole('button',{name:'Use creature stats'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 for(const name of ['Near','Far','Wide']){await page.getByRole('button',{name:'Clear participant form'}).click();await page.locator('#participant-name').fill(name);await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Ambush map');await page.locator('#map-width').fill('7');await page.locator('#map-height').fill('7');await page.locator('#map-create').click();await page.locator('#map-encounter').selectOption({label:'Ambush'});await page.locator('#map-link-encounter').click();
 async function token(name,x,y,size,linked){
  await page.locator('#map-x').fill(String(x));await page.locator('#map-y').fill(String(y));await page.locator('#map-token-name').fill(name);await page.locator('#map-token-size').selectOption(String(size));await page.locator('#map-token-add').click();
  if(linked){await page.locator('#map-participant').selectOption({label:linked});await page.locator('#map-link-token').click()}
 }
 await token('Near',5,4,1,'Near');await page.locator('#map-share-token').click();await token('Far',7,4,1,'Far');await token('Wide',2,3,2,'Wide');await token('Unlinked',4,3,1,null);
 await page.locator('#map-player-preview summary').click();await expect(page.locator('#map-player-summary')).toContainText('Near');await expect(page.locator('#map-player-summary')).not.toContainText('Wide');
 const pixel=selector=>page.locator(selector).evaluate(c=>Array.from(c.getContext('2d').getImageData(112,112,1,1).data));
 const playerBefore=await pixel('#map-player-canvas'),before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await page.locator('#map-area-panel > summary').click();await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');await page.locator('#map-area-length').fill('10');await page.locator('#map-area-origin').click();
 await expect(page.locator('#map-area-status')).toContainText('13 squares · 3 intersecting tokens');await expect(page.locator('#map-area-candidates')).toContainText('Unlinked');await expect(page.locator('#map-area-candidates')).not.toContainText('Far');
 expect(await pixel('#map-canvas')).not.toEqual(playerBefore);expect(await pixel('#map-player-canvas')).toEqual(playerBefore);
 await page.getByRole('checkbox',{name:'Area target Near (5, 4)',exact:true}).check();await page.locator('#map-area-confirm').click();await expect(page.locator('#map-area-confirmed')).toContainText('Confirmed 1 target');
 await page.getByText('Monster actions · Ankheg',{exact:true}).click();await page.getByText('Roll targets · Ankheg',{exact:true}).click();await page.getByRole('button',{name:'Use confirmed map targets for Ankheg',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'Target Near for Ankheg',exact:true})).toBeChecked();await expect(page.getByRole('checkbox',{name:'Target Wide for Ankheg',exact:true})).not.toBeChecked();await page.getByRole('button',{name:'Roll attack Bite Ankheg',exact:true}).click();await expect(page.locator('#monster-roll-result')).toContainText('against Near');await expect(page.locator('#monster-roll-result')).not.toContainText('against Wide');expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
 await page.locator('#map-area-shape').selectOption('cone');await page.locator('#map-x').fill('7');await page.locator('#map-area-length').fill('15');await expect(page.locator('#map-area-status')).toContainText('7 squares');await expect(page.locator('#map-area-confirmed')).toBeEmpty();
 await page.getByRole('button',{name:'Use confirmed map targets for Ankheg',exact:true}).click();await expect(page.locator('#status')).toContainText('Confirm current linked map targets');
 await page.locator('#map-area-shape').selectOption('line');await page.locator('#map-area-width').fill('10');await expect(page.locator('#map-area-status')).toContainText('9 squares');await page.getByRole('checkbox',{name:'Area target Far (7, 4)',exact:true}).check();await page.locator('#map-area-confirm').click();
 await page.locator('#map-token-select').selectOption({label:'Far'});await page.locator('#map-x').fill('7');await page.locator('#map-y').fill('7');await page.locator('#map-token-move').click();await expect(page.locator('#map-area-confirmed')).toBeEmpty();expect(await pixel('#map-player-canvas')).toEqual(playerBefore);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#map-panel > summary').click();await page.locator('#map-area-panel > summary').click();await expect(page.locator('#map-area-status')).toHaveText('Pin an origin to preview.');await expect(page.locator('#map-area-confirmed')).toBeEmpty();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('dynamic map overlays have independent display, cell undo and fog-safe player view offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Map lab');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Layered map');await page.locator('#map-width').fill('4');await page.locator('#map-height').fill('4');await page.locator('#map-create').click();
 await page.locator('#map-layer-panel > summary').click();await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');
 await page.locator('#map-overlay-obstacle').check();await page.locator('#map-overlay-elevation').fill('-15');await page.locator('#map-overlay-apply').click();
 await expect(page.locator('#map-layer-result')).toContainText('Obstacle · Elevation -15 ft');await expect(page.locator('#map-cell-undo')).toBeEnabled();
 const pixel=selector=>page.locator(selector).evaluate(c=>Array.from(c.getContext('2d').getImageData(48,48,1,1).data));
 expect(await pixel('#map-canvas')).toEqual([146,59,41,255]);
 await page.locator('#map-player-preview summary').click();await expect(page.locator('#map-player-summary')).toContainText('(2, 2) Obstacle · Elevation -15 ft');expect(await pixel('#map-player-canvas')).toEqual([146,59,41,255]);
 const before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await page.locator('#map-show-obstacles').uncheck();await page.locator('#map-show-elevation').uncheck();expect(await pixel('#map-canvas')).toEqual([222,217,192,255]);expect(await pixel('#map-player-canvas')).toEqual([146,59,41,255]);expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
 await page.locator('#map-show-obstacles').check();await page.locator('#map-show-elevation').check();await page.locator('#map-tile').selectOption('2');await page.locator('#map-paint').click();await expect(page.locator('#map-cursor')).toContainText('Water');await page.locator('#map-cell-undo').click();await expect(page.locator('#map-cursor')).toContainText('Floor');await expect(page.locator('#map-layer-result')).toContainText('Obstacle · Elevation -15 ft');
 await page.locator('#map-overlay-clear').click();await expect(page.locator('#map-layer-result')).toContainText('No obstacle · Elevation 0 ft');await page.locator('#map-cell-undo').click();await expect(page.locator('#map-layer-result')).toContainText('Obstacle · Elevation -15 ft');
 await page.locator('#map-fog-hide').click();await expect(page.locator('#map-player-summary')).not.toContainText('Elevation');expect(await pixel('#map-player-canvas')).toEqual([35,42,38,255]);
 const downloaded=page.waitForEvent('download');await page.locator('#map-player-download').click();const stream=await(await downloaded).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const snapshot=JSON.parse(Buffer.concat(chunks));expect(snapshot.overlays).toBeUndefined();expect(snapshot.undo_cell).toBeUndefined();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#map-panel > summary').click();await page.locator('#map-layer-panel > summary').click();await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await expect(page.locator('#map-layer-result')).toContainText('Obstacle · Elevation -15 ft');
 await page.locator('#map-player-preview summary').click();await expect(page.locator('#map-player-summary')).not.toContainText('Elevation');await page.locator('#map-fog-reveal').click();await expect(page.locator('#map-player-summary')).toContainText('(2, 2) Obstacle · Elevation -15 ft');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('keyboard map navigation locates duplicate-name tokens by footprint and only moves explicitly',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Keyboard maps');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Accessible map');await page.locator('#map-width').fill('40');await page.locator('#map-height').fill('40');await page.locator('#map-create').click();
 const canvas=page.locator('#map-canvas'),selection=page.locator('#map-token-selection'),cursor=page.locator('#map-cursor'),move=page.locator('#map-token-move'),data=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 await expect(move).toBeDisabled();await canvas.focus();await page.keyboard.press('m');await expect(page.locator('#status')).toContainText('Select a token first');
 await page.locator('#map-token-name').fill('Scout');await page.locator('#map-token-size').selectOption('2');await page.locator('#map-token-add').click();
 await page.locator('#map-x').fill('38');await page.locator('#map-y').fill('38');await page.locator('#map-token-name').fill('Scout');await page.locator('#map-token-size').selectOption('1');await page.locator('#map-token-add').click();
 const initial=await data(),tokens=initial.campaigns.campaigns[0].maps[0].tokens;
 await page.getByRole('button',{name:'Select token Scout at column 1, row 1 · 2 × 2',exact:true}).click();
 await expect(canvas).toBeFocused();await expect(selection).toContainText('Selected Scout at column 1, row 1');
 await page.keyboard.press('Escape');await expect(move).toBeDisabled();
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowRight');await expect(cursor).toContainText('Scout (2 × 2)');
 await page.keyboard.press('Enter');await expect(page.locator('#map-token-select')).toHaveValue(String(tokens[0].id));
 await expect(page.getByRole('button',{name:'Select token Scout at column 1, row 1 · 2 × 2',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowDown');await expect(cursor).toContainText('empty');
 expect(await data()).toEqual(initial);
 await page.keyboard.press('m');await expect(canvas).toBeFocused();await expect(selection).toContainText('column 3, row 3');await expect(page.locator('#map-token-summary')).toContainText('Scout (3, 3)');
 await page.getByRole('button',{name:'Select token Scout at column 38, row 38 · 1 × 1',exact:true}).click();await expect(canvas).toBeFocused();
 await expect(page.locator('#map-token-select')).toHaveValue(String(tokens[1].id));await expect(cursor).toContainText('Column 38, row 38');
 const visible=()=>page.locator('#map-scroll').evaluate(box=>({left:box.scrollLeft,top:box.scrollTop,right:box.scrollLeft+box.clientWidth,bottom:box.scrollTop+box.clientHeight}));
 const scrolled=await visible();expect(scrolled.left).toBeGreaterThan(0);expect(scrolled.top).toBeGreaterThan(0);expect(scrolled.right).toBeGreaterThanOrEqual(38*32);expect(scrolled.bottom).toBeGreaterThanOrEqual(38*32);
 await page.keyboard.press('ArrowRight');await expect(cursor).toContainText('Column 39, row 38');expect((await visible()).right).toBeGreaterThanOrEqual(39*32);
 await page.keyboard.press('m');await expect(selection).toContainText('column 39, row 38');await expect(canvas).toBeFocused();
 await page.locator('#map-x').fill('3');await page.locator('#map-y').fill('3');const moved=await data();await canvas.focus();await page.keyboard.press('m');await expect(page.locator('#status')).toContainText('overlap');expect(await data()).toEqual(moved);await expect(canvas).toBeFocused();
 await page.keyboard.press('Escape');await expect(move).toBeDisabled();await expect(page.locator('#map-link-token')).toBeDisabled();await expect(page.locator('#map-share-token')).toBeDisabled();expect(await data()).toEqual(moved);
 await page.locator('#map-player-preview summary').click();await expect(page.locator('#map-player-summary')).toHaveText('No visible tokens.');
 await page.locator('#map-name').fill('Another map');await page.locator('#map-create').click();await expect(selection).toHaveText('No token selected.');await expect(page.locator('#map-token-list button')).toHaveCount(0);
 await page.locator('#map-select').selectOption(String(initial.campaigns.campaigns[0].maps[0].id));await expect(selection).toHaveText('No token selected.');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#map-panel > summary').click();await expect(selection).toHaveText('No token selected.');await expect(page.locator('#map-token-summary')).toContainText('Scout (39, 38)');await expect(page.locator('#map-token-summary')).toContainText('Scout (3, 3)');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('player map PNG matches only the reviewed projection, with accessible legend and offline export',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Hand-off rehearsal');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('PRIVATE-ruins');await page.locator('#map-width').fill('4');await page.locator('#map-height').fill('4');await page.locator('#map-create').click();
 await page.locator('#map-token-name').fill('Oak');await page.locator('#map-token-size').selectOption('2');await page.locator('#map-token-add').click();await page.locator('#map-share-token').click();
 await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');await page.locator('#map-token-name').fill('PRIVATE-warden');await page.locator('#map-token-size').selectOption('1');await page.locator('#map-token-add').click();
 await page.locator('#map-layer-panel > summary').click();await page.locator('#map-overlay-obstacle').check();await page.locator('#map-overlay-elevation').fill('37');await page.locator('#map-overlay-apply').click();await page.locator('#map-fog-hide').click();
 await page.locator('#map-player-preview summary').click();const preview=page.locator('#map-player-preview'),legend=page.locator('#map-player-legend');
 await expect(legend).toContainText('4 × 4');await expect(legend).toContainText('5 ft per square');await expect(legend).toContainText('Oak');await expect(legend).toContainText('2 × 2');await expect(preview).not.toContainText('PRIVATE');await expect(legend).not.toContainText('37');
 async function exportPng(){
  const pending=page.waitForEvent('download');await page.locator('#map-player-image').click();const download=await pending;expect(download.suggestedFilename()).toBe('wayfarer-visible-map.png');
  const parts=[];for await(const bytes of await download.createReadStream())parts.push(bytes);const png=Buffer.concat(parts);
  expect([...png.subarray(0,8)]).toEqual([137,80,78,71,13,10,26,10]);expect(png.readUInt32BE(16)).toBe(128);expect(png.readUInt32BE(20)).toBe(128);
  const equal=await page.evaluate(async bytes=>{
   const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));const copy=document.createElement('canvas');copy.width=bitmap.width;copy.height=bitmap.height;const ctx=copy.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
   const pixels=ctx.getImageData(0,0,128,128).data;
   return ['map-player-canvas','map-canvas'].map(id=>{const actual=document.getElementById(id).getContext('2d').getImageData(0,0,128,128).data;return pixels.every((v,i)=>v===actual[i])});
  },Array.from(png));expect(equal).toEqual([true,false]);return png;
 }
 // Simulate slow encoding, then change the reviewed projection before delivery.
 let staleDownloads=0;const countStale=()=>staleDownloads++;page.on('download',countStale);
 await page.evaluate(()=>{const original=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(callback,...args){window.releaseMapEncoding=()=>{HTMLCanvasElement.prototype.toBlob=original;original.call(this,callback,...args)}}});
 await page.locator('#map-player-image').click();await expect(page.locator('#map-player-image')).toBeDisabled();
 await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-fog-hide').click();
 await page.evaluate(()=>window.releaseMapEncoding());await expect(page.locator('#map-player-export-status')).toContainText('Map changed');expect(staleDownloads).toBe(0);page.off('download',countStale);
 await page.locator('#map-fog-reveal').click();await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');
 const stable=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 const first=await exportPng();expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(stable);
 // Fog reveal alone permits the terrain overlay, not the unshared token.
 await page.locator('#map-fog-reveal').click();await expect(legend).toContainText('37 ft');await expect(preview).not.toContainText('PRIVATE');const second=await exportPng();expect(second.equals(first)).toBe(false);
 // Explicit share, then conceal part of the large shared token.
 await page.locator('#map-share-token').click();await expect(legend).toContainText('PRIVATE-warden');await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-fog-hide').click();await expect(legend).not.toContainText('Oak');const third=await exportPng();expect(third.equals(second)).toBe(false);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#map-panel > summary').click();await page.locator('#map-player-preview summary').click();await expect(legend).not.toContainText('Oak');await expect(legend).toContainText('PRIVATE-warden');expect((await exportPng()).equals(third)).toBe(true);
});

test('private multi-waypoint routes preview whole-footprint warnings without movement or player leaks',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Route rehearsal');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Crossing');await page.locator('#map-width').fill('6');await page.locator('#map-height').fill('6');await page.locator('#map-create').click();
 await page.locator('#map-token-name').fill('Cart');await page.locator('#map-token-size').selectOption('2');await page.locator('#map-token-add').click();await page.locator('#map-share-token').click();
 const cart=await page.locator('#map-token-select').inputValue();
 await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('3');await page.locator('#map-token-name').fill('PRIVATE-guard');await page.locator('#map-token-size').selectOption('1');await page.locator('#map-token-add').click();
 await page.locator('#map-x').fill('3');await page.locator('#map-y').fill('2');await page.locator('#map-tile').selectOption('3');await page.locator('#map-paint').click();
 await page.locator('#map-layer-panel > summary').click();await page.locator('#map-overlay-obstacle').check();await page.locator('#map-overlay-elevation').fill('15');await page.locator('#map-overlay-apply').click();
 await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('2');await page.locator('#map-tile').selectOption('1');await page.locator('#map-paint').click();
 await page.locator('#map-player-preview summary').click();await page.locator('#map-route-panel summary').click();await page.locator('#map-token-select').selectOption(cart);
 const status=page.locator('#map-route-status'),add=page.locator('#map-route-add'),route=page.locator('#map-route-waypoints'),data=()=>page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 const before=await data(),image=id=>page.locator(id).evaluate(c=>c.toDataURL()),player=await image('#map-player-canvas');
 await page.locator('#map-x').fill('3');await page.locator('#map-y').fill('2');const dm=await image('#map-canvas');
 await add.click();await expect(status).toContainText('2 grid steps · 10 ft · Difficult 2 · Water 0 · Walls 1 · Obstacles 2 · Occupied 1');await expect(status).toContainText('Elevation 0 to 15 ft');
 expect(await image('#map-canvas')).not.toBe(dm);expect(await image('#map-player-canvas')).toBe(player);expect(await data()).toBe(before);await expect(route.locator('li')).toHaveCount(1);
 await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('4');await add.click();await expect(status).toContainText('4 grid steps · 20 ft');await expect(route.locator('li')).toHaveCount(2);
 await page.locator('#map-x').fill('6');await add.click();await expect(page.locator('#map-route-error')).toContainText('footprint');await expect(route.locator('li')).toHaveCount(2);expect(await data()).toBe(before);
 await page.locator('#map-route-pop').click();await expect(status).toContainText('2 grid steps · 10 ft');await page.locator('#map-route-clear').click();await expect(status).toContainText('Choose a square');await expect(route.locator('li')).toHaveCount(0);
 await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('4');await add.click();await expect(route.locator('li')).toHaveCount(1);
 await page.locator('#map-token-move').click();await expect(page.locator('#map-token-summary')).toContainText('Cart (2, 4)');await expect(route.locator('li')).toHaveCount(0);
 await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');await add.click();await expect(route.locator('li')).toHaveCount(1);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#map-panel > summary').click();await page.locator('#map-route-panel summary').click();await expect(route.locator('li')).toHaveCount(0);await expect(page.locator('#map-token-summary')).toContainText('Cart (2, 4)');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('GM-reviewed linked route changes map and movement tracking together, with exact reversible preview',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Route economy');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Crossing');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Mira','20'],['Rowan','10']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 const economy=page.locator('details[data-economy]').first();await economy.locator('summary').click();
 await page.getByRole('checkbox',{name:'Action spent for Mira',exact:true}).check();await page.getByRole('checkbox',{name:'Reaction spent for Mira'}).check();
 await page.getByRole('spinbutton',{name:'Movement allowance (ft) for Mira'}).fill('35');await page.getByRole('spinbutton',{name:'Movement used (ft) for Mira'}).fill('5');await page.getByRole('button',{name:'Apply economy Mira'}).click();await page.locator('#encounter-start').click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Private bridge');await page.locator('#map-width').fill('6');await page.locator('#map-height').fill('6');await page.locator('#map-create').click();
 await page.locator('#map-encounter').selectOption({label:'Crossing'});await page.locator('#map-link-encounter').click();
 await page.locator('#map-token-name').fill('Mira');await page.locator('#map-token-add').click();await page.locator('#map-participant').selectOption({label:'Mira'});await page.locator('#map-link-token').click();await page.locator('#map-share-token').click();
 const hero=await page.locator('#map-token-select').inputValue();
 await page.locator('#map-x').fill('5');await page.locator('#map-y').fill('5');await page.locator('#map-token-name').fill('PRIVATE-Rowan');await page.locator('#map-token-add').click();
 await page.locator('#map-token-select').selectOption(hero);await page.locator('#map-player-preview summary').click();await page.locator('#map-route-panel summary').click();
 const cost=page.locator('#map-route-cost'),review=page.locator('#map-route-review'),commit=page.locator('#map-route-commit'),undo=page.locator('#map-route-undo'),status=page.locator('#map-route-review-status'),tracker=page.locator('#map-route-tracker');
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0]);
 const before=await read();await expect(tracker).toContainText('30 ft available');
 await page.locator('#map-x').fill('3');await page.locator('#map-y').fill('3');await page.locator('#map-route-add').click();
 await expect(review).toBeDisabled();await cost.fill('31');await expect(review).toBeDisabled();await cost.fill('15');await review.click();await expect(status).toContainText('5 → 20 ft');expect(await read()).toEqual(before);
 await cost.fill('10');await expect(commit).toBeDisabled();await cost.fill('15');await review.click();await page.locator('#encounter-next').click();await expect(commit).toBeDisabled();
 // GM may adjudicate movement on another turn; review the current encounter state.
 await review.click();await commit.click();await expect(tracker).toContainText('15 ft available');await expect(page.locator('#map-token-summary')).toContainText('Mira (3, 3)');await expect(undo).toBeEnabled();
 const moved=await read();expect(moved.encounters[0].participants[0].economy).toEqual({...before.encounters[0].participants[0].economy,movement_used:20});expect(moved.encounters[0].participants[1]).toEqual(before.encounters[0].participants[1]);expect(moved.encounters[0].turn).toBe(before.encounters[0].participants[1].id);
 await expect(page.locator('#map-player-summary')).toContainText('Mira (3, 3)');await expect(page.locator('#map-player-preview')).not.toContainText('PRIVATE');
 await undo.click();await expect(tracker).toContainText('30 ft available');await expect(page.locator('#map-token-summary')).toContainText('Mira (1, 1)');await expect(undo).toBeDisabled();
 await page.locator('#map-x').fill('5');await page.locator('#map-y').fill('5');await page.locator('#map-route-add').click();await cost.fill('5');await review.click();const beforeBlocked=await read();await commit.click();await expect(page.locator('#status')).toContainText('overlap');expect(await read()).toEqual(beforeBlocked);
 await page.locator('#map-route-clear').click();await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-route-add').click();await cost.fill('5');await review.click();await commit.click();await expect(tracker).toContainText('25 ft available');await expect(undo).toBeEnabled();await page.locator('#encounter-next').click();await expect(undo).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#map-panel > summary').click();await page.locator('#map-route-panel summary').click();await page.locator('#map-token-select').selectOption(hero);await expect(tracker).toContainText('25 ft available');await expect(page.locator('#map-token-summary')).toContainText('Mira (2, 2)');await expect(undo).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('optional DM turn review shows exact reminders, rejects stale review and never advances effects',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Turn review');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Mira','20'],['Rowan','10']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 const open=page.locator('#turn-review-open'),review=page.locator('#turn-review-content'),summary=page.locator('#turn-review-summary'),details=page.locator('#turn-review-details'),confirm=page.locator('#turn-review-confirm'),status=page.locator('#turn-review-status');
 await expect(open).toBeDisabled();
 const a=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Mira',exact:true})});
 await a.locator('details[data-economy] summary').click();await page.getByRole('checkbox',{name:'Action spent for Mira',exact:true}).check();await page.getByRole('checkbox',{name:'Reaction spent for Mira',exact:true}).check();await page.getByRole('spinbutton',{name:'Movement allowance (ft) for Mira'}).fill('30');await page.getByRole('spinbutton',{name:'Movement used (ft) for Mira'}).fill('10');await page.getByRole('button',{name:'Apply economy Mira'}).click();
 await a.locator('details[data-conditions] summary').click();
 async function condition(kind,rounds){await page.getByRole('combobox',{name:'Condition for Mira',exact:true}).selectOption(kind);await page.getByRole('spinbutton',{name:'Condition rounds for Mira',exact:true}).fill(String(rounds));await page.getByRole('button',{name:'Set condition Mira',exact:true}).click()}
 await condition('prone',0);await condition('poisoned',2);
 await page.getByRole('textbox',{name:'Concentration for Mira',exact:true}).fill('Private lantern');await page.getByRole('button',{name:'Set concentration Mira',exact:true}).click();
 await page.locator('#spell-effects-panel summary').click();const effects=page.locator('#spell-effects');
 await effects.getByRole('textbox',{name:'Effect name'}).fill('Private ward');await effects.getByRole('combobox',{name:'Effect source'}).selectOption({label:'Mira'});await effects.getByRole('spinbutton',{name:'Effect remaining rounds'}).fill('2');await effects.getByRole('checkbox',{name:'Concentration effect'}).check();await effects.getByRole('checkbox',{name:'Effect target Rowan'}).check();await effects.getByRole('button',{name:'Save spell effect'}).click();
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0].encounters[0]);
 const before=await read();await open.click();await expect(confirm).toBeFocused();await expect(summary).toContainText('Round 1 · Mira');await expect(summary).toContainText('Rowan');await expect(details).toContainText('Action spent · Bonus action ready · Reaction spent · 20 ft tracked movement remaining');await expect(details).toContainText('prone (until removed)');await expect(details).toContainText('poisoned (2 rounds)');await expect(details).toContainText('Concentration: Private lantern');await expect(details).toContainText('Private ward · caster · 2 rounds remaining · concentration');expect(await read()).toEqual(before);
 await page.locator('#turn-review-cancel').click();await expect(review).toBeHidden();await expect(open).toBeFocused();expect(await read()).toEqual(before);
 await open.click();await condition('poisoned',3);await expect(review).toBeHidden();await expect(confirm).toBeDisabled();await expect(status).toContainText('Encounter changed');
 await open.click();await expect(details).toContainText('poisoned (3 rounds)');const edited=await read();await confirm.click();await expect(open).toBeFocused();await expect(page.locator('#encounter-round')).toContainText('Turn: Rowan');const advanced=await read();expect(advanced.participants).toEqual(edited.participants);expect(advanced.spell_effects).toEqual(edited.spell_effects);
 await open.click();await expect(summary).toContainText('Round 1 · Rowan');await expect(summary).toContainText('round 2');await expect(details).toContainText('Action economy not tracked');await expect(details).toContainText('Private ward · target · 2 rounds remaining');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await confirm.click();await expect(page.locator('#encounter-round')).toContainText('Round 2 · Turn: Mira');expect((await read()).spell_effects).toEqual(edited.spell_effects);
 await open.click();await page.reload();await expect(review).toBeHidden();await expect(page.locator('#encounter-round')).toContainText('Round 2 · Turn: Mira');
 await open.click();await page.locator('#encounter-outcome').fill('Talked it through');await page.locator('#encounter-finish-form button').click();await expect(review).toBeHidden();await expect(open).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('group condition review imports explicit map targets, disambiguates duplicate names and applies only reviewed bookkeeping offline',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Group condition');await page.getByRole('button',{name:'Create campaign'}).click();
 await page.locator('#encounter-name').fill('Crossing');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0]);const initial=await read(),[a,b,c]=initial.encounters[0].participants.map(p=>p.id);
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Private map');await page.locator('#map-width').fill('6');await page.locator('#map-height').fill('6');await page.locator('#map-create').click();await page.locator('#map-encounter').selectOption({label:'Crossing'});await page.locator('#map-link-encounter').click();
 for(const [id,name,x,y] of [[a,'Near guard',2,2],[b,'Far guard',3,2],[c,'Other',6,6]]){
  await page.locator('#map-x').fill(String(x));await page.locator('#map-y').fill(String(y));await page.locator('#map-token-name').fill(name);await page.locator('#map-token-add').click();await page.locator('#map-participant').selectOption(String(id));await page.locator('#map-link-token').click();
 }
 await page.locator('#map-area-panel summary').click();await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-area-length').fill('5');await page.locator('#map-area-origin').click();
 await page.getByRole('checkbox',{name:'Area target Near guard (2, 2)',exact:true}).check();await page.getByRole('checkbox',{name:'Area target Far guard (3, 2)',exact:true}).check();await page.locator('#map-area-confirm').click();
 await page.locator('#group-condition-panel summary').click();
 const ca=page.getByRole('checkbox',{name:'Condition target Guard (#'+a+')',exact:true}),cb=page.getByRole('checkbox',{name:'Condition target Guard (#'+b+')',exact:true}),cc=page.getByRole('checkbox',{name:'Condition target Other (#'+c+')',exact:true});
 const kind=page.locator('#group-condition-kind'),rounds=page.locator('#group-condition-rounds'),preview=page.locator('#group-condition-review'),confirm=page.locator('#group-condition-confirm'),changes=page.locator('#group-condition-changes');
 await expect(preview).toBeDisabled();await page.locator('#group-condition-area').click();await expect(ca).toBeChecked();await expect(cb).toBeChecked();await expect(cc).not.toBeChecked();
 await kind.selectOption('poisoned');await rounds.fill('100');await expect(preview).toBeDisabled();await rounds.fill('2');await preview.click();
 await expect(changes).toContainText('Guard (#'+a+') · absent → 2 rounds');await expect(changes).toContainText('Guard (#'+b+') · absent → 2 rounds');await expect(changes).not.toContainText('Other');
 const before=await read();await cb.uncheck();await expect(confirm).toBeDisabled();expect(await read()).toEqual(before);await cb.check();await preview.click();await confirm.click();
 const applied=await read();expect(applied.encounters[0].participants[0].conditions).toEqual([['poisoned',2]]);expect(applied.encounters[0].participants[1].conditions).toEqual([['poisoned',2]]);expect(applied.encounters[0].participants[2]).toEqual(before.encounters[0].participants[2]);expect(applied.maps).toEqual(before.maps);
 await ca.check();await page.locator('#group-condition-remove').check();await preview.click();await expect(changes).toContainText('2 rounds → absent');await confirm.click();
 await expect.poll(async()=> (await read()).encounters[0].participants[0].conditions??[]).toEqual([]);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#group-condition-panel summary').click();await expect(ca).not.toBeChecked();await expect(cb).not.toBeChecked();
 const saved=await read();expect(saved.encounters[0].participants[1].conditions).toEqual([['poisoned',2]]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('multi-target damage preview uses native defenses after independent outcomes, never edits HP or resources',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Area damage');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Crossing');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),initial=await read(),[a,b,c]=initial.campaigns.campaigns[0].encounters[0].participants.map(p=>p.id);
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Private map');await page.locator('#map-width').fill('6');await page.locator('#map-height').fill('6');await page.locator('#map-create').click();await page.locator('#map-encounter').selectOption({label:'Crossing'});await page.locator('#map-link-encounter').click();
 for(const [id,name,x,y] of [[a,'Near',2,2],[b,'Far',3,2],[c,'Other',6,6]]){
  await page.locator('#map-x').fill(String(x));await page.locator('#map-y').fill(String(y));await page.locator('#map-token-name').fill(name);await page.locator('#map-token-add').click();await page.locator('#map-participant').selectOption(String(id));await page.locator('#map-link-token').click();
 }
 await page.locator('#map-area-panel summary').click();await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-area-length').fill('5');await page.locator('#map-area-origin').click();
 await page.getByRole('checkbox',{name:'Area target Near (2, 2)',exact:true}).check();await page.getByRole('checkbox',{name:'Area target Far (3, 2)',exact:true}).check();await page.locator('#map-area-confirm').click();
 await page.locator('#group-damage-panel summary').click();const ca=page.getByRole('checkbox',{name:'Damage target Guard (#'+a+')',exact:true}),cb=page.getByRole('checkbox',{name:'Damage target Guard (#'+b+')',exact:true}),cc=page.getByRole('checkbox',{name:'Damage target Other (#'+c+')',exact:true});
 const results=page.locator('#group-damage-results'),preview=page.locator('#group-damage-review'),base=page.locator('#group-damage-base'),type=page.locator('#group-damage-type');
 await expect(preview).toBeDisabled();await page.locator('#group-damage-area').click();await expect(ca).toBeChecked();await expect(cb).toBeChecked();await expect(cc).not.toBeChecked();
 const half=page.getByRole('combobox',{name:'Damage outcome for Guard (#'+a+')',exact:true});await half.selectOption('half');await page.getByRole('checkbox',{name:'Resistance for Guard (#'+a+')',exact:true}).check();await page.getByRole('checkbox',{name:'Vulnerability for Guard (#'+b+')',exact:true}).check();
 await cc.check();await page.getByRole('combobox',{name:'Damage outcome for Other (#'+c+')',exact:true}).selectOption('none');await page.getByRole('checkbox',{name:'Immunity for Other (#'+c+')',exact:true}).check();
 await type.selectOption('fire');await base.fill('10001');await expect(preview).toBeDisabled();await base.fill('11');
 const before=await read();await preview.click();await expect(results).toContainText('Guard (#'+a+') · 11 fire → 5 after outcome → 2 after defenses');await expect(results).toContainText('Guard (#'+b+') · 11 fire → 11 after outcome → 22 after defenses');await expect(results).toContainText('Other (#'+c+') · 11 fire → 0 after outcome → 0 after defenses');expect(await read()).toEqual(before);
 await base.fill('10000');await expect(results.locator('li')).toHaveCount(0);await preview.click();await expect(results).toContainText('20000 after defenses · exceeds tracked damage limit');expect(await read()).toEqual(before);
 await page.locator('#encounter-next').click();await expect(results.locator('li')).toHaveCount(0);await expect(ca).not.toBeChecked();await expect(preview).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#group-damage-panel summary').click();await expect(results.locator('li')).toHaveCount(0);await cb.check();await base.fill('3');await type.selectOption('cold');const offlineBefore=await read();await preview.click();await expect(results).toContainText('3 cold → 3 after outcome → 3 after defenses');expect(await read()).toEqual(offlineBefore);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('reviewed group damage applies atomically including temporary HP and critical death saves, exact stale rejection',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Group damage');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Mira','20'],['Rowan','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0].encounters[0]),initial=await read(),[a,b]=initial.participants.map(p=>p.id);
 const mira=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Mira',exact:true})}),rowan=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Rowan',exact:true})});
 await mira.locator('details[data-health] > summary').click();await rowan.locator('details[data-health] > summary').click();
 await page.getByRole('spinbutton',{name:'Temporary HP for Mira',exact:true}).fill('3');await page.getByRole('button',{name:'Set temporary HP Mira'}).click();
 await page.getByRole('checkbox',{name:'Track death saves for Rowan'}).check();await page.getByRole('spinbutton',{name:'HP adjustment for Rowan',exact:true}).fill(String(initial.participants[1].hp));await page.getByRole('button',{name:'Damage Rowan',exact:true}).click();await expect(rowan).toContainText('Unstable at 0 HP');
 await page.locator('#encounter-start').click();await page.locator('#group-damage-panel summary').click();
 const ca=page.getByRole('checkbox',{name:'Damage target Mira (#'+a+')',exact:true}),cb=page.getByRole('checkbox',{name:'Damage target Rowan (#'+b+')',exact:true}),base=page.locator('#group-damage-base'),preview=page.locator('#group-damage-review'),apply=page.locator('#group-damage-apply');
 async function configure(){await ca.check();await cb.check();await base.fill('5');await page.locator('#group-damage-type').selectOption('fire');await page.getByRole('checkbox',{name:'Critical (death-save rules) for Rowan (#'+b+')',exact:true}).check();await preview.click();}
 const before=await read();await configure();await expect(page.locator('#group-damage-results')).toContainText('critical death-save rule');await expect(apply).toBeEnabled();expect(await read()).toEqual(before);
 await base.fill('10000');await page.getByRole('checkbox',{name:'Vulnerability for Mira (#'+a+')',exact:true}).check();await preview.click();await expect(apply).toBeDisabled();expect(await read()).toEqual(before);
 await page.getByRole('checkbox',{name:'Vulnerability for Mira (#'+a+')',exact:true}).uncheck();await base.fill('5');await preview.click();await apply.click();
 const changed=await read();expect(changed.participants[0].hp).toBe(before.participants[0].hp-2);expect(changed.participants[0].vitality?.temporary_hp??0).toBe(0);expect(changed.participants[1].hp).toBe(0);expect(changed.participants[1].vitality.failures).toBe(2);expect(changed.participants[2]).toEqual(before.participants[2]);expect(changed.turn).toBe(before.turn);await expect(page.locator('#encounter-undo')).toBeDisabled();
 await configure();await page.locator('#encounter-next').click();await expect(apply).toBeDisabled();
 const saved=await read();await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#group-damage-panel summary').click();expect(await read()).toEqual(saved);await expect(apply).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('paired group health reversal restores damage and temporary HP exactly, invalidates after turn change',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Group damage');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Bridge');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Mira','20'],['Rowan','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).campaigns.campaigns[0].encounters[0]),initial=await read(),[a,b]=initial.participants.map(p=>p.id);
 const mira=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Mira',exact:true})}),rowan=page.locator('#encounter-roster > .encounter-row').filter({has:page.getByRole('spinbutton',{name:'Initiative for Rowan',exact:true})});
 await mira.locator('details[data-health] > summary').click();await rowan.locator('details[data-health] > summary').click();
 await page.getByRole('spinbutton',{name:'Temporary HP for Mira',exact:true}).fill('3');await page.getByRole('button',{name:'Set temporary HP Mira'}).click();
 await page.getByRole('checkbox',{name:'Track death saves for Rowan'}).check();await page.getByRole('spinbutton',{name:'HP adjustment for Rowan',exact:true}).fill(String(initial.participants[1].hp));await page.getByRole('button',{name:'Damage Rowan',exact:true}).click();await expect(rowan).toContainText('Unstable at 0 HP');
 await page.locator('#encounter-start').click();await page.locator('#group-damage-panel summary').click();
 const ca=page.getByRole('checkbox',{name:'Damage target Mira (#'+a+')',exact:true}),cb=page.getByRole('checkbox',{name:'Damage target Rowan (#'+b+')',exact:true}),base=page.locator('#group-damage-base'),preview=page.locator('#group-damage-review'),apply=page.locator('#group-damage-apply'),undo=page.locator('#group-damage-undo');
 async function configure(){await ca.check();await cb.check();await base.fill('5');await page.locator('#group-damage-type').selectOption('fire');await page.getByRole('checkbox',{name:'Critical (death-save rules) for Rowan (#'+b+')',exact:true}).check();await preview.click();}
 const before=await read();await configure();await expect(page.locator('#group-damage-results')).toContainText('critical death-save rule');await expect(apply).toBeEnabled();expect(await read()).toEqual(before);
 await base.fill('10000');await page.getByRole('checkbox',{name:'Vulnerability for Mira (#'+a+')',exact:true}).check();await preview.click();await expect(apply).toBeDisabled();expect(await read()).toEqual(before);
 await page.getByRole('checkbox',{name:'Vulnerability for Mira (#'+a+')',exact:true}).uncheck();await base.fill('5');await preview.click();await apply.click();
 const changed=await read();expect(changed.participants[0].hp).toBe(before.participants[0].hp-2);expect(changed.participants[0].vitality?.temporary_hp??0).toBe(0);expect(changed.participants[1].hp).toBe(0);expect(changed.participants[1].vitality.failures).toBe(2);expect(changed.participants[2]).toEqual(before.participants[2]);expect(changed.turn).toBe(before.turn);await expect(page.locator('#encounter-undo')).toBeDisabled();await expect(undo).toBeEnabled();
 await undo.click();expect((await read()).participants).toEqual(before.participants);await expect(undo).toBeDisabled();
 await configure();await apply.click();await expect(undo).toBeEnabled();await page.locator('#encounter-next').click();await expect(undo).toBeDisabled();
 const saved=await read();await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#group-damage-panel summary').click();expect(await read()).toEqual(saved);await expect(undo).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('independent group saves use reviewed map targets and native dice, no automatic outcome or state changes',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Group saves');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Crossing');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),initial=await read(),[a,b,c]=initial.campaigns.campaigns[0].encounters[0].participants.map(p=>p.id);
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('Private map');await page.locator('#map-width').fill('6');await page.locator('#map-height').fill('6');await page.locator('#map-create').click();await page.locator('#map-encounter').selectOption({label:'Crossing'});await page.locator('#map-link-encounter').click();
 for(const [id,name,x,y] of [[a,'Near',2,2],[b,'Far',3,2],[c,'Other',6,6]]){
  await page.locator('#map-x').fill(String(x));await page.locator('#map-y').fill(String(y));await page.locator('#map-token-name').fill(name);await page.locator('#map-token-add').click();await page.locator('#map-participant').selectOption(String(id));await page.locator('#map-link-token').click();
 }
 await page.locator('#map-area-panel summary').click();await page.locator('#map-x').fill('2');await page.locator('#map-y').fill('2');await page.locator('#map-area-length').fill('5');await page.locator('#map-area-origin').click();
 await page.getByRole('checkbox',{name:'Area target Near (2, 2)',exact:true}).check();await page.getByRole('checkbox',{name:'Area target Far (3, 2)',exact:true}).check();await page.locator('#map-area-confirm').click();
 await page.locator('#group-save-panel summary').click();const ca=page.getByRole('checkbox',{name:'Save target Guard (#'+a+')',exact:true}),cb=page.getByRole('checkbox',{name:'Save target Guard (#'+b+')',exact:true}),cc=page.getByRole('checkbox',{name:'Save target Other (#'+c+')',exact:true});
 const results=page.locator('#group-save-results'),review=page.locator('#group-save-review'),dc=page.locator('#group-save-dc'),ability=page.locator('#group-save-ability');
 await expect(review).toBeDisabled();await page.locator('#group-save-area').click();await expect(ca).toBeChecked();await expect(cb).toBeChecked();await expect(cc).not.toBeChecked();await cc.check();
 const ma=page.getByRole('spinbutton',{name:'Save modifier for Guard (#'+a+')',exact:true}),mb=page.getByRole('spinbutton',{name:'Save modifier for Guard (#'+b+')',exact:true});
 await ma.fill('15');await mb.fill('-101');await expect(review).toBeDisabled();await mb.fill('-11');await page.getByRole('spinbutton',{name:'Save modifier for Other (#'+c+')',exact:true}).fill('-2');await page.getByRole('combobox',{name:'Save roll mode for Other (#'+c+')',exact:true}).selectOption('advantage');await ability.selectOption('dexterity');await dc.fill('15');
 await page.evaluate(()=>{window.groupSaveCalls=0;crypto.getRandomValues=function(a){a.set([[0],[19],[7,16]][window.groupSaveCalls++]);return a}});
 const before=await read();await review.click();await expect(results).toContainText('Guard (#'+a+') · normal [1] +15 = 16 · success vs DC 15');await expect(results).toContainText('Guard (#'+b+') · normal [20] -11 = 9 · failure vs DC 15');await expect(results).toContainText('Other (#'+c+') · advantage [8, 17] -2 = 15 · success vs DC 15');expect(await page.evaluate(()=>window.groupSaveCalls)).toBe(3);expect(await read()).toEqual(before);
 await dc.fill('16');await expect(results.locator('li')).toHaveCount(0);await page.locator('#encounter-next').click();await expect(ca).not.toBeChecked();await expect(review).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#group-save-panel summary').click();await ca.check();await ma.fill('2');await dc.fill('5');await page.evaluate(()=>{crypto.getRandomValues=a=>{a.fill(4);return a}});
 const offlineBefore=await read();await review.click();await expect(results).toContainText('normal [5] +2 = 7 · success vs DC 5');expect(await read()).toEqual(offlineBefore);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('reviewed group saves copy only exact outcomes to a new damage draft, no implicit damage',async({page,context})=>{
 await create(page);
 await page.locator('#campaign-name').fill('Save effects');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Ferry');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),[a,b,c]=before.campaigns.campaigns[0].encounters[0].participants.map(p=>p.id);
 const damage=page.locator('#group-damage-panel'),saves=page.locator('#group-save-panel'),target=id=>page.getByRole('checkbox',{name:'Damage target '+(id===c?'Other':'Guard')+' (#'+id+')',exact:true}),outcome=id=>page.getByRole('combobox',{name:'Damage outcome for Guard (#'+id+')',exact:true}),chosen=page.locator('#group-save-success'),copy=page.locator('#group-save-to-damage');
 await damage.locator('summary').click();await target(c).check();await page.getByRole('checkbox',{name:'Resistance for Other (#'+c+')',exact:true}).check();await page.locator('#group-damage-base').fill('99');await page.getByRole('spinbutton',{name:'Rolled damage for Other (#'+c+')',exact:true}).fill('88');await page.locator('#group-damage-review').click();await expect(page.locator('#group-damage-apply')).toBeEnabled();
 await saves.locator('summary').click();await expect(copy).toBeDisabled();await page.getByRole('checkbox',{name:'Save target Guard (#'+a+')',exact:true}).check();await page.getByRole('checkbox',{name:'Save target Guard (#'+b+')',exact:true}).check();
 await page.evaluate(()=>{window.saveHandoffCalls=0;crypto.getRandomValues=a=>{a.fill([14,13][window.saveHandoffCalls++]);return a}});
 await page.locator('#group-save-review').click();await expect(copy).toBeDisabled();await chosen.selectOption('half');await expect(copy).toBeEnabled();await copy.click();
 await expect(target(a)).toBeChecked();await expect(target(b)).toBeChecked();await expect(target(c)).not.toBeChecked();await expect(outcome(a)).toHaveValue('half');await expect(outcome(b)).toHaveValue('full');await expect(page.getByRole('checkbox',{name:'Resistance for Other (#'+c+')',exact:true})).not.toBeChecked();await expect(page.locator('#group-damage-base')).toHaveValue('');await expect(page.getByRole('spinbutton',{name:'Rolled damage for Other (#'+c+')',exact:true})).toHaveValue('');await expect(page.locator('#group-damage-apply')).toBeDisabled();expect(await read()).toEqual(before);expect(await page.evaluate(()=>window.saveHandoffCalls)).toBe(2);
 await chosen.selectOption('none');await copy.click();await expect(outcome(a)).toHaveValue('none');await expect(outcome(b)).toHaveValue('full');
 await page.locator('#group-damage-base').fill('7');await page.locator('#group-damage-type').selectOption('fire');await page.locator('#group-damage-review').click();await expect(page.locator('#group-damage-results')).toContainText('7 fire → 0 after outcome → 0 after defenses');await expect(page.locator('#group-damage-results')).toContainText('7 fire → 7 after outcome → 7 after defenses');expect(await read()).toEqual(before);
 await page.locator('#group-save-dc').fill('16');await expect(copy).toBeDisabled();await page.locator('#encounter-next').click();await expect(copy).toBeDisabled();await expect(page.locator('#group-damage-apply')).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await saves.locator('summary').click();await expect(copy).toBeDisabled();
});

test('failed saves copy exact targets to a fresh condition draft without inferring effects',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Save conditions');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Dock');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),[a,b,c]=before.campaigns.campaigns[0].encounters[0].participants.map(p=>p.id);
 const conditions=page.locator('#group-condition-panel'),saves=page.locator('#group-save-panel'),target=id=>page.getByRole('checkbox',{name:'Condition target '+(id===c?'Other':'Guard')+' (#'+id+')',exact:true}),kind=page.locator('#group-condition-kind'),rounds=page.locator('#group-condition-rounds'),remove=page.locator('#group-condition-remove'),preview=page.locator('#group-condition-review'),confirm=page.locator('#group-condition-confirm'),copy=page.locator('#group-save-to-condition');
 await conditions.locator('summary').click();await target(c).check();await kind.selectOption('poisoned');await remove.check();await preview.click();await expect(confirm).toBeEnabled();
 await saves.locator('summary').click();await page.getByRole('checkbox',{name:'Save target Guard (#'+a+')',exact:true}).check();await page.getByRole('checkbox',{name:'Save target Guard (#'+b+')',exact:true}).check();
 await page.evaluate(()=>{crypto.getRandomValues=a=>{a.fill(19);return a}});
 await page.locator('#group-save-review').click();await expect(copy).toBeDisabled();
 await page.evaluate(()=>{window.conditionHandoffCalls=0;crypto.getRandomValues=a=>{a.fill([14,13][window.conditionHandoffCalls++]);return a}});
 await page.locator('#group-save-review').click();await expect(copy).toBeEnabled();await page.locator('#group-save-dc').fill('16');await expect(copy).toBeDisabled();
 await page.locator('#group-save-dc').fill('15');await page.evaluate(()=>{window.conditionHandoffCalls=0});await page.locator('#group-save-review').click();await copy.click();
 await expect(target(a)).not.toBeChecked();await expect(target(b)).toBeChecked();await expect(target(c)).not.toBeChecked();await expect(kind).toHaveValue('');await expect(rounds).toHaveValue('');await expect(remove).not.toBeChecked();await expect(preview).toBeDisabled();await expect(confirm).toBeDisabled();expect(await read()).toEqual(before);expect(await page.evaluate(()=>window.conditionHandoffCalls)).toBe(2);
 await kind.selectOption('poisoned');await rounds.fill('2');await preview.click();await expect(page.locator('#group-condition-changes')).toContainText('Guard (#'+b+') · absent → 2 rounds');await expect(page.locator('#group-condition-changes')).not.toContainText('Guard (#'+a+')');await confirm.click();
 const after=await read(),roster=after.campaigns.campaigns[0].encounters[0].participants;expect(roster[0]).toEqual(before.campaigns.campaigns[0].encounters[0].participants[0]);expect(roster[1].conditions).toEqual([['poisoned',2]]);expect(roster[2]).toEqual(before.campaigns.campaigns[0].encounters[0].participants[2]);await expect(copy).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await saves.locator('summary').click();await expect(copy).toBeDisabled();expect(await read()).toEqual(after);
});

test('reviewed group saves record one private session event without leaking or editing combat',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Private rolls');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 for(const [day,name] of [['2026-12-29','First session'],['2026-12-30','Second session']]){await page.locator('#session-date').fill(day);await page.locator('#session-title').fill(name);await page.getByRole('button',{name:'Add session'}).click()}
 await page.locator('#encounter-name').fill('Crossing');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['PRIVATE-guard','20'],['PRIVATE-guard','10']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),campaign=before.campaigns.campaigns[0],enc=campaign.encounters[0],[a,b]=enc.participants.map(p=>p.id),session=campaign.sessions.find(s=>s.title==='Second session');
 const saves=page.locator('#group-save-panel'),record=page.locator('#group-save-record'),choice=page.locator('#group-save-session');
 await saves.locator('summary').click();await expect(record).toBeDisabled();await page.getByRole('checkbox',{name:'Save target PRIVATE-guard (#'+a+')',exact:true}).check();await page.getByRole('checkbox',{name:'Save target PRIVATE-guard (#'+b+')',exact:true}).check();
 await page.evaluate(()=>{window.journalSaveCalls=0;crypto.getRandomValues=a=>{a.fill([14,13][window.journalSaveCalls++]);return a}});
 await page.locator('#group-save-review').click();await expect(record).toBeDisabled();await choice.selectOption(String(session.id));await expect(record).toBeEnabled();expect(await read()).toEqual(before);
 await record.click();await expect(record).toBeDisabled();const after=await read(),updated=after.campaigns.campaigns[0],saved=updated.sessions.find(s=>s.id===session.id);
 expect(saved.events).toHaveLength(1);expect(saved.events[0].profile).toEqual({title:'Group strength saves (DC 15)',world_time:'Round '+enc.round,notes:'PRIVATE-guard (#'+a+') · normal [15] +0 = 15 · success\nPRIVATE-guard (#'+b+') · normal [14] +0 = 14 · failure',quest:null,encounter:enc.id});
 expect(updated.encounters).toEqual(campaign.encounters);expect(updated.sessions.find(s=>s.id!==session.id)).toEqual(campaign.sessions.find(s=>s.id!==session.id));expect(after.characters).toEqual(before.characters);expect(await page.evaluate(()=>window.journalSaveCalls)).toBe(2);
 await page.locator('#player-preview-toggle').click();const player=await page.locator('#player-preview').textContent();expect(player).not.toContain('PRIVATE-guard');expect(player).not.toContain('Group strength saves');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();expect(await read()).toEqual(after);await saves.locator('summary').click();await expect(record).toBeDisabled();
});

test('ordinary group attacks use native independent kept dice and explicit AC, never damage targets',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Attack review');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative,ac] of [['Guard','20','15'],['Guard','15','15'],['Other','10','13'],['Mote','5','15']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.locator('#participant-ac').fill(ac);await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),roster=before.campaigns.campaigns[0].encounters[0].participants,[a,b,c,d]=roster.map(p=>p.id);
 const panel=page.locator('#group-attack-panel'),review=page.locator('#group-attack-review'),results=page.locator('#group-attack-results');
 const label=id=>roster.find(p=>p.id===id).name+' (#'+id+')',target=id=>page.getByRole('checkbox',{name:'Attack target '+label(id),exact:true}),mod=id=>page.getByRole('spinbutton',{name:'Attack modifier for '+label(id),exact:true}),ac=id=>page.getByRole('spinbutton',{name:'Attack effective AC for '+label(id),exact:true}),mode=id=>page.getByRole('combobox',{name:'Attack roll mode for '+label(id),exact:true});
 await panel.locator('summary').click();await expect(review).toBeDisabled();
 for(const p of roster){await target(p.id).check();await expect(ac(p.id)).toHaveValue(String(p.ac))}
 await mod(a).fill('100');await mod(b).fill('-100');await mod(c).fill('2');await mod(d).fill('1');await mode(c).selectOption('advantage');await mode(d).selectOption('disadvantage');await ac(c).fill('41');await expect(review).toBeDisabled();await ac(c).fill('15');await expect(review).toBeEnabled();
 await page.evaluate(()=>{window.groupAttackCalls=0;crypto.getRandomValues=a=>{a.set([[0],[19],[6,12],[12,19]][window.groupAttackCalls++]);return a}});
 await review.click();await expect(results).toContainText('Guard (#'+a+') · normal [1] kept 1 +100 = 101 · miss vs AC 15');await expect(results).toContainText('Guard (#'+b+') · normal [20] kept 20 -100 = -80 · critical vs AC 15');await expect(results).toContainText('Other (#'+c+') · advantage [7, 13] kept 13 +2 = 15 · hit vs AC 15');await expect(results).toContainText('Mote (#'+d+') · disadvantage [13, 20] kept 13 +1 = 14 · miss vs AC 15');expect(await page.evaluate(()=>window.groupAttackCalls)).toBe(4);expect(await read()).toEqual(before);
 await ac(c).fill('16');await expect(results.locator('li')).toHaveCount(0);await page.locator('#encounter-next').click();await expect(target(a)).not.toBeChecked();await expect(review).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await panel.locator('summary').click();await target(a).check();await mod(a).fill('1');await page.evaluate(()=>{crypto.getRandomValues=a=>{a.fill(13);return a}});
 const offlineBefore=await read();await review.click();await expect(results).toContainText('normal [14] kept 14 +1 = 15 · hit vs AC 15');expect(await read()).toEqual(offlineBefore);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('distinct rolled damage amounts preserve shared default, zero, stale rejection and exact paired reversal',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Separate damage');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','10'],['Other','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.locator('#participant-max').fill('20');await page.locator('#participant-hp').fill('20');await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),roster=before.campaigns.campaigns[0].encounters[0].participants,[a,b,c]=roster.map(p=>p.id);
 const panel=page.locator('#group-damage-panel'),review=page.locator('#group-damage-review'),apply=page.locator('#group-damage-apply'),undo=page.locator('#group-damage-undo'),results=page.locator('#group-damage-results');
 const label=id=>roster.find(p=>p.id===id).name+' (#'+id+')',target=id=>page.getByRole('checkbox',{name:'Damage target '+label(id),exact:true}),rolled=id=>page.getByRole('spinbutton',{name:'Rolled damage for '+label(id),exact:true}),outcome=id=>page.getByRole('combobox',{name:'Damage outcome for '+label(id),exact:true});
 await panel.locator('summary').click();for(const p of roster)await target(p.id).check();await page.locator('#group-damage-type').selectOption('fire');await page.locator('#group-damage-base').fill('9');
 await rolled(a).fill('10001');await expect(review).toBeDisabled();await rolled(a).fill('11');await outcome(a).selectOption('half');await page.getByRole('checkbox',{name:'Resistance for '+label(a),exact:true}).check();await rolled(b).fill('0');await expect(rolled(c)).toHaveValue('');
 await review.click();await expect(results).toContainText('Guard (#'+a+') · 11 fire → 5 after outcome → 2 after defenses');await expect(results).toContainText('Guard (#'+b+') · 0 fire → 0 after outcome → 0 after defenses');await expect(results).toContainText('Other (#'+c+') · 9 fire → 9 after outcome → 9 after defenses');expect(await read()).toEqual(before);
 await page.locator('#group-damage-base').fill('');await expect(review).toBeDisabled();await expect(apply).toBeDisabled();await rolled(c).fill('4');await expect(review).toBeEnabled();await review.click();await expect(results).toContainText('Other (#'+c+') · 4 fire → 4 after outcome → 4 after defenses');await apply.click();
 const after=await read();expect(after.campaigns.campaigns[0].encounters[0].participants.map(p=>p.hp)).toEqual([18,20,16]);await expect(undo).toBeEnabled();await undo.click();expect((await read()).campaigns.campaigns[0].encounters[0].participants.map(p=>p.hp)).toEqual([20,20,20]);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await panel.locator('summary').click();await expect(undo).toBeDisabled();expect((await read()).campaigns.campaigns[0].encounters[0].participants.map(p=>p.hp)).toEqual([20,20,20]);
});

test('ordinary attack hits copy into a fresh separate damage draft with critical flags and no implicit damage',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Attack damage');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','15'],['Other','10'],['Mote','5']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.locator('#participant-ac').fill('15');await page.locator('#participant-max').fill('20');await page.locator('#participant-hp').fill('20');await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),roster=before.campaigns.campaigns[0].encounters[0].participants,[a,b,c,d]=roster.map(p=>p.id),label=id=>roster.find(p=>p.id===id).name+' (#'+id+')';
 const attacks=page.locator('#group-attack-panel'),damage=page.locator('#group-damage-panel'),copy=page.locator('#group-attack-to-damage'),review=page.locator('#group-damage-review'),apply=page.locator('#group-damage-apply'),undo=page.locator('#group-damage-undo'),target=id=>page.getByRole('checkbox',{name:'Damage target '+label(id),exact:true}),rolled=id=>page.getByRole('spinbutton',{name:'Rolled damage for '+label(id),exact:true}),critical=id=>page.getByRole('checkbox',{name:'Critical (death-save rules) for '+label(id),exact:true});
 await damage.locator('summary').click();await target(d).check();await rolled(d).fill('19');await page.getByRole('checkbox',{name:'Resistance for '+label(d),exact:true}).check();await critical(d).check();await review.click();await expect(apply).toBeEnabled();
 await attacks.locator('summary').click();for(const id of [a,b,c])await page.getByRole('checkbox',{name:'Attack target '+label(id),exact:true}).check();await page.evaluate(()=>{crypto.getRandomValues=a=>{a.fill(0);return a}});await page.locator('#group-attack-review').click();await expect(copy).toBeDisabled();
 await page.evaluate(()=>{window.attackHandoffCalls=0;crypto.getRandomValues=a=>{a.fill([0,19,14][window.attackHandoffCalls++]);return a}});await page.locator('#group-attack-review').click();await expect(copy).toBeEnabled();
 const ac=page.getByRole('spinbutton',{name:'Attack effective AC for '+label(c),exact:true});await ac.fill('16');await expect(copy).toBeDisabled();await ac.fill('15');await page.evaluate(()=>{window.attackHandoffCalls=0});await page.locator('#group-attack-review').click();await copy.click();
 await expect(target(a)).not.toBeChecked();await expect(target(b)).toBeChecked();await expect(target(c)).toBeChecked();await expect(target(d)).not.toBeChecked();await expect(critical(b)).toBeChecked();await expect(critical(c)).not.toBeChecked();await expect(critical(d)).not.toBeChecked();await expect(rolled(d)).toHaveValue('');await expect(page.getByRole('checkbox',{name:'Resistance for '+label(d),exact:true})).not.toBeChecked();await expect(review).toBeDisabled();await expect(apply).toBeDisabled();expect(await read()).toEqual(before);expect(await page.evaluate(()=>window.attackHandoffCalls)).toBe(3);
 await rolled(b).fill('9');await expect(review).toBeDisabled();await rolled(c).fill('5');await page.locator('#group-damage-type').selectOption('fire');await review.click();await expect(page.locator('#group-damage-results')).toContainText('9 fire → 9 after outcome → 9 after defenses · critical death-save rule');await expect(page.locator('#group-damage-results')).toContainText('5 fire → 5 after outcome → 5 after defenses');expect(await read()).toEqual(before);
 await apply.click();expect((await read()).campaigns.campaigns[0].encounters[0].participants.map(p=>p.hp)).toEqual([20,11,15,20]);await expect(copy).toBeDisabled();await undo.click();expect((await read()).campaigns.campaigns[0].encounters[0].participants.map(p=>p.hp)).toEqual([20,20,20,20]);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await attacks.locator('summary').click();await expect(copy).toBeDisabled();
});

test('reviewed attacks append a private timeline event including misses and kept dice without damage',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Private attacks');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 for(const [day,name] of [['2026-12-29','First session'],['2026-12-30','Second session']]){await page.locator('#session-date').fill(day);await page.locator('#session-title').fill(name);await page.getByRole('button',{name:'Add session'}).click()}
 await page.locator('#encounter-name').fill('Crossing');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['PRIVATE-guard','20'],['PRIVATE-guard','10']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.locator('#participant-ac').fill('15');await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),campaign=before.campaigns.campaigns[0],enc=campaign.encounters[0],[a,b]=enc.participants.map(p=>p.id),session=campaign.sessions.find(s=>s.title==='Second session'),panel=page.locator('#group-attack-panel'),record=page.locator('#group-attack-record'),choice=page.locator('#group-attack-session');
 await panel.locator('summary').click();await expect(record).toBeDisabled();await page.getByRole('checkbox',{name:'Attack target PRIVATE-guard (#'+a+')',exact:true}).check();await page.getByRole('checkbox',{name:'Attack target PRIVATE-guard (#'+b+')',exact:true}).check();
 await page.getByRole('combobox',{name:'Attack roll mode for PRIVATE-guard (#'+b+')',exact:true}).selectOption('advantage');
 await page.evaluate(()=>{window.journalAttackCalls=0;crypto.getRandomValues=a=>{a.set([[0],[6,19]][window.journalAttackCalls++]);return a}});
 await page.locator('#group-attack-review').click();await expect(record).toBeDisabled();await choice.selectOption(String(session.id));await expect(record).toBeEnabled();expect(await read()).toEqual(before);
 await record.click();await expect(record).toBeDisabled();const after=await read(),updated=after.campaigns.campaigns[0],saved=updated.sessions.find(s=>s.id===session.id);
 expect(saved.events).toHaveLength(1);expect(saved.events[0].profile).toEqual({title:'Group attack review',world_time:'Round '+enc.round,notes:'PRIVATE-guard (#'+a+') · normal [1] kept 1 +0 = 1 · miss vs AC 15\nPRIVATE-guard (#'+b+') · advantage [7, 20] kept 20 +0 = 20 · critical vs AC 15',quest:null,encounter:enc.id});
 expect(updated.encounters).toEqual(campaign.encounters);expect(updated.sessions.find(s=>s.id!==session.id)).toEqual(campaign.sessions.find(s=>s.id!==session.id));expect(after.characters).toEqual(before.characters);expect(await page.evaluate(()=>window.journalAttackCalls)).toBe(2);
 await page.locator('#player-preview-toggle').click();const player=await page.locator('#player-preview').textContent();expect(player).not.toContain('PRIVATE-guard');expect(player).not.toContain('Group attack review');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();expect(await read()).toEqual(after);await panel.locator('summary').click();await expect(record).toBeDisabled();
});

test('closed group D20 panels avoid target DOM until opened and invalidate exact pending views on encounter changes',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Large encounter');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#participant-name').fill('Guard');await page.locator('#participant-quantity').fill('30');await page.getByRole('button',{name:'Add participant'}).click();await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),roster=before.campaigns.campaigns[0].encounters[0].participants,first=roster[0];
 expect(roster).toHaveLength(30);
 const saves=page.locator('#group-save-panel'),attacks=page.locator('#group-attack-panel'),saveRows=page.locator('[data-save-target]'),attackRows=page.locator('[data-attack-target]'),target=page.getByRole('checkbox',{name:'Save target '+first.name+' (#'+first.id+')',exact:true});
 await expect(saveRows).toHaveCount(0);await expect(attackRows).toHaveCount(0);
 await saves.locator('summary').click();await expect(saveRows).toHaveCount(30);await target.check();await page.locator('#group-save-dc').fill('10');await page.evaluate(()=>{crypto.getRandomValues=a=>{a.fill(9);return a}});await page.locator('#group-save-review').click();await expect(page.locator('#group-save-results')).toContainText('success');expect(await read()).toEqual(before);
 await saves.locator('summary').click();await saves.locator('summary').click();await expect(target).toBeChecked();await expect(page.locator('#group-save-results')).toContainText('success');
 await saves.locator('summary').click();await attacks.locator('summary').click();await expect(attackRows).toHaveCount(30);await attacks.locator('summary').click();
 await page.locator('#encounter-next').click();await expect(saveRows).toHaveCount(0);await expect(attackRows).toHaveCount(0);await saves.locator('summary').click();await expect(saveRows).toHaveCount(30);await expect(target).not.toBeChecked();await expect(page.locator('#group-save-results li')).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await expect(saveRows).toHaveCount(0);await expect(attackRows).toHaveCount(0);await attacks.locator('summary').click();await expect(attackRows).toHaveCount(30);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('GM health comparison chooses explicit snapshot and linked sheet IDs, never matches by twin name or writes',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Compare twins');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.getByRole('button',{name:'Save as new'}).click();await page.getByRole('button',{name:'Take one damage'}).click();const active=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).active);await page.locator('#party-character').selectOption(String(active));await page.locator('#party-link').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),initial=await read(),[a,b]=initial.characters.map(ch=>ch.id),members=initial.campaigns.campaigns[0].party;
 expect(members).toHaveLength(2);expect(initial.characters.map(ch=>ch.character.name)).toEqual(['Mira Thorn','Mira Thorn']);
 await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const id of [a,b]){await page.locator('#encounter-character').selectOption(String(id));await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#participant-clear').click();await page.locator('#participant-name').fill('Mira Thorn');await page.getByRole('button',{name:'Add participant'}).click();
 const before=await read(),e=before.campaigns.campaigns[0].encounters[0],first=e.participants.find(p=>p.source==='Character snapshot'&&p.hp===11),second=e.participants.find(p=>p.source==='Character snapshot'&&p.hp===10),memberB=members.find(m=>m.character_id===b);
 const panel=page.locator('#encounter-health-panel'),snapshot=page.locator('#compare-health-snapshot'),character=page.locator('#compare-health-character'),review=page.locator('#compare-health-review'),results=page.locator('#compare-health-results');
 await panel.locator('summary').click();await expect(snapshot.locator('option')).toHaveCount(3);await expect(character.locator('option')).toHaveCount(3);await expect(review).toBeDisabled();
 await snapshot.selectOption(String(first.id));await character.selectOption(String(memberB.id));await review.click();
 await expect(results).toContainText('Snapshot Mira Thorn (#'+first.id+') · 11 / 11 HP');await expect(results).toContainText('Sheet Mira Thorn (#'+b+') · 10 / 11 HP');await expect(page.locator('#compare-health-status')).toContainText('records differ');expect(await read()).toEqual(before);
 await snapshot.selectOption(String(second.id));await expect(results.locator('li')).toHaveCount(0);await review.click();await expect(page.locator('#compare-health-status')).toContainText('records');expect(await read()).toEqual(before);
 await page.locator('#encounter-start').click();await expect(results.locator('li')).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await panel.locator('summary').click();await expect(review).toBeDisabled();await snapshot.selectOption(String(first.id));await character.selectOption(String(memberB.id));const offline=await read();await review.click();await expect(results).toContainText('11 / 11 HP');expect(await read()).toEqual(offline);
});

test('explicit reviewed positive snapshot HP correction changes only chosen live sheet with native validation',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Correct twins');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.getByRole('button',{name:'Save as new'}).click();await page.getByRole('button',{name:'Take one damage'}).click();const active=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).active);await page.locator('#party-character').selectOption(String(active));await page.locator('#party-link').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),initial=await read(),[a,b]=initial.characters.map(ch=>ch.id),members=initial.campaigns.campaigns[0].party;
 await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const id of [a,b]){await page.locator('#encounter-character').selectOption(String(id));await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click()}
 const before=await read(),e=before.campaigns.campaigns[0].encounters[0],first=e.participants.find(p=>p.hp===11),second=e.participants.find(p=>p.hp===10),memberA=members.find(m=>m.character_id===a),memberB=members.find(m=>m.character_id===b);
 const panel=page.locator('#encounter-health-panel'),snapshot=page.locator('#compare-health-snapshot'),character=page.locator('#compare-health-character'),review=page.locator('#compare-health-review'),apply=page.locator('#compare-health-apply');
 await panel.locator('summary').click();await expect(apply).toBeDisabled();await snapshot.selectOption(String(first.id));await character.selectOption(String(memberB.id));await review.click();await expect(apply).toBeEnabled();expect(await read()).toEqual(before);
 await character.selectOption(String(memberA.id));await expect(apply).toBeDisabled();await character.selectOption(String(memberB.id));await review.click();
 page.once('dialog',d=>d.dismiss());await apply.click();expect(await read()).toEqual(before);await expect(apply).toBeEnabled();
 page.once('dialog',d=>d.accept());await apply.click();await expect(apply).toBeDisabled();const after=await read(),expected=structuredClone(before);expected.characters.find(ch=>ch.id===b).character.hp=11;expect(after).toEqual(expected);
 await review.click();await expect(apply).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await panel.locator('summary').click();
 await snapshot.selectOption(String(second.id));await character.selectOption(String(memberA.id));await review.click();await expect(apply).toBeEnabled();page.once('dialog',d=>d.accept());await apply.click();const final=await read();expected.characters.find(ch=>ch.id===a).character.hp=10;expect(final).toEqual(expected);
});

test('reviewed sheet HP correction can undo exactly once and stale encounter/reload invalidates receipt',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Health undo');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.locator('#encounter-name').fill('Gate');await page.getByRole('button',{name:'Create encounter'}).click();await page.locator('#encounter-character').selectOption('1');await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click();await page.locator('#encounter-start').click();await page.getByRole('button',{name:'Take one damage'}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),c=before.campaigns.campaigns[0],p=c.encounters[0].participants[0],m=c.party[0];
 const panel=page.locator('#encounter-health-panel'),snapshot=page.locator('#compare-health-snapshot'),character=page.locator('#compare-health-character'),review=page.locator('#compare-health-review'),apply=page.locator('#compare-health-apply'),undo=page.locator('#compare-health-undo');
 await panel.locator('summary').click();await snapshot.selectOption(String(p.id));await character.selectOption(String(m.id));await review.click();await expect(undo).toBeDisabled();
 page.once('dialog',d=>d.accept());await apply.click();await expect(undo).toBeEnabled();const applied=await read(),expected=structuredClone(before);expected.characters[0].character.hp=11;expect(applied).toEqual(expected);
 await undo.click();await expect(undo).toBeDisabled();expect(await read()).toEqual(before);
 await review.click();page.once('dialog',d=>d.accept());await apply.click();await expect(undo).toBeEnabled();await page.locator('#encounter-next').click();await expect(undo).toBeDisabled();expect((await read()).characters[0].character.hp).toBe(11);
 await page.getByRole('button',{name:'Take one damage'}).click();await review.click();page.once('dialog',d=>d.accept());await apply.click();await expect(undo).toBeEnabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await panel.locator('summary').click();await expect(undo).toBeDisabled();expect((await read()).characters[0].character.hp).toBe(11);
});

test('private current encounter status preview and offline text export are exact selected scope and read-only',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 await page.locator('#campaign-name').fill('Private report');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#encounter-name').fill('Private other encounter');await page.getByRole('button',{name:'Create encounter'}).click();await page.locator('#participant-name').fill('PRIVATE-unrelated');await page.getByRole('button',{name:'Add participant'}).click();
 await page.locator('#encounter-name').fill('Reviewed gate');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const [name,initiative] of [['Guard','20'],['Guard','10']]){await page.locator('#participant-name').fill(name);await page.locator('#participant-initiative').fill(initiative);await page.getByRole('button',{name:'Add participant'}).click()}await page.locator('#encounter-start').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),e=before.campaigns.campaigns[0].encounters.find(x=>x.name==='Reviewed gate'),[a,b]=e.participants.map(p=>p.id),panel=page.locator('#encounter-status-panel'),review=page.locator('#encounter-status-review'),download=page.locator('#encounter-status-download'),preview=page.locator('#encounter-status-preview');
 await panel.locator('summary').click();await expect(download).toBeDisabled();await review.click();await expect(preview).toContainText('PRIVATE GM');await expect(preview).toContainText('Round 1 · Turn: Guard (#'+a+')');await expect(preview).toContainText('▶ Guard (#'+a+')');await expect(preview).toContainText('• Guard (#'+b+')');await expect(preview).not.toContainText('PRIVATE-unrelated');expect(await read()).toEqual(before);
 await page.locator('#encounter-next').click();await expect(download).toBeDisabled();await expect(preview).toHaveText('');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await panel.locator('summary').click();await expect(download).toBeDisabled();await expect(preview).toHaveText('');await page.locator('#encounter-select').selectOption(String(e.id));await review.click();await expect(preview).toContainText('Round 1 · Turn: Guard (#'+b+')');const text=await preview.textContent(),offline=await read();
 const waiting=page.waitForEvent('download');await download.click();const file=await waiting;expect(file.suggestedFilename()).toBe('wayfarer-private-encounter-status.txt');const stream=await file.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);expect(Buffer.concat(chunks).toString()).toBe(text);expect(await read()).toEqual(offline);
 await page.locator('#encounter-outcome').fill('Safe crossing');await page.getByRole('button',{name:'Finish encounter',exact:true}).click();await expect(download).toBeDisabled();await review.click();await expect(preview).toContainText('Completed: Safe crossing');await expect(preview).toContainText('Last turn: Guard (#'+b+')');await expect(preview).not.toContainText('▶');
});

test('Reedwater authored alternate routes and clue cards support a private offline noncombat path',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});await context.setOffline(true);
 await page.locator('#sample-campaign-panel summary').click();page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),c=before.campaigns.campaigns[0];
 await expect(page.locator('#scene-list')).toContainText('Route A · Repair the rope');await expect(page.locator('#scene-list')).toContainText('Route B · Borrow the skiff');await expect(page.locator('#scene-list')).toContainText('Route C · Wait on high ground');await expect(page.locator('#scene-list')).toContainText('bypass the wolf');
 await page.getByRole('checkbox',{name:'Complete Route B · Borrow the skiff',exact:true}).check();
 await page.getByRole('button',{name:'Preview handout Dock notice',exact:true}).click();await expect(page.locator('#handout-preview')).toContainText('Spare rope');await expect(page.locator('#handout-preview')).not.toContainText('Tovin caused');
 await page.getByRole('button',{name:'Share handout Dock notice',exact:true}).click();
 await page.locator('#roster').selectOption({label:'Sable Reed · fighter'});await page.getByRole('button',{name:'Player tools',exact:true}).click();
 await page.getByRole('button',{name:'Show shared handout Dock notice',exact:true}).click();await expect(page.locator('#player-handout-preview')).toContainText('Spare rope');await expect(page.locator('#player-panel')).not.toContainText('Tovin caused');await expect(page.getByRole('button',{name:'Show shared handout Bell-house signal',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'DM tools',exact:true}).click();await page.locator('#timeline-session').selectOption(String(c.sessions[0].id));await page.locator('#timeline-title').fill('Skiff borrowed');await page.locator('#timeline-time').fill('Noon');await page.locator('#timeline-notes').fill('The party took the downstream route and left the wolf alone.');await page.getByRole('button',{name:'Add event',exact:true}).click();
 await expect(page.locator('#timeline-list')).toContainText('Skiff borrowed');
 await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.getByRole('checkbox',{name:'Complete Route B · Borrow the skiff',exact:true})).toBeChecked();
 await expect(page.getByRole('checkbox',{name:'Complete Route A · Repair the rope',exact:true})).not.toBeChecked();
 const after=await read();expect(after.campaigns.campaigns[0].encounters).toEqual(c.encounters);expect(after.characters).toEqual(before.characters);expect(after.campaigns.campaigns[0].rewards??[]).toEqual([]);
 await context.setOffline(false);
});

test('saved character readiness distinguishes optional and manual choices, follows selected sheets offline, and never edits them',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');await expect(page.locator('#readiness-empty')).toBeVisible();await expect(page.locator('#readiness-list')).toBeEmpty();
 await page.getByRole('button',{name:'Create character'}).click();
 const row=id=>page.locator('[data-readiness="'+id+'"]'),read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 const initial=await read();await expect(row('identity')).toContainText('Mira Thorn');await expect(row('abilities')).toContainText('generation method is not recorded');await expect(row('origin')).toContainText('Manual review');await expect(row('training')).toContainText('0 / 2 guided');await expect(row('equipment')).toContainText('0 inventory entries');await expect(row('spells')).toContainText('Not applicable');expect(await read()).toEqual(initial);
 await page.locator('#class-training input[value="0"]').check();await page.locator('#class-training input[value="3"]').check();await page.getByRole('button',{name:'Apply class skills'}).click();await expect(row('training')).toContainText('2 / 2 guided');
 await page.locator('#item').fill('Rope');await page.getByRole('button',{name:'Add',exact:true}).click();await expect(row('equipment')).toContainText('1 inventory entry');
 await page.locator('#name').fill('Neri');await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Save as new'}).click();await expect(row('identity')).toContainText('Neri');await expect(row('spells')).toContainText('0 /');await expect(row('spells')).not.toContainText('Not applicable');
 const before=await read();await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await expect(row('identity')).toContainText('Neri');expect(await read()).toEqual(before);
 await page.locator('#roster').selectOption({label:'Mira Thorn · fighter'});await expect(row('identity')).toContainText('Mira Thorn');await expect(row('training')).toContainText('2 / 2 guided');expect((await read()).characters).toEqual(before.characters);await context.setOffline(false);
});

test('readiness links focus the actual accessible controls without changing saved sheets',async({page})=>{
 await page.setViewportSize({width:390,height:844});await create(page);
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),initial=await read();
 for(const [label,target] of [['Identity','#name'],['Abilities','#ability-mode'],['Origin','#species'],['Equipment','#item']]){
  const button=page.getByRole('button',{name:'Open '+label,exact:true});await button.focus();await page.keyboard.press('Enter');await expect(page.locator(target)).toBeFocused();expect(await read()).toEqual(initial);
 }
 await page.locator('#training-form').locator('xpath=ancestor::details').locator('summary').click();await expect(page.locator('#training-form')).toBeHidden();await page.getByRole('button',{name:'Open Training',exact:true}).click();await expect(page.locator('#training-form')).toBeVisible();await expect(page.locator('#class-training input:not(:disabled)').first()).toBeFocused();expect(await read()).toEqual(initial);
 await expect(page.getByRole('button',{name:'Open Spellcasting',exact:true})).toHaveCount(0);
 await page.locator('#name').fill('Wizard draft');await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Save as new'}).click();const two=await read();
 await page.getByRole('button',{name:'Open Spellcasting',exact:true}).click();await expect(page.locator('#spell-search')).toBeFocused();expect(await read()).toEqual(two);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('guided new-character review is native, exact, cancelable and commits only a freshly reviewed independent sheet',async({page,context})=>{
 await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 const panel=page.locator('#new-character-review'),result=page.locator('#draft-review-result'),review=page.locator('#draft-review-button'),commit=page.locator('#draft-create'),read=()=>page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await panel.locator('summary').click();await expect(commit).toBeDisabled();const empty=await read();
 await review.click();await expect(result).toContainText('Mira Thorn');await expect(result).toContainText('HP 11/11');await expect(commit).toBeEnabled();expect(await read()).toBe(empty);
 await page.locator('#draft-cancel').click();await expect(result).toBeEmpty();await expect(commit).toBeDisabled();expect(await read()).toBe(empty);
 await page.locator('#ability-mode').selectOption('standard_array');await page.locator('.ability').first().fill('18');await review.click();await expect(commit).toBeDisabled();expect(await read()).toBe(empty);
 await page.locator('.ability').first().fill('15');await page.locator('#ability-mode').selectOption('manual');await review.click();await expect(commit).toBeEnabled();
 await page.locator('#name').fill('Sable');await expect(commit).toBeDisabled();await review.click();await expect(result).toContainText('Sable');await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 await context.setOffline(true);await page.reload();await panel.locator('summary').click();await expect(commit).toBeDisabled();await expect(result).toBeEmpty();expect(await read()).toBe(empty);
 await page.locator('#name').fill('Sable');await review.click();page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Sable');await expect(commit).toBeDisabled();
 const one=JSON.parse(await read());expect(one.characters).toHaveLength(1);
 await page.locator('#name').fill('Neri');await page.locator('#class').selectOption('cleric');await review.click();await expect(result).toContainText('Neri · cleric');expect(JSON.parse(await read())).toEqual(one);page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Neri');
 const two=JSON.parse(await read());expect(two.characters).toHaveLength(2);expect(two.characters[0]).toEqual(one.characters[0]);await expect(commit).toBeDisabled();
 await context.setOffline(false);
});
test('new-character review cannot bypass another tab’s newer saved collection',async({page,context})=>{
 await create(page);await page.locator('#new-character-review summary').click();await page.locator('#name').fill('New draft');await page.locator('#draft-review-button').click();await expect(page.locator('#draft-create')).toBeEnabled();
 const other=await context.newPage();await other.goto('./');await expect(other.locator('#status')).toHaveText('Saved ledger restored');await other.getByRole('button',{name:'Take one damage'}).click();await expect(other.locator('#hp')).toHaveText('10 / 11');
 const saved=await other.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));page.once('dialog',d=>d.accept());await page.locator('#draft-create').click();await expect(page.locator('#status')).toContainText('Reload before editing');expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(saved);expect(JSON.parse(saved).characters).toHaveLength(1);await other.close();
});

test('guided draft origin reviews native base-to-final changes and commits only the exact fresh choice',async({page,context})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),saved=await read();
 await page.locator('#name').fill('Neri');await page.locator('#class').selectOption('wizard');for(const [i,n] of [8,10,13,15,12,14].entries())await page.locator('.ability').nth(i).fill(String(n));
 await page.locator('#new-character-review summary').click();await page.locator('#draft-review-button').click();const commit=page.locator('#draft-create'),result=page.locator('#draft-review-result');
 await expect(commit).toBeEnabled();await page.locator('#draft-origin-review').click();await expect(commit).toBeDisabled();await expect(page.locator('#draft-origin-status')).toContainText('Copy the reviewed builder scores');
 await page.locator('#copy-base').click();await page.locator('#species').selectOption('elf');await page.locator('#lineage').selectOption('wood');await page.locator('#origin-background').selectOption('sage');await page.locator('#language1').selectOption('dwarvish');await page.locator('#language2').selectOption('dwarvish');await page.locator('.origin-bonus').nth(2).selectOption('1');await page.locator('.origin-bonus').nth(3).selectOption('2');await page.locator('#draft-origin-review').click();await expect(commit).toBeDisabled();await expect(page.locator('#draft-origin-status')).toContainText('different additional languages');
 await page.locator('#language2').selectOption('elvish');await page.locator('#draft-origin-review').click();await expect(commit).toBeEnabled();await expect(result).toContainText('Base: 8 / 10 / 13 / 15 / 12 / 14 · Final: 8 / 10 / 14 / 17 / 12 / 14');await expect(result).toContainText('Speed 35 ft');
 const prior=await result.textContent();await page.locator('#draft-origin-review').click();await expect(result).toHaveText(prior);expect(await read()).toEqual(saved);
 await page.locator('#language2').selectOption('orc');await expect(commit).toBeDisabled();await page.locator('#draft-origin-review').click();await expect(commit).toBeEnabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Neri');await expect(commit).toBeDisabled();
 const after=await read();expect(after.characters).toHaveLength(2);expect(after.characters[0]).toEqual(saved.characters[0]);expect(after.characters[1].character.scores).toEqual([8,10,14,17,12,14]);expect(after.characters[1].character.origin.languages).toEqual(['dwarvish','orc']);
 await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Neri');expect(await read()).toEqual(after);await context.setOffline(false);
});

test('draft class skills use the reviewed character and exclude already granted background training',async({page,context})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),original=await read();
 await page.locator('#name').fill('Draft scholar');await page.locator('#class').selectOption('wizard');await page.locator('#new-character-review summary').click();await page.locator('#draft-review-button').click();
 const commit=page.locator('#draft-create'),review=page.locator('#draft-training-review'),result=page.locator('#draft-training-status'),skill=name=>page.getByRole('checkbox',{name:'Draft class skill: '+name,exact:true});
 await expect(skill('Arcana')).toBeVisible();await expect(skill('History')).toBeVisible();await expect(page.locator('#draft-training-hint')).toContainText('Choose 2');
 await page.locator('#copy-base').click();await page.locator('#origin-background').selectOption('sage');await page.locator('.origin-bonus').nth(2).selectOption('1');await page.locator('.origin-bonus').nth(3).selectOption('2');await page.locator('#draft-origin-review').click();await expect(commit).toBeEnabled();
 await expect(skill('Arcana')).toHaveCount(0);await expect(skill('History')).toHaveCount(0);await expect(skill('Insight')).toBeVisible();
 await skill('Insight').check();await expect(commit).toBeDisabled();await review.click();await expect(result).toContainText('Choose exactly');await expect(commit).toBeDisabled();
 await skill('Investigation').check();await review.click();await expect(result).toContainText('Insight');await expect(result).toContainText('Investigation');await expect(commit).toBeEnabled();const previous=await result.textContent();await review.click();await expect(result).toHaveText(previous);expect(await read()).toEqual(original);
 await skill('Investigation').uncheck();await skill('Religion').check();await expect(commit).toBeDisabled();await review.click();await expect(result).toContainText('Religion');await expect(commit).toBeEnabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Draft scholar');
 const saved=await read();expect(saved.characters[0]).toEqual(original.characters[0]);expect(saved.characters[1].character.class_training).toEqual([6,14]);expect(saved.characters[1].character.origin.background).toBe('sage');
 await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Draft scholar');await expect(page.locator('#draft-training-panel')).toBeHidden();expect(await read()).toEqual(saved);await context.setOffline(false);
});

test('draft equipment preview applies exact manual gear and AC without spending gold or duplicating items',async({page,context})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),original=await read();
 await page.locator('#name').fill('Sable draft');await page.locator('#new-character-review summary').click();await page.locator('#draft-review-button').click();
 const commit=page.locator('#draft-create'),review=page.locator('#draft-gear-review'),status=page.locator('#draft-gear-status');
 await page.locator('#draft-gear-armor').selectOption('chain_mail');await page.locator('#draft-gear-shield').check();await page.locator('.draft-gear-name').nth(0).fill('Rope');await page.locator('.draft-gear-quantity').nth(0).fill('2');await page.locator('.draft-gear-weight').nth(0).fill('5');await page.locator('.draft-gear-name').nth(1).fill('Wooden token');
 await expect(commit).toBeDisabled();await page.locator('.draft-gear-quantity').nth(0).fill('0');await review.click();await expect(commit).toBeDisabled();await expect(status).toContainText('quantity');
 await page.locator('.draft-gear-quantity').nth(0).fill('2');await review.click();await expect(commit).toBeEnabled();await expect(status).toContainText('AC 18');await expect(status).toContainText('2 inventory entries');await expect(status).toContainText('10 lb known');await expect(status).toContainText('1 units unknown');
 const preview=await status.textContent();await review.click();await expect(status).toHaveText(preview);expect(await read()).toEqual(original);
 await page.locator('#draft-gear-shield').uncheck();await expect(commit).toBeDisabled();await review.click();await expect(status).toContainText('AC 16');await page.locator('#draft-gear-shield').check();await review.click();await expect(status).toContainText('AC 18');
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Sable draft');await expect(page.locator('#ac')).toHaveText('18');
 const saved=await read(),newSheet=saved.characters[1].character;expect(saved.characters[0]).toEqual(original.characters[0]);expect(newSheet.inventory).toHaveLength(2);expect(newSheet.inventory[0]).toMatchObject({name:'Rope',quantity:2,weight_hundredths:500});expect(newSheet.combat.coins).toEqual(original.characters[0].character.combat.coins);
 await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Sable draft');expect(await read()).toEqual(saved);await context.setOffline(false);
});

test('draft spell choices use native class limits, explicit preparation and preserve unspent slots',async({page,context})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),original=await read();
 await page.locator('#new-character-review summary').click();await page.locator('#draft-review-button').click();await expect(page.locator('#draft-spells-panel')).toBeHidden();
 await page.locator('#name').fill('Draft wizard');await page.locator('#class').selectOption('wizard');await page.locator('#draft-review-button').click();
 const commit=page.locator('#draft-create'),review=page.locator('#draft-spell-review'),status=page.locator('#draft-spell-status');
 await expect(page.locator('#draft-spells-panel')).toBeVisible();await expect(page.locator('#draft-spell-hint')).toContainText('3 cantrips');
 const choose=async name=>{await page.locator('#draft-spell-search').fill(name);await page.locator('#draft-spell-select').selectOption(name);await page.locator('#draft-spell-add').click();await expect(commit).toBeDisabled()};
 for(const name of ['Light','Fire Bolt','Mage Hand','Minor Illusion'])await choose(name);
 await review.click();await expect(status).toContainText('limit exceeded');await expect(commit).toBeDisabled();
 await page.getByRole('button',{name:'Remove draft spell Minor Illusion',exact:true}).click();await choose('Magic Missile');await review.click();await expect(status).toContainText('1/');await expect(status).toContainText('3/3 cantrips');await expect(status).toContainText('2 slots remaining');await expect(commit).toBeEnabled();
 const prior=await status.textContent();await review.click();await expect(status).toHaveText(prior);expect(await read()).toEqual(original);
 await page.getByRole('button',{name:'Remove draft spell Fire Bolt',exact:true}).click();await expect(commit).toBeDisabled();await review.click();await expect(status).toContainText('2/3 cantrips');await expect(commit).toBeEnabled();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Draft wizard');
 const saved=await read(),book=saved.characters[1].character.spellbook;expect(saved.characters[0]).toEqual(original.characters[0]);expect(book.entries.map(e=>e.name).sort()).toEqual(['Light','Mage Hand','Magic Missile']);expect(book.entries.every(e=>e.prepared)).toBe(true);expect(book.spent).toEqual([0,0,0,0,0,0,0,0,0]);expect(book.concentration).toBeNull();
 await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Draft wizard');expect(await read()).toEqual(saved);await context.setOffline(false);
});

test('complete draft confirmation can cancel without a write, then creates exactly one with a truthful receipt',async({page,context})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),original=await read();
 await page.locator('#name').fill('Final draft');await page.locator('#new-character-review summary').click();await page.locator('#draft-review-button').click();
 const commit=page.locator('#draft-create'),receipt=page.locator('#draft-created-receipt');
 page.once('dialog',async d=>{expect(d.message()).toContain('Final draft · fighter · level 1');expect(d.message()).toContain('Final scores:');expect(d.message()).toContain('Add one new character');await d.dismiss()});
 await commit.click();await expect(commit).toBeEnabled();await expect(receipt).toBeEmpty();expect(await read()).toEqual(original);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);
 page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Final draft');await expect(commit).toBeDisabled();
 const saved=await read();expect(saved.characters).toHaveLength(2);expect(saved.characters[0]).toEqual(original.characters[0]);expect(saved.active).toBe(original.next_id);await expect(receipt).toContainText('Created Final draft (#'+saved.active+') · Saved on this device.');
 await page.reload();await expect(page.locator('#sheet-name')).toHaveText('Final draft');await expect(receipt).toBeEmpty();expect(await read()).toEqual(saved);await context.setOffline(false);
});
test('complete draft receipt does not claim a quota-failed sheet is saved',async({page})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),original=await read();
 await page.locator('#name').fill('Unsaved draft');await page.locator('#new-character-review summary').click();await page.locator('#draft-review-button').click();
 await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('Full','QuotaExceededError')}});
 page.once('dialog',d=>d.accept());await page.locator('#draft-create').click();await expect(page.locator('#sheet-name')).toHaveText('Unsaved draft');await expect(page.locator('#draft-created-receipt')).toContainText('Not yet saved');await expect(page.locator('#recovery-panel')).toBeVisible();expect(await read()).toEqual(original);
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem});await page.getByRole('button',{name:'Retry saving'}).click();await expect(page.locator('#recovery-panel')).toBeHidden();expect((await read()).characters).toHaveLength(2);
});

test('save and explicitly resume private draft offline without replacing the existing ledger',async({page,context})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),draft=()=>page.evaluate(()=>localStorage.getItem('wayfarer:character-draft:v1')),original=await read();
 await page.locator('#name').fill('Resumable scholar');await page.locator('#class').selectOption('wizard');await page.locator('#new-character-review summary').click();await page.locator('#draft-review-button').click();
 await page.getByRole('checkbox',{name:'Draft class skill: Arcana',exact:true}).check();await page.getByRole('checkbox',{name:'Draft class skill: History',exact:true}).check();await page.locator('#draft-training-review').click();await page.locator('#draft-spell-search').fill('Light');await page.locator('#draft-spell-select').selectOption('Light');await page.locator('#draft-spell-add').click();await page.locator('#draft-spell-review').click();
 await page.locator('#save-character-draft').click();await expect(page.locator('#saved-draft-status')).toContainText('Private draft saved');const raw=await draft(),doc=JSON.parse(raw);expect(doc.identity.name).toBe('Resumable scholar');expect(doc.training).toEqual([2,5]);expect(doc.spells).toEqual(['Light']);expect(doc).not.toHaveProperty('sheet');expect(doc).not.toHaveProperty('collection');expect(await read()).toEqual(original);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#new-character-review summary').click();await expect(page.locator('#draft-create')).toBeDisabled();await expect(page.locator('#resume-character-draft')).toBeEnabled();await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn');
 // The actual saved ledger may change before resuming; rebuild the scope.
 await page.getByRole('button',{name:'Take one damage'}).click();const updated=await read();
 await page.locator('#resume-character-draft').click();await expect(page.locator('#saved-draft-status')).toContainText('revalidated');await expect(page.locator('#name')).toHaveValue('Resumable scholar');await expect(page.getByRole('checkbox',{name:'Draft class skill: Arcana',exact:true})).toBeChecked();await expect(page.locator('#draft-spell-list')).toContainText('Light');await expect(page.locator('#draft-create')).toBeEnabled();expect(await read()).toEqual(updated);
 page.once('dialog',d=>d.accept());await page.locator('#draft-create').click();await expect(page.locator('#sheet-name')).toHaveText('Resumable scholar');const saved=await read();expect(saved.characters[0]).toEqual(updated.characters[0]);expect(saved.characters[1].character.class_training).toEqual([2,5]);expect(saved.characters[1].character.spellbook.entries).toEqual([{name:'Light',prepared:true}]);expect(await draft()).toBeNull();await context.setOffline(false);
});
test('invalid saved draft is preserved for explicit discard without changing character collection',async({page})=>{
 await create(page);const before=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));await page.evaluate(()=>localStorage.setItem('wayfarer:character-draft:v1','{"version":999}'));await page.reload();await page.locator('#new-character-review summary').click();
 await page.locator('#resume-character-draft').click();await expect(page.locator('#saved-draft-status')).toContainText('Invalid saved character draft');await expect(page.locator('#draft-create')).toBeDisabled();expect(await page.evaluate(()=>localStorage.getItem('wayfarer:character-draft:v1'))).toBe('{"version":999}');
 page.once('dialog',d=>d.dismiss());await page.locator('#discard-character-draft').click();expect(await page.evaluate(()=>localStorage.getItem('wayfarer:character-draft:v1'))).toBe('{"version":999}');
 page.once('dialog',d=>d.accept());await page.locator('#discard-character-draft').click();await expect(page.locator('#saved-draft-status')).toContainText('No saved draft');expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(before);
});

test('guided lifecycle rehearsal creates two independent draft characters, plays, advances and restores offline',async({page,context,browser})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),commit=page.locator('#draft-create'),review=page.locator('#draft-review-button');
 await page.locator('#new-character-review summary').click();await page.locator('#name').fill('Sable River');await review.click();await page.getByRole('checkbox',{name:'Draft class skill: Acrobatics',exact:true}).check();await page.getByRole('checkbox',{name:'Draft class skill: Athletics',exact:true}).check();await page.locator('#draft-training-review').click();
 await page.locator('#draft-gear-armor').selectOption('chain_mail');await page.locator('#draft-gear-shield').check();await page.locator('.draft-gear-name').nth(0).fill('Rope');await page.locator('.draft-gear-weight').nth(0).fill('5');await page.locator('#draft-gear-review').click();await expect(page.locator('#draft-gear-status')).toContainText('AC 18');
 page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Sable River');await expect(page.locator('#ac')).toHaveText('18');await expect(page.locator('#draft-created-receipt')).toContainText('Saved on this device');
 await page.getByRole('button',{name:'Take one damage'}).click();await expect(page.locator('#hp')).toHaveText('10 / 11');await page.locator('#level').fill('2');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview level change'}).click();await expect(page.locator('#current-level')).toHaveValue('2');const one=await read();
 await page.locator('#name').fill('Neri Vale');await page.locator('#class').selectOption('wizard');for(const [i,n] of [8,10,13,15,12,14].entries())await page.locator('.ability').nth(i).fill(String(n));
 await review.click();await page.locator('#copy-base').click();await page.locator('#species').selectOption('elf');await page.locator('#lineage').selectOption('wood');await page.locator('#origin-background').selectOption('sage');await page.locator('.origin-bonus').nth(2).selectOption('1');await page.locator('.origin-bonus').nth(3).selectOption('2');await page.locator('#draft-origin-review').click();await expect(commit).toBeEnabled();
 await page.getByRole('checkbox',{name:'Draft class skill: Insight',exact:true}).check();await page.getByRole('checkbox',{name:'Draft class skill: Religion',exact:true}).check();await page.locator('#draft-training-review').click();await expect(commit).toBeEnabled();
 for(const name of ['Light','Magic Missile']){await page.locator('#draft-spell-search').fill(name);await page.locator('#draft-spell-select').selectOption(name);await page.locator('#draft-spell-add').click()}
 await page.locator('#draft-spell-review').click();await page.locator('#save-character-draft').click();await expect(page.locator('#saved-draft-status')).toContainText('Private draft saved');expect(await read()).toEqual(one);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await context.setOffline(true);await page.reload();await page.locator('#new-character-review summary').click();await page.locator('#resume-character-draft').click();await expect(page.locator('#saved-draft-status')).toContainText('revalidated');
 page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#sheet-name')).toHaveText('Neri Vale');await expect(page.locator('#slot-1')).toHaveText('2 / 2');
 await page.getByRole('button',{name:'Cast Magic Missile',exact:true}).click();await expect(page.locator('#slot-1')).toHaveText('1 / 2');await page.locator('#level').fill('2');page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview level change'}).click();await expect(page.locator('#current-level')).toHaveValue('2');
 const played=await read();expect(played.characters).toHaveLength(2);expect(played.characters[0]).toEqual(one.characters[0]);expect(played.characters[1].character.class_training).toEqual([6,14]);expect(played.characters[1].character.spellbook.entries.map(e=>e.name).sort()).toEqual(['Light','Magic Missile']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const downloading=page.waitForEvent('download');await page.locator('#export-collection').click();const stream=await(await downloading).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const bytes=Buffer.concat(chunks);expect(JSON.parse(bytes.toString())).toEqual(played);expect(JSON.parse(bytes.toString())).not.toHaveProperty('draft');
 const separate=await browser.newContext({viewport:{width:390,height:844}});try{
  const other=await separate.newPage();await other.goto(page.url());await expect(other.locator('#status')).toHaveText('Ready · create your character');
  other.once('dialog',d=>d.accept());await other.locator('#import-collection').setInputFiles({name:'played.json',mimeType:'application/json',buffer:bytes});await expect(other.locator('#sheet-name')).toHaveText('Neri Vale');
  await expect.poll(()=>other.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);await separate.setOffline(true);await other.reload();await expect(other.locator('#sheet-name')).toHaveText('Neri Vale');expect(await other.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')))).toEqual(played);
 }finally{await separate.close();await context.setOffline(false)}
});
test('advancement spell review distinguishes capacity from actually remaining slots and cancels without a write',async({page,context})=>{
 await create(page);await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Update character'}).click();
 await addSpell(page,'Magic Missile');await page.getByRole('button',{name:'Cast Magic Missile',exact:true}).click();
 await expect(page.locator('#slot-1')).toHaveText('1 / 2');
 const read=()=>page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1')),before=await read();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  await page.locator('#level').fill('3');
  const confirmReview=async dialog=>{
   expect(dialog.message()).toContain('Tracked slot capacity L1 × 2 → L1 × 4, L2 × 2');
   expect(dialog.message()).toContain('Tracked slots remaining L1 × 1 → L1 × 3, L2 × 2');
   expect(dialog.message()).toContain('Prepared spells 1/4 → 1/6');
   expect(dialog.message()).toContain('Highest tracked slot 1 → 2');
  };
  page.once('dialog',async d=>{await confirmReview(d);await d.dismiss()});await page.locator('#progression-preview').click();
  expect(await read()).toBe(before);await expect(page.locator('#slot-1')).toHaveText('1 / 2');
  page.once('dialog',async d=>{await confirmReview(d);await d.accept()});await page.locator('#progression-preview').click();
  await expect(page.locator('#slot-1')).toHaveText('3 / 4');await expect(page.locator('#slot-2')).toHaveText('2 / 2');
  await page.reload();await expect(page.locator('#slot-1')).toHaveText('3 / 4');await expect(page.locator('#slot-2')).toHaveText('2 / 2');
 }finally{await context.setOffline(false)}
});
test('advancement combat review reports exact duplicate weapon rows and saves only after approval',async({page,context})=>{
 await create(page);await page.locator('#weapon').selectOption({label:'Longsword'});await page.locator('#weapon-versatile').uncheck();await page.getByRole('button',{name:'Add attack'}).click();
 await page.locator('#weapon-versatile').check();await page.locator('#weapon-magic').selectOption('1');await page.getByRole('button',{name:'Add attack'}).click();
 const attacks=page.locator('#attack-list .attack-row'),read=()=>page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await expect(attacks).toHaveCount(2);await expect(attacks.nth(0)).toContainText('Longsword · +4 to hit · 1d8+2');await expect(attacks.nth(1)).toContainText('Longsword · +5 to hit · 1d10+3');
 const before=await read();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{
  const review=d=>{expect(d.message()).toContain('Attack 1 · Longsword attack bonus 4 → 5');expect(d.message()).toContain('Attack 2 · Longsword attack bonus 5 → 6');expect(d.message()).toContain('Strength saving throw 4 → 5');expect(d.message()).not.toContain('Longsword damage')};
  await page.locator('#level').fill('5');page.once('dialog',async d=>{review(d);await d.dismiss()});await page.locator('#progression-preview').click();expect(await read()).toBe(before);
  page.once('dialog',async d=>{review(d);await d.accept()});await page.locator('#progression-preview').click();await expect(attacks.nth(0)).toContainText('Longsword · +5 to hit');await expect(attacks.nth(1)).toContainText('Longsword · +6 to hit');
  const after=JSON.parse(await read());expect(after.characters[0].character.combat.attacks).toEqual(JSON.parse(before).characters[0].character.combat.attacks);
  await page.reload();await expect(attacks.nth(0)).toContainText('Longsword · +5 to hit');await expect(attacks.nth(1)).toContainText('Longsword · +6 to hit');
 }finally{await context.setOffline(false)}
});
test('native advancement readiness distinguishes starting-class feats and available independent subclasses',async({page,context})=>{
 await create(page);await page.locator('.ability').nth(3).fill('13');await page.getByRole('button',{name:'Update character'}).click();await expect(page.locator('#status')).toHaveText('Saved on this device');await page.locator('#subclass-panel summary').click();const summary=page.locator('#subclass-readiness'),feat=page.locator('#feat-summary'),champion=page.getByRole('button',{name:'Choose Champion'}),evoker=page.getByRole('button',{name:'Choose Evoker'});
 await expect(summary).toContainText('0 available');await expect(champion).toBeDisabled();await expect(feat).toContainText('0 / 0');
 await page.locator('#multiclass-panel summary').click();await page.locator('#level').fill('5');await page.locator('.additional-class[data-class="wizard"]').fill('2');
 page.once('dialog',d=>d.accept());await page.locator('#multiclass-apply').click();await expect(summary).toContainText('1 available');await expect(champion).toBeEnabled();await expect(evoker).toBeDisabled();await expect(feat).toContainText('0 / 0');
 await champion.click();await expect(summary).toContainText('0 available');await page.locator('#level').fill('7');await page.locator('.additional-class[data-class="wizard"]').fill('3');page.once('dialog',d=>d.accept());await page.locator('#multiclass-apply').click();await expect(summary).toContainText('1 available');await expect(evoker).toBeEnabled();await expect(feat).toContainText('Unclaimed: 4');
 await page.locator('#feat-kind').selectOption('manual');await page.locator('#feat-manual-name').fill('Original GM choice');page.once('dialog',d=>d.accept());await page.locator('#feat-apply').click();await expect(feat).toContainText('1 / 1');await expect(page.locator('#feat-apply')).toBeDisabled();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await expect(feat).toContainText('1 / 1');await page.locator('#subclass-panel summary').click();await expect(summary).toContainText('1 available');await expect(evoker).toBeEnabled();page.once('dialog',d=>d.accept());await page.locator('#feat-undo').click();await expect(feat).toContainText('Unclaimed: 4');}finally{await context.setOffline(false)}
});
test('guided advancement is exact, cancelable, offline and bound to selected saved identity',async({page,context})=>{
 await create(page);await page.getByRole('button',{name:'Save as new'}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read();
 expect(before.characters).toHaveLength(2);expect(before.characters[0].character.name).toBe(before.characters[1].character.name);
 await page.locator('#advancement-draft-panel summary').click();const review=page.locator('#advancement-draft-review'),commit=page.locator('#advancement-draft-commit'),cancel=page.locator('#advancement-draft-cancel'),result=page.locator('#advancement-draft-result');
 await page.locator('#level').fill('4');await page.locator('#xp').fill('2700');await review.click();await expect(result).toContainText('Level 1 → 4');await expect(result).toContainText('#'+before.active);await expect(commit).toBeEnabled();expect(await read()).toEqual(before);
 await page.locator('#level').fill('5');await expect(commit).toBeDisabled();await review.click();await expect(result).toContainText('Level 1 → 5');await cancel.click();await expect(commit).toBeDisabled();expect(await read()).toEqual(before);
 await page.locator('#level').fill('4');await review.click();await expect(commit).toBeEnabled();await page.locator('#roster').selectOption(String(before.characters[0].id));await expect(commit).toBeDisabled();
 await page.locator('#roster').selectOption(String(before.active));await page.locator('#level').fill('4');await page.locator('#xp').fill('2700');await review.click();await expect(commit).toBeEnabled();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{page.once('dialog',d=>d.accept());await commit.click();await expect(commit).toBeDisabled();await expect(page.locator('#current-level')).toHaveValue('4');const saved=await read();expect(saved.characters[0]).toEqual(before.characters[0]);expect(saved.characters[1].character.progression).toEqual({level:4,experience:2700});
 await page.reload();await expect(page.locator('#current-level')).toHaveValue('4');expect(await read()).toEqual(saved);
 }finally{await context.setOffline(false)}
});
test('guided advancement cannot overwrite a newer saved collection from another tab',async({page,context})=>{
 await create(page);await page.locator('#advancement-draft-panel summary').click();await page.locator('#level').fill('3');await page.locator('#advancement-draft-review').click();await expect(page.locator('#advancement-draft-commit')).toBeEnabled();
 const other=await context.newPage();await other.goto('./');await expect(other.locator('#status')).toHaveText('Saved ledger restored');await other.getByRole('button',{name:'Take one damage'}).click();
 const saved=await other.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));page.once('dialog',d=>d.accept());await page.locator('#advancement-draft-commit').click();await expect(page.locator('#status')).toContainText('Reload before editing');
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(saved);await other.close();
});
test('guided subclass review uses the native new class level and applies only once when committed',async({page,context})=>{
 await create(page);await page.locator('#weapon').selectOption({label:'Longsword'});await page.getByRole('button',{name:'Add attack'}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read();
 await page.locator('#advancement-draft-panel summary').click();const review=page.locator('#advancement-draft-review'),commit=page.locator('#advancement-draft-commit'),sub=page.locator('#advancement-subclass-review'),result=page.locator('#advancement-subclass-result');
 await page.locator('#level').fill('2');await review.click();await expect(sub).toBeDisabled();await expect(page.locator('#advancement-subclass-hint')).toContainText('No available');
 await page.locator('#level').fill('3');await expect(commit).toBeDisabled();await review.click();await expect(sub).toBeEnabled();await page.locator('#advancement-subclass-choice').selectOption('champion');await sub.click();
 await expect(result).toContainText('Reviewed Champion');await expect(result).toContainText('critical threshold 20 → 19');await expect(commit).toBeEnabled();const prior=await result.textContent();await sub.click();await expect(result).toHaveText(prior);expect(await read()).toEqual(before);
 await page.locator('#advancement-subclass-skip').click();await expect(result).toHaveText('');await expect(commit).toBeEnabled();await sub.click();await expect(result).toContainText('Reviewed Champion');expect(await read()).toEqual(before);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#current-level')).toHaveValue('3');await expect(page.locator('#attack-list')).toContainText('Critical: natural 19–20');
 const saved=await read();expect(saved.characters).toHaveLength(1);expect(saved.characters[0].character.subclasses).toEqual(['champion']);await page.reload();await expect(page.locator('#current-level')).toHaveValue('3');expect(await read()).toEqual(saved);
 }finally{await context.setOffline(false)}
});
test('guided feat review starts from reviewed subclass and level without stacking ability increases',async({page,context})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),score=before.characters[0].character.scores[0];
 await page.locator('#advancement-draft-panel summary').click();const commit=page.locator('#advancement-draft-commit'),review=page.locator('#advancement-feat-review'),result=page.locator('#advancement-feat-result');
 await page.locator('#level').fill('4');await page.locator('#advancement-draft-review').click();await page.locator('#advancement-subclass-choice').selectOption('champion');await page.locator('#advancement-subclass-review').click();
 await expect(page.locator('#advancement-feat-level')).toHaveValue('4');await page.locator('#advancement-feat-kind').selectOption('asi');await page.locator('#advancement-feat-ability-a').selectOption('0');await page.locator('#advancement-feat-ability-b').selectOption('0');await review.click();
 await expect(result).toContainText('Strength '+score+' → '+(score+2));await expect(commit).toBeEnabled();const prior=await result.textContent();await review.click();await expect(result).toHaveText(prior);expect(await read()).toEqual(before);
 await page.locator('#advancement-feat-kind').selectOption('alert');await expect(commit).toBeDisabled();await review.click();await expect(result).toContainText('Alert');await expect(commit).toBeEnabled();
 await page.locator('#advancement-feat-kind').selectOption('asi');await expect(commit).toBeDisabled();await review.click();await expect(result).toContainText('Strength '+score+' → '+(score+2));
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#current-level')).toHaveValue('4');const saved=await read(),hero=saved.characters[0].character;expect(hero.scores[0]).toBe(score+2);expect(hero.subclasses).toEqual(['champion']);expect(hero.feat_decisions).toEqual([{level:4,choice:{kind:'asi',bonuses:[2,0,0,0,0,0]}}]);await page.reload();await expect(page.locator('#current-level')).toHaveValue('4');expect(await read()).toEqual(saved);}finally{await context.setOffline(false)}
});
test('guided advancement changes explicit prepared spells but preserves existing reference, spent slot and concentration',async({page,context})=>{
 await create(page);await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Update character'}).click();
 await addSpell(page,'Fog Cloud');await addSpell(page,'Magic Missile');await page.getByRole('button',{name:'Cast Fog Cloud',exact:true}).click();
 await expect(page.locator('#slot-1')).toHaveText('1 / 2');await expect(page.locator('#concentration')).toHaveText('Concentration: Fog Cloud');
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read();
 await page.locator('#advancement-draft-panel summary').click();await page.locator('#level').fill('3');await page.locator('#advancement-draft-review').click();
 await expect(page.locator('#advancement-spell-panel')).toBeVisible();await expect(page.locator('#advancement-spell-list')).toContainText('Magic Missile');
 const commit=page.locator('#advancement-draft-commit'),result=page.locator('#advancement-spell-result'),review=page.locator('#advancement-spell-review');
 await page.getByRole('button',{name:'Remove advancement spell Magic Missile',exact:true}).click();await expect(commit).toBeDisabled();
 await page.locator('#advancement-spell-search').fill('Shield');await page.locator('#advancement-spell-select').selectOption('Shield');await page.locator('#advancement-spell-add').click();await review.click();
 await expect(result).toContainText('5 slots remaining');await expect(result).toContainText('concentration Fog Cloud');await expect(commit).toBeEnabled();const prior=await result.textContent();await review.click();await expect(result).toHaveText(prior);expect(await read()).toEqual(before);
 await page.locator('#advancement-spell-skip').click();await expect(commit).toBeEnabled();await expect(page.locator('#advancement-spell-list')).toContainText('Magic Missile');await page.getByRole('button',{name:'Remove advancement spell Magic Missile',exact:true}).click();await page.locator('#advancement-spell-search').fill('Shield');await page.locator('#advancement-spell-select').selectOption('Shield');await page.locator('#advancement-spell-add').click();await review.click();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#current-level')).toHaveValue('3');await expect(page.locator('#slot-1')).toHaveText('3 / 4');await expect(page.locator('#slot-2')).toHaveText('2 / 2');await expect(page.locator('#concentration')).toHaveText('Concentration: Fog Cloud');
 const saved=await read(),book=saved.characters[0].character.spellbook;expect(book.entries.map(e=>e.name).sort()).toEqual(['Fog Cloud','Magic Missile','Shield']);expect(book.entries.filter(e=>e.prepared).map(e=>e.name).sort()).toEqual(['Fog Cloud','Shield']);expect(book.spent).toEqual(before.characters[0].character.spellbook.spent);expect(book.concentration).toBe('Fog Cloud');
 await page.reload();await expect(page.locator('#slot-1')).toHaveText('3 / 4');expect(await read()).toEqual(saved);
 }finally{await context.setOffline(false)}
});
test('reviewed advancement confirmation preserves other characters and linked encounter snapshots',async({page,context})=>{
 await create(page);await page.locator('#campaign-name').fill('Private advancement');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.getByRole('button',{name:'Save as new'}).click();const active=await page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')).active);
 await page.locator('#party-character').selectOption(String(active));await page.locator('#party-link').click();await page.locator('#encounter-name').fill('Original encounter');await page.getByRole('button',{name:'Create encounter'}).click();
 await page.locator('#encounter-character').selectOption(String(active));await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read();
 await page.locator('#advancement-draft-panel summary').click();await page.locator('#level').fill('4');await page.locator('#xp').fill('2700');await page.locator('#advancement-draft-review').click();
 await page.locator('#advancement-subclass-choice').selectOption('champion');await page.locator('#advancement-subclass-review').click();await page.locator('#advancement-feat-kind').selectOption('alert');await page.locator('#advancement-feat-review').click();
 const commit=page.locator('#advancement-draft-commit'),receipt=page.locator('#advancement-draft-receipt');
 page.once('dialog',async d=>{expect(d.message()).toContain('Mira Thorn (#'+active+')');expect(d.message()).toContain('Level 1 → 4');expect(d.message()).toContain('Linked campaign snapshots remain unchanged');await d.dismiss()});await commit.click();
 await expect(commit).toBeEnabled();await expect(receipt).toBeEmpty();expect(await read()).toEqual(before);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{page.once('dialog',d=>d.accept());await commit.click();await expect(receipt).toContainText('Updated Mira Thorn (#'+active+') · Saved on this device.');
 const after=await read();expect(after.active).toBe(active);expect(after.next_id).toBe(before.next_id);expect(after.characters[0]).toEqual(before.characters[0]);expect(after.characters[1].character.subclasses).toEqual(['champion']);expect(after.characters[1].character.feat_decisions).toEqual([{level:4,choice:{kind:'alert'}}]);expect(after.campaigns).toEqual(before.campaigns);expect(after.library).toEqual(before.library);
 await page.reload();await expect(page.locator('#current-level')).toHaveValue('4');await expect(receipt).toBeEmpty();expect(await read()).toEqual(after);
 }finally{await context.setOffline(false)}
});
test('advancement receipt distinguishes a quota-failed candidate from saved advancement',async({page})=>{
 await create(page);const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read();
 await page.locator('#advancement-draft-panel summary').click();await page.locator('#level').fill('3');await page.locator('#advancement-draft-review').click();
 await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('Full','QuotaExceededError')}});
 page.once('dialog',d=>d.accept());await page.locator('#advancement-draft-commit').click();await expect(page.locator('#current-level')).toHaveValue('3');
 await expect(page.locator('#advancement-draft-receipt')).toContainText('Not yet saved');await expect(page.locator('#recovery-panel')).toBeVisible();expect(await read()).toEqual(before);
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem});await page.getByRole('button',{name:'Retry saving'}).click();await expect(page.locator('#recovery-panel')).toBeHidden();expect((await read()).characters[0].character.progression.level).toBe(3);
});
test('one exact reviewed advancement undo restores prior sheet offline and expires on later gameplay',async({page,context})=>{
 await create(page);await page.locator('#campaign-name').fill('Undo fixture');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),before=await read(),undo=page.locator('#advancement-undo'),receipt=page.locator('#advancement-draft-receipt');
 await page.locator('#advancement-draft-panel summary').click();
 const advance=async()=>{await page.locator('#level').fill('3');await page.locator('#advancement-draft-review').click();page.once('dialog',d=>d.accept());await page.locator('#advancement-draft-commit').click();await expect(undo).toBeEnabled();await expect(page.locator('#current-level')).toHaveValue('3')};
 await advance();const after=await read();
 page.once('dialog',async d=>{expect(d.message()).toContain('Undo the exact last reviewed advancement');expect(d.message()).toContain('Level 3 → 1');await d.dismiss()});await undo.click();expect(await read()).toEqual(after);await expect(undo).toBeEnabled();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{page.once('dialog',d=>d.accept());await undo.click();await expect(receipt).toContainText('Restored Mira Thorn');await expect(undo).toBeDisabled();expect(await read()).toEqual(before);
 await advance();await page.getByRole('button',{name:'Take one damage'}).click();await expect(undo).toBeDisabled();const played=await read();expect(played.characters[0].character.progression.level).toBe(3);
 await page.reload();await expect(page.locator('#current-level')).toHaveValue('3');await page.locator('#advancement-draft-panel summary').click();await expect(undo).toBeDisabled();expect(await read()).toEqual(played);
 }finally{await context.setOffline(false)}
});
test('undurable advancement or newer tab state cannot receive an unsafe undo',async({page,context})=>{
 await create(page);await page.locator('#advancement-draft-panel summary').click();await page.locator('#level').fill('3');await page.locator('#advancement-draft-review').click();
 await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('Full','QuotaExceededError')}});
 page.once('dialog',d=>d.accept());await page.locator('#advancement-draft-commit').click();await expect(page.locator('#advancement-undo')).toBeDisabled();await expect(page.locator('#advancement-draft-receipt')).toContainText('Not yet saved');
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem});await page.getByRole('button',{name:'Retry saving'}).click();
 await page.locator('#level').fill('4');await page.locator('#advancement-draft-review').click();page.once('dialog',d=>d.accept());await page.locator('#advancement-draft-commit').click();await expect(page.locator('#advancement-undo')).toBeEnabled();
 const other=await context.newPage();await other.goto('./');await expect(other.locator('#status')).toHaveText('Saved ledger restored');await other.getByRole('button',{name:'Take one damage'}).click();
 const saved=await other.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));page.once('dialog',d=>d.accept());await page.locator('#advancement-undo').click();await expect(page.locator('#status')).toContainText('Reload before editing');
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(saved);await other.close();
});
test('integrated guided advancement preserves a two-character campaign and independently restores offline',async({page,context,browser})=>{
 await create(page);
 await page.locator('#campaign-name').fill('North ferry');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.locator('#name').fill('Lumen Reed');await page.locator('#class').selectOption('wizard');await page.getByRole('button',{name:'Save as new'}).click();await expect(page.locator('#sheet-name')).toHaveText('Lumen Reed');
 await addSpell(page,'Fog Cloud');await addSpell(page,'Magic Missile');await page.getByRole('button',{name:'Cast Fog Cloud',exact:true}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),initial=await read(),[fighter,wizard]=initial.characters.map(e=>e.id);
 await page.locator('#party-character').selectOption(String(wizard));await page.locator('#party-link').click();
 await page.locator('#encounter-name').fill('Ferry crossing');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const id of [fighter,wizard]){await page.locator('#encounter-character').selectOption(String(id));await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click()}
 const before=await read(),campaigns=structuredClone(before.campaigns);
 await page.locator('#roster').selectOption(String(fighter));await page.locator('#advancement-draft-panel summary').click();
 const commit=page.locator('#advancement-draft-commit'),review=page.locator('#advancement-draft-review'),undo=page.locator('#advancement-undo');
 await page.locator('#level').fill('4');await review.click();await page.locator('#advancement-subclass-choice').selectOption('champion');await page.locator('#advancement-subclass-review').click();
 await page.locator('#advancement-feat-kind').selectOption('alert');await page.locator('#advancement-feat-review').click();
 page.once('dialog',d=>d.dismiss());await commit.click();await expect(commit).toBeEnabled();expect((await read()).characters).toEqual(before.characters);
 page.once('dialog',d=>d.accept());await commit.click();await expect(undo).toBeEnabled();let state=await read();expect(state.characters[0].character.subclasses).toEqual(['champion']);expect(state.campaigns).toEqual(campaigns);
 page.once('dialog',d=>d.accept());await undo.click();await expect(undo).toBeDisabled();expect((await read()).characters).toEqual(before.characters);
 await page.locator('#level').fill('4');await review.click();await page.locator('#advancement-subclass-choice').selectOption('champion');await page.locator('#advancement-subclass-review').click();await page.locator('#advancement-feat-kind').selectOption('alert');await page.locator('#advancement-feat-review').click();page.once('dialog',d=>d.accept());await commit.click();
 await page.locator('#roster').selectOption(String(wizard));await expect(undo).toBeDisabled();await page.locator('#level').fill('3');await review.click();await page.locator('#advancement-subclass-choice').selectOption('evoker');await page.locator('#advancement-subclass-review').click();
 await page.getByRole('button',{name:'Remove advancement spell Magic Missile',exact:true}).click();await page.locator('#advancement-spell-search').fill('Shield');await page.locator('#advancement-spell-select').selectOption('Shield');await page.locator('#advancement-spell-add').click();await page.locator('#advancement-spell-review').click();
 await expect(page.locator('#advancement-spell-result')).toContainText('5 slots remaining');page.once('dialog',d=>d.accept());await commit.click();await expect(page.locator('#slot-1')).toHaveText('3 / 4');
 const saved=await read();expect(saved.characters[0].character.progression.level).toBe(4);expect(saved.characters[0].character.feat_decisions[0].choice.kind).toBe('alert');expect(saved.characters[1].character.progression.level).toBe(3);expect(saved.characters[1].character.subclasses).toEqual(['evoker']);expect(saved.characters[1].character.spellbook.concentration).toBe('Fog Cloud');expect(saved.characters[1].character.spellbook.spent).toEqual(before.characters[1].character.spellbook.spent);expect(saved.campaigns).toEqual(campaigns);
 const download=page.waitForEvent('download');await page.locator('#export-collection').click();const file=await download,stream=await file.createReadStream(),parts=[];for await(const part of stream)parts.push(part);const bytes=Buffer.concat(parts);expect(JSON.parse(bytes)).toEqual(saved);
 const restored=await browser.newContext();try{
  const other=await restored.newPage();await other.goto(page.url());await expect(other.locator('#status')).toHaveText('Ready · create your character');other.once('dialog',d=>d.accept());await other.locator('#import-collection').setInputFiles({name:'verified-advancement.json',mimeType:'application/json',buffer:bytes});await expect(other.locator('#sheet-name')).toHaveText('Lumen Reed');
  await other.evaluate(()=>navigator.serviceWorker.ready);await other.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await restored.setOffline(true);await other.reload();await expect(other.locator('#slot-1')).toHaveText('3 / 4');expect(await other.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')))).toEqual(saved);
 }finally{await restored.close()}
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);await page.reload();await expect(page.locator('#slot-1')).toHaveText('3 / 4');expect(await read()).toEqual(saved);await context.setOffline(false);
});
test('private table readiness follows exact selected campaign and session without false blockers or writes',async({page,context})=>{
 await create(page);await page.locator('#campaign-name').fill('Table fixture');await page.getByRole('button',{name:'Create campaign'}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),row=step=>page.locator('[data-table-step="'+step+'"]'),panel=page.locator('#table-readiness-panel');
 await expect(panel).toBeVisible();await expect(row('encounter')).toHaveAttribute('data-table-state','optional');await expect(row('encounter')).toContainText('noncombat');
 await page.locator('#party-link').click();await page.locator('#party-custom-name').fill('Original guide');await page.getByRole('button',{name:'Add guest or NPC'}).click();await expect(row('party')).toContainText('1 linked sheets · 0 missing · 1 guests/NPCs');
 await page.locator('#prep-agenda').fill('PRIVATE secret route');await page.locator('#prep-brief').fill('Public introduction');await page.getByRole('button',{name:'Save preparation'}).click();await page.locator('#prep-task-title').fill('Draw route');await page.getByRole('button',{name:'Add preparation task'}).click();await expect(row('prep')).toHaveAttribute('data-table-state','review');await expect(row('handoff')).toContainText('Public brief ready');await expect(panel).not.toContainText('PRIVATE secret');
 await page.getByRole('checkbox',{name:'Draw route'}).check();await expect(row('prep')).toHaveAttribute('data-table-state','ready');
 for(const date of ['2027-01-03','2027-01-10']){await page.locator('#session-date').fill(date);await page.locator('#session-title').fill('Same session');await page.getByRole('button',{name:'Add session',exact:true}).click()}
 await page.locator('#encounter-name').fill('Original encounter');await page.getByRole('button',{name:'Create encounter'}).click();await expect(row('encounter')).toHaveAttribute('data-table-state','review');await page.locator('#participant-name').fill('Original guard');await page.getByRole('button',{name:'Add participant'}).click();await expect(row('encounter')).toHaveAttribute('data-table-state','ready');
 const before=await read(),[first,second]=before.campaigns.campaigns[0].sessions;
 await page.locator('#planner-session').selectOption(String(second.id));await expect(row('session')).toContainText('Same session (#'+second.id+')');expect(await read()).toEqual(before);
 await page.locator('#planner-session').selectOption(String(first.id));await expect(row('session')).toContainText('Same session (#'+first.id+')');expect(await read()).toEqual(before);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);try{
 await page.reload();await expect(row('party')).toContainText('1 linked sheets');await expect(row('prep')).toHaveAttribute('data-table-state','ready');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete character',exact:true}).click();await expect(row('party')).toHaveAttribute('data-table-state','review');await expect(row('party')).toContainText('0 linked sheets · 1 missing · 1 guests/NPCs');
 await page.getByRole('button',{name:'Archive campaign',exact:true}).click();await expect(page.locator('#table-readiness-scope')).toContainText('Archived campaign');await expect(row('party')).toContainText('1 missing');
 }finally{await context.setOffline(false)}
});
test('table readiness navigation focuses exact live controls and does not change ledger or handout draft',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);await page.locator('#campaign-name').fill('Navigation fixture');await page.getByRole('button',{name:'Create campaign'}).click();
 const panel=page.locator('#table-readiness-panel'),read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),open=name=>panel.getByRole('button',{name:'Open '+name,exact:true});
 await open('Session').click();await expect(page.locator('#session-title')).toBeFocused();await open('Encounter').click();await expect(page.locator('#encounter-name')).toBeFocused();await open('DM preparation').click();await expect(page.locator('#prep-task-title')).toBeFocused();
 await page.locator('#party-link').click();await page.getByRole('button',{name:'Save as new'}).click();const id=(await read()).active;await page.locator('#party-character').selectOption(String(id));await page.locator('#party-link').click();
 for(const title of ['Completed task','Open task']){await page.locator('#prep-task-title').fill(title);await page.getByRole('button',{name:'Add preparation task'}).click()}await page.getByRole('checkbox',{name:'Completed task'}).check();
 for(const date of ['2027-01-03','2027-01-10']){await page.locator('#session-date').fill(date);await page.locator('#session-title').fill('Twin session');await page.getByRole('button',{name:'Add session',exact:true}).click()}
 await page.locator('#encounter-name').fill('Twin encounter');await page.getByRole('button',{name:'Create encounter'}).click();await page.locator('#encounter-name').fill('Twin encounter');await page.getByRole('button',{name:'Create encounter'}).click();
 const c=(await read()).campaigns.campaigns[0],missing=c.party.find(m=>m.character_id===id),task=c.prep.tasks.find(t=>!t.done),[first,second]=c.sessions,enc=c.encounters[1];
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Delete character',exact:true}).click();
 await page.locator('#planner-session').selectOption(String(second.id));await page.locator('#encounter-select').selectOption(String(enc.id));await page.locator('#handout-session').selectOption(String(first.id));await page.locator('#handout-title').fill('Uncommitted text');
 const before=await read();
 await open('Party roster').click();await expect(page.locator('[data-party-id="'+missing.id+'"]')).toBeFocused();
 await open('DM preparation').click();await expect(page.locator('[data-prep-task-id="'+task.id+'"]')).toBeFocused();
 await open('Session').click();await expect(page.locator('#planner-session')).toBeFocused();await expect(page.locator('#planner-session')).toHaveValue(String(second.id));
 await open('Encounter').click();await expect(page.locator('#encounter-select')).toBeFocused();await expect(page.locator('#encounter-select')).toHaveValue(String(enc.id));
 await open('Player handoff').click();await expect(page.locator('#handout-session')).toBeFocused();await expect(page.locator('#handout-session')).toHaveValue(String(first.id));await expect(page.locator('#handout-title')).toHaveValue('Uncommitted text');await expect(page.locator('#table-readiness-navigation')).toContainText('Choose handout session #'+second.id);
 expect(await read()).toEqual(before);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();const saved=await read();await open('Party roster').click();await expect(page.locator('[data-party-id="'+missing.id+'"]')).toBeFocused();expect(await read()).toEqual(saved);}finally{await context.setOffline(false)}
});
test('private player packet reviews only explicit native projections, no private data or writes',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await page.locator('#sample-campaign-panel summary').click();page.once('dialog',d=>d.accept());await page.locator('#load-sample-campaign').click();
 const read=()=>page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 await page.locator('#public-recap').fill('Public beacon recap.');await page.getByRole('button',{name:'Publish player recap',exact:true}).click();
 for(const [title,body,share] of [['Packet clue','Look north <not markup>',true],['PRIVATE card','PRIVATE sealed clue',false]]){
  await page.locator('#handout-title').fill(title);await page.locator('#handout-body').fill(body);await page.locator('#handout-notes').fill('PRIVATE DM notes');await page.locator('#handout-save').click();
  if(share)await page.getByRole('button',{name:'Share handout '+title,exact:true}).click();
 }
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('PRIVATE packet map');await page.locator('#map-width').fill('4');await page.locator('#map-height').fill('4');await page.locator('#map-create').click();
 await page.locator('#map-token-name').fill('Public lantern');await page.locator('#map-token-add').click();await page.locator('#map-share-token').click();
 await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');await page.locator('#map-token-name').fill('PRIVATE guard');await page.locator('#map-token-add').click();await page.locator('#map-fog-hide').click();
 const c=JSON.parse(await read()).campaigns.campaigns[0],session=c.sessions[0],map=c.maps.at(-1);
 const panel=page.locator('#player-packet-panel'),preview=page.locator('#packet-preview');
 await panel.locator('summary').click();await page.locator('#packet-character').selectOption({index:0});await page.locator('#packet-session').selectOption(String(session.id));await page.locator('#packet-map').selectOption(String(map.id));
 const before=await read();await page.locator('#packet-review').click();
 await expect(preview).toBeVisible();await expect(preview).toContainText('Public beacon recap.');await expect(preview).toContainText('Look north <not markup>');await expect(preview).toContainText('Public lantern');await expect(preview).not.toContainText('PRIVATE');expect(await read()).toBe(before);
 await expect(page.locator('#packet-map-canvas')).toHaveJSProperty('width',128);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await page.locator('#packet-handouts').uncheck();await expect(preview).toBeHidden();await page.locator('#packet-review').click();await expect(preview).not.toContainText('Packet clue');expect(await read()).toBe(before);
 await page.locator('#packet-character').selectOption({index:1});await expect(preview).toBeHidden();await page.locator('#packet-review').click();await expect(preview).toBeVisible();expect(await read()).toBe(before);
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await panel.locator('summary').click();await expect(preview).toBeHidden();await page.locator('#packet-review').click();await expect(preview).toBeVisible();expect(await read()).toBe(before);}finally{await context.setOffline(false)}
});
test('reviewed player packet exports current printable HTML offline and invalidates on edit',async({page,context,browser})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await page.locator('#campaign-name').fill('North & South');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 await page.locator('#prep-brief').fill('Public <b>clue</b>');await page.locator('#prep-agenda').fill('PRIVATE agenda');await page.getByRole('button',{name:'Save preparation'}).click();
 await page.locator('#session-date').fill('2027-01-05');await page.locator('#session-title').fill('PRIVATE session');await page.getByRole('button',{name:'Add session',exact:true}).click();
 await page.locator('#public-recap').fill('Public recap');await page.getByRole('button',{name:'Publish player recap',exact:true}).click();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==','base64');
 await page.locator('#handout-title').fill('Map "<marker>"');await page.locator('#handout-body').fill('Go <north> & west.');await page.locator('#handout-notes').fill('PRIVATE notes');
 await page.locator('#handout-image').setInputFiles({name:'mark.png',mimeType:'image/png',buffer:png});await expect(page.locator('#handout-image-status')).toContainText('1 × 1 PNG');await page.locator('#handout-save').click();await page.getByRole('button',{name:'Share handout Map "<marker>"',exact:true}).click();
 await page.locator('#map-panel > summary').click();await page.locator('#map-name').fill('PRIVATE map');await page.locator('#map-width').fill('4');await page.locator('#map-height').fill('4');await page.locator('#map-create').click();
 await page.locator('#map-token-name').fill('Public marker');await page.locator('#map-token-add').click();await page.locator('#map-share-token').click();
 await page.locator('#map-x').fill('4');await page.locator('#map-y').fill('4');await page.locator('#map-token-name').fill('PRIVATE marker');await page.locator('#map-token-add').click();await page.locator('#map-fog-hide').click();
 const read=()=>page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1')),before=await read(),session=JSON.parse(before).campaigns.campaigns[0].sessions[0];
 await page.locator('#player-packet-panel summary').click();await page.locator('#packet-session').selectOption(String(session.id));await page.locator('#packet-map').selectOption(String(JSON.parse(before).campaigns.campaigns[0].maps[0].id));const button=page.locator('#packet-export');await expect(button).toBeDisabled();
 await page.locator('#packet-review').click();await expect(button).toBeEnabled();
 const downloadHtml=async()=>{const pending=page.waitForEvent('download');await button.click();const dl=await pending;expect(dl.suggestedFilename()).toBe('wayfarer-player-packet.html');const parts=[];for await(const bytes of await dl.createReadStream())parts.push(bytes);return Buffer.concat(parts).toString()};
 await context.setOffline(true);let html;
 try{html=await downloadHtml();expect(html).toContain('North &amp; South');expect(html).toContain('Public &lt;b&gt;clue&lt;/b&gt;');expect(html).toContain('Public recap');expect(html).toContain('Go &lt;north&gt; &amp; west.');expect(html).toContain('data:image/png;base64,');expect(html).not.toContain('PRIVATE');expect(html).toContain('Public marker');expect(html).toContain('Visible map');expect(await read()).toBe(before);
 await page.locator('#packet-handouts').uncheck();await expect(button).toBeDisabled();await page.locator('#packet-review').click();expect(await downloadHtml()).not.toContain('Map &quot;');expect(await read()).toBe(before);
 await page.locator('#prep-brief').fill('New public brief');await page.getByRole('button',{name:'Save preparation'}).click();await expect(button).toBeDisabled();await expect(page.locator('#packet-preview')).toBeHidden();
 }finally{await context.setOffline(false)}
 const independent=await browser.newContext({serviceWorkers:"block"}),exported=await independent.newPage(),external=[];exported.on('request',r=>{if(!r.url().startsWith('data:')&&!r.url().endsWith('/packet-test.html'))external.push(r.url())});
 const url=new URL('packet-test.html',page.url()).href;await exported.route('**/*',route=>route.request().url()===url?route.fulfill({body:html,contentType:'text/html; charset=utf-8'}):route.abort());await exported.goto(url);
 await expect(exported.getByRole('heading',{name:'North & South'})).toBeVisible();await expect(exported.getByText('Public <b>clue</b>',{exact:true})).toBeVisible();await expect(exported.locator('main b,main marker,script')).toHaveCount(0);await expect(exported.getByRole('heading',{name:'Visible map'})).toBeVisible();await expect(exported.getByText(/Public marker ·/)).toBeVisible();await expect(exported.locator('footer')).toContainText('Creative Commons Attribution 4.0');await expect.poll(()=>exported.locator('img').evaluate(img=>img.naturalWidth)).toBe(1);expect(external).toEqual([]);await independent.close();
});
test('private end-of-session handoff reflects exact session and encounter and navigates recovery without writes',async({page,context})=>{
 await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 await page.locator('#campaign-name').fill('Handoff fixture');await page.getByRole('button',{name:'Create campaign'}).click();await page.locator('#party-link').click();
 for(const date of ['2027-01-03','2027-01-10']){await page.locator('#session-date').fill(date);await page.locator('#session-title').fill('Twin session');await page.getByRole('button',{name:'Add session',exact:true}).click()}
 for(const title of ['Twin encounter','Twin encounter','Unrelated encounter']){await page.locator('#encounter-name').fill(title);await page.getByRole('button',{name:'Create encounter'}).click()}
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1'))),c=(await read()).campaigns.campaigns[0],[first,second]=c.sessions,[firstEncounter,secondEncounter,unrelated]=c.encounters;
 await page.locator('#planner-session').selectOption(String(first.id));
 await page.locator('#scene-title').fill('Link first encounter');await page.locator('#scene-minutes').fill('15');await page.locator('#scene-encounter').selectOption(String(firstEncounter.id));await page.locator('#scene-save').click();
 await page.locator('#encounter-select').selectOption(String(firstEncounter.id));await page.locator('#participant-name').fill('Original guard');await page.getByRole('button',{name:'Add participant'}).click();
 await page.locator('#encounter-select').selectOption(String(secondEncounter.id));
 await page.locator('#prep-task-title').fill('Check lamp');await page.getByRole('button',{name:'Add preparation task'}).click();
 const panel=page.locator('#session-handoff-panel');await panel.locator('summary').click();const row=id=>page.locator('[data-handoff-encounter="'+id+'"]');
 await expect(page.locator('#session-handoff-scope')).toContainText('Twin session (#'+first.id+')');await expect(row(firstEncounter.id)).toContainText('Session scene link');await expect(row(firstEncounter.id)).toContainText('1 participants');await expect(row(secondEncounter.id)).toContainText('not session-linked');await expect(row(unrelated.id)).toHaveCount(0);await expect(panel).toContainText('1 unfinished / 1 planned');await expect(panel).toContainText('1 open / 1 tasks; campaign-wide');
 const before=await read();
 for(const [button,control] of [['handoff-rewards','reward-title'],['handoff-campaign-backup','export-campaign'],['handoff-ledger-backup','export-collection'],['handoff-ledger-recovery','import-collection']]){await page.locator('#'+button).click();await expect(page.locator('#'+control)).toBeFocused()}
 expect(await read()).toEqual(before);
 await page.locator('#planner-session').selectOption(String(second.id));await expect(page.locator('#session-handoff-scope')).toContainText('Twin session (#'+second.id+')');await expect(row(firstEncounter.id)).toHaveCount(0);await expect(panel).toContainText('0 unfinished / 0 planned');expect(await read()).toEqual(before);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await context.setOffline(true);
 try{await page.reload();await panel.locator('summary').click();await expect(panel).toContainText('1 unfinished / 1 planned');await page.locator('#handoff-ledger-backup').click();await expect(page.locator('#export-collection')).toBeFocused();expect(await read()).toEqual(before);}finally{await context.setOffline(false)}
});
test('original two-session tabletop dress rehearsal from guided creation to public packet and private recovery',async({page,context,browser})=>{
 test.setTimeout(90000);await page.setViewportSize({width:390,height:844});await page.goto('./');await expect(page.locator('#status')).toHaveText('Ready · create your character');
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')));
 await page.locator('#new-character-review summary').click();await page.locator('#name').fill('Oren Vale');
 const draft=page.locator('#draft-review-button'),createDraft=page.locator('#draft-create');await draft.click();page.once('dialog',d=>d.dismiss());await createDraft.click();await expect(page.locator('#roster')).toBeDisabled();page.once('dialog',d=>d.accept());await createDraft.click();await expect(page.locator('#sheet-name')).toHaveText('Oren Vale');
 await page.locator('#name').fill('Iris Fen');await page.locator('#class').selectOption('wizard');await draft.click();await page.locator('#draft-spell-search').fill('Magic Missile');await page.locator('#draft-spell-select').selectOption('Magic Missile');await page.locator('#draft-spell-add').click();await page.locator('#draft-spell-review').click();page.once('dialog',d=>d.accept());await createDraft.click();await expect(page.locator('#sheet-name')).toHaveText('Iris Fen');
 const [oren,iris]=(await read()).characters.map(e=>e.id);
 await page.locator('#campaign-name').fill('The Bell at Glassmere');await page.getByRole('button',{name:'Create campaign'}).click();
 for(const id of [oren,iris]){await page.locator('#party-character').selectOption(String(id));await page.locator('#party-link').click()}
 await page.locator('#prep-agenda').fill('PRIVATE: the gate keeper broke the chain.');await page.locator('#prep-brief').fill('Meet at Glassmere to mend the bell rope.');await page.getByRole('button',{name:'Save preparation'}).click();
 await page.locator('#prep-task-title').fill('Prepare lantern');await page.getByRole('button',{name:'Add preparation task'}).click();await page.getByRole('checkbox',{name:'Prepare lantern'}).check();
 for(const [date,title] of [['2027-01-03','The river gate'],['2027-01-10','The evening bell']]){await page.locator('#session-date').fill(date);await page.locator('#session-title').fill(title);await page.getByRole('button',{name:'Add session',exact:true}).click()}
 await page.locator('#encounter-name').fill('River gate confrontation');await page.getByRole('button',{name:'Create encounter'}).click();
 for(const id of [oren,iris]){await page.locator('#encounter-character').selectOption(String(id));await page.getByRole('button',{name:'Use character snapshot'}).click();await page.getByRole('button',{name:'Add participant'}).click()}
 await page.locator('#participant-name').fill('Gate guardian');await page.getByRole('button',{name:'Add participant'}).click();
 const c=(await read()).campaigns.campaigns[0],[first,second]=c.sessions,enc=c.encounters[0];
 await page.locator('#planner-session').selectOption(String(first.id));await page.locator('#scene-title').fill('Confront the gate guardian');await page.locator('#scene-minutes').fill('30');await page.locator('#scene-encounter').selectOption(String(enc.id));await page.locator('#scene-save').click();
 await page.locator('#planner-session').selectOption(String(second.id));await page.locator('#scene-title').fill('Negotiate a repair');await page.locator('#scene-minutes').fill('30');await page.locator('#scene-encounter').selectOption('');await page.locator('#scene-save').click();
 await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});await context.setOffline(true);
 try{
  await page.locator('#planner-session').selectOption(String(first.id));await page.locator('#encounter-start').click();
  await page.locator('#encounter-next').click();await page.locator('#encounter-outcome').fill('Guardian yielded when the adventurers lowered their weapons.');await page.getByRole('button',{name:'Finish encounter',exact:true}).click();
  await page.getByRole('checkbox',{name:'Complete Confront the gate guardian',exact:true}).check();
  await page.locator('#recap-session').selectOption(String(first.id));await page.locator('#public-recap').fill('We passed the river gate.');await page.getByRole('button',{name:'Publish player recap',exact:true}).click();
  await page.locator('#reward-title').fill('Safe passage');await page.locator('#reward-xp').fill('40');for(const x of await page.locator('#reward-recipients input').all())await x.check();
  const beforeReward=await read();page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Preview and grant reward'}).click();expect(await read()).toEqual(beforeReward);page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Preview and grant reward'}).click();
  await page.locator('#roster').selectOption(String(oren));await page.locator('#advancement-draft-panel summary').click();await page.locator('#level').fill('2');await page.locator('#advancement-draft-review').click();page.once('dialog',d=>d.accept());await page.locator('#advancement-draft-commit').click();await expect(page.locator('#current-level')).toHaveValue('2');
  await page.locator('#planner-session').selectOption(String(second.id));await page.getByRole('checkbox',{name:'Complete Negotiate a repair',exact:true}).check();
  await page.locator('#timeline-session').selectOption(String(second.id));await page.locator('#timeline-title').fill('The keeper promised to mend the chain');await page.locator('#timeline-time').fill('Day two, dusk');await page.getByRole('button',{name:'Add event',exact:true}).click();
  await page.locator('#recap-session').selectOption(String(second.id));await page.locator('#public-recap').fill('The bell rang again at dusk.');await page.getByRole('button',{name:'Publish player recap',exact:true}).click();
  await page.locator('#handout-session').selectOption(String(second.id));await page.locator('#handout-title').fill('Bell keeper note');await page.locator('#handout-body').fill('Return next spring.');await page.locator('#handout-notes').fill('PRIVATE: the bell chamber is sealed.');await page.locator('#handout-save').click();await page.getByRole('button',{name:'Share handout Bell keeper note',exact:true}).click();
  await page.locator('#session-handoff-panel summary').click();await expect(page.locator('#session-handoff-rows')).toContainText('0 unfinished / 1 planned');await expect(page.locator('#session-handoff-encounters')).toContainText('Current selected encounter (not session-linked)');await expect(page.locator('#session-handoff-rows')).toContainText('1 recorded');
  await page.locator('#player-packet-panel summary').click();await page.locator('#packet-character').selectOption(String(oren));await page.locator('#packet-session').selectOption(String(second.id));await page.locator('#packet-review').click();await expect(page.locator('#packet-preview')).toContainText('The bell rang again at dusk.');await expect(page.locator('#packet-preview')).not.toContainText('PRIVATE');
  await page.locator('#packet-character').selectOption(String(iris));await expect(page.locator('#packet-export')).toBeDisabled();await page.locator('#packet-review').click();
  const download=async control=>{const p=page.waitForEvent('download');await page.locator(control).click();const parts=[];for await(const chunk of await(await p).createReadStream())parts.push(chunk);return Buffer.concat(parts)};
  const packet=(await download('#packet-export')).toString();expect(packet).toContain('Iris Fen');expect(packet).toContain('Return next spring.');expect(packet).not.toContain('PRIVATE');expect(packet).not.toContain('Oren Vale');
  const played=await read();expect(played.characters.map(e=>e.character.progression.experience)).toEqual([20,20]);expect(played.characters.map(e=>e.character.progression.level)).toEqual([2,1]);expect(played.campaigns.campaigns[0].sessions.map(s=>s.scenes[0].done)).toEqual([true,true]);
  const backup=await download('#export-collection');expect(JSON.parse(backup)).toEqual(played);expect(await read()).toEqual(played);await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');expect(await read()).toEqual(played);
  const independent=await browser.newContext({viewport:{width:390,height:844}});try{const other=await independent.newPage();await other.goto(page.url());await expect(other.locator('#status')).toHaveText('Ready · create your character');other.once('dialog',d=>d.accept());await other.locator('#import-collection').setInputFiles({name:'glassmere-private.json',mimeType:'application/json',buffer:backup});await expect(other.locator('#sheet-name')).toHaveText('Oren Vale');await other.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));await independent.setOffline(true);await other.reload();expect(await other.evaluate(()=>JSON.parse(localStorage.getItem('wayfarer:collection:v1')))).toEqual(played);expect(await other.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}finally{await independent.close()}
 }finally{await context.setOffline(false)}
});
test('offline readiness refuses an evicted app asset and explicitly repairs without touching the ledger',async({page,context})=>{
 test.setTimeout(60000);await page.setViewportSize({width:390,height:844});await create(page);await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});
 const saved=await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'));
 const removed=await page.evaluate(async()=>{
  const names=(await caches.keys()).filter(k=>k.startsWith('wayfarer-'));if(names.length!==1)throw Error('Expected exact active cache');
  const cache=await caches.open(names[0]),keys=await cache.keys(),asset=keys.find(k=>new URL(k.url).pathname.endsWith('/icon.svg'));
  if(!asset)throw Error('Expected generated icon');const deleted=await cache.delete(asset);return {name:names[0],url:asset.url,deleted,total:keys.length};
 });expect(removed.deleted).toBe(true);
 await context.setOffline(true);await page.reload();await expect(page.locator('#status')).toHaveText('Saved ledger restored');await expect(page.locator('#offline-status')).toContainText('offline cache unavailable',{timeout:15000});
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(saved);
 const retry=page.locator('#offline-repair');await expect(retry).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await retry.click();await expect(retry).toBeEnabled({timeout:20000});await expect(page.locator('#offline-status')).toContainText('offline cache unavailable',{timeout:15000});
 expect(await page.evaluate(async ({name,url})=>!!(await (await caches.open(name)).match(url)),removed)).toBe(false);
 await context.setOffline(false);await retry.click();await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:25000});
 expect(await page.evaluate(async ({name,url,total})=>{const c=await caches.open(name);return !!(await c.match(url))&&(await c.keys()).length===total},removed)).toBe(true);
 expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(saved);await expect(retry).toBeHidden();await context.setOffline(true);
 try{await page.reload();await expect(page.locator('#offline-status')).toContainText('offline ready',{timeout:15000});await expect(page.locator('#sheet-name')).toHaveText('Mira Thorn');expect(await page.evaluate(()=>localStorage.getItem('wayfarer:collection:v1'))).toBe(saved)}finally{await context.setOffline(false)}
});
